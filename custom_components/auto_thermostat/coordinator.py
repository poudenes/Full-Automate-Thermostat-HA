"""Collects samples, trains the model and (optionally) drives the thermostat."""

from __future__ import annotations

from datetime import datetime, timedelta
import logging
from typing import Any

from homeassistant.components.climate import (
    DOMAIN as CLIMATE_DOMAIN,
    SERVICE_SET_TEMPERATURE,
    HVACMode,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import ATTR_ENTITY_ID, ATTR_TEMPERATURE, STATE_ON
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator
from homeassistant.util import dt as dt_util

from .const import (
    CONF_ALLOWED_DROP,
    CONF_CLIMATE,
    CONF_COMFORT_TEMP,
    CONF_ECO_TEMP,
    CONF_FLOOR,
    CONF_HEATING,
    CONF_INSIDE,
    CONF_LIGHT_SENSORS,
    CONF_MAX_PREHEAT,
    CONF_MIN_CONFIDENCE,
    CONF_OUTSIDE,
    CONF_SCHEDULE,
    CONF_SUN_THRESHOLD,
    CONF_WINDOW,
    CONF_WINDOW_AZIMUTH,
    DEFAULT_ALLOWED_DROP,
    DEFAULT_COMFORT_TEMP,
    DEFAULT_ECO_TEMP,
    DEFAULT_FLOOR,
    DEFAULT_MAX_PREHEAT,
    DEFAULT_MIN_CONFIDENCE,
    DEFAULT_SUN_THRESHOLD,
    DEFAULT_WINDOW,
    DEFAULT_WINDOW_AZIMUTH,
    DOMAIN,
    SAMPLE_INTERVAL_SECONDS,
    STORAGE_VERSION,
)
from .learning import Sample, WindowCollector
from .model import ThermalModel
from .planner import Decision, decide
from .solar import LUX_PER_WATT, SunReading, SunTracker

_LOGGER = logging.getLogger(__name__)


class AutoThermostatCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Runs every minute."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        super().__init__(
            hass,
            _LOGGER,
            name=DOMAIN,
            update_interval=timedelta(seconds=SAMPLE_INTERVAL_SECONDS),
        )
        self.entry = entry
        self._store: Store = Store(hass, STORAGE_VERSION, f"{DOMAIN}.{entry.entry_id}")
        self.model = ThermalModel()
        self.active = False  # shadow mode until the user flips the switch
        self.collector = WindowCollector(self._opt(CONF_WINDOW, DEFAULT_WINDOW))
        self.sun = SunTracker(
            latitude=hass.config.latitude,
            longitude=hass.config.longitude,
            facing=float(self._opt(CONF_WINDOW_AZIMUTH, DEFAULT_WINDOW_AZIMUTH)),
            floor=float(self._opt(CONF_FLOOR, DEFAULT_FLOOR)),
            threshold=float(self._opt(CONF_SUN_THRESHOLD, DEFAULT_SUN_THRESHOLD)),
            enabled=bool(self._opt(CONF_LIGHT_SENSORS, [])),
        )
        self.sun_reading: SunReading | None = None
        self.decision: Decision | None = None
        self._last_set: float | None = None
        self._last_set_at: datetime | None = None
        self._override_until: datetime | None = None

    # ----------------------------------------------------------- settings
    def _opt(self, key: str, default: Any = None) -> Any:
        return self.entry.options.get(key, self.entry.data.get(key, default))

    # ------------------------------------------------------- persistence
    async def async_load(self) -> None:
        stored = await self._store.async_load() or {}
        self.model = ThermalModel.from_dict(stored.get("model"))
        self.active = bool(stored.get("active", False))
        self.sun.load(stored.get("sun"))

    def _schedule_save(self) -> None:
        self._store.async_delay_save(
            lambda: {
                "model": self.model.as_dict(),
                "active": self.active,
                "sun": self.sun.as_dict(),
            },
            30,
        )

    async def async_set_active(self, active: bool) -> None:
        self.active = active
        self._last_set = None
        self._override_until = None
        self._schedule_save()
        await self.async_refresh()

    # ------------------------------------------------------------ helpers
    def _float(self, entity_id: str | None) -> float | None:
        if not entity_id:
            return None
        state = self.hass.states.get(entity_id)
        if state is None:
            return None
        try:
            return float(state.state)
        except (TypeError, ValueError):
            return None

    def _light_values(self) -> list[float]:
        """Light levels in lux; sensors in W/m² are converted."""
        values = []
        for entity_id in self._opt(CONF_LIGHT_SENSORS, []) or []:
            state = self.hass.states.get(entity_id)
            value = self._float(entity_id)
            if state is None or value is None:
                continue
            if "W" in str(state.attributes.get("unit_of_measurement", "")):
                value *= LUX_PER_WATT
            values.append(value)
        return values

    def _schedule(self) -> tuple[bool, datetime | None]:
        entity_id = self._opt(CONF_SCHEDULE)
        state = self.hass.states.get(entity_id) if entity_id else None
        if state is None:
            return False, None
        nxt = state.attributes.get("next_event")
        if isinstance(nxt, str):
            nxt = dt_util.parse_datetime(nxt)
        return state.state == STATE_ON, nxt

    # ------------------------------------------------------------ learning
    def _learn(
        self, now: datetime, t_in: float, t_out: float, heating: bool, sun: float
    ) -> None:
        samples = self.collector.tick(now, t_in, t_out, heating, sun)
        for sample in samples:
            self._learn_sample(sample)
        if samples:
            self._schedule_save()

    def _learn_sample(self, sample: Sample) -> None:
        used = self.model.learn(
            t_in_start=sample.t_in_start,
            t_in_end=sample.t_in_end,
            t_out=sample.t_out,
            heating_fraction=sample.heating_fraction,
            hours=sample.hours,
            daytime=sample.day_fraction,
            sun=sample.sun,
        )
        _LOGGER.debug(
            "%s window %.2f -> %.2f in %.2f h (u=%.2f sun=%.2f), used=%s, "
            "k=%.4f h=%.3f g=%.3f s=%.3f",
            sample.kind, sample.t_in_start, sample.t_in_end, sample.hours,
            sample.heating_fraction, sample.sun, used,
            self.model.k, self.model.h, self.model.g, self.model.s,
        )

    # ------------------------------------------------------------- control
    async def _control(self, now: datetime, decision: Decision, in_comfort: bool,
                       next_change: datetime | None) -> str:
        if not self.active:
            return "shadow"
        if self.model.confidence < self._opt(CONF_MIN_CONFIDENCE, DEFAULT_MIN_CONFIDENCE):
            return "learning"
        climate_id = self._opt(CONF_CLIMATE)
        climate = self.hass.states.get(climate_id)
        if climate is None or climate.state != HVACMode.HEAT:
            return "thermostat_not_heating"

        current = climate.attributes.get(ATTR_TEMPERATURE)
        # Someone changed the thermostat by hand: respect it until the
        # schedule flips. The Nest cloud needs a moment to report our own
        # change back, so ignore differences right after we set it.
        settling = self._last_set_at and now - self._last_set_at < timedelta(minutes=5)
        if (
            not settling
            and self._last_set is not None
            and current is not None
            and abs(float(current) - self._last_set) > 0.01
        ):
            self._override_until = next_change or now + timedelta(hours=2)
            self._last_set = None
        if self._override_until and now < self._override_until:
            return "manual_override"
        self._override_until = None

        target = round(decision.setpoint * 2) / 2  # Nest uses 0.5 °C steps
        differs = current is None or abs(float(current) - target) > 0.01
        if differs and not (settling and target == self._last_set):
            await self.hass.services.async_call(
                CLIMATE_DOMAIN,
                SERVICE_SET_TEMPERATURE,
                {ATTR_ENTITY_ID: climate_id, ATTR_TEMPERATURE: target},
                blocking=True,
            )
            _LOGGER.info("Setpoint -> %s (%s)", target, decision.reason)
            self._last_set_at = now
        self._last_set = target
        return "active"

    # ---------------------------------------------------------- main loop
    async def _async_update_data(self) -> dict[str, Any]:
        now = dt_util.now()
        t_in = self._float(self._opt(CONF_INSIDE))
        t_out = self._float(self._opt(CONF_OUTSIDE))
        heating = self._float(self._opt(CONF_HEATING))
        in_comfort, next_change = self._schedule()

        self.sun_reading = self.sun.update(now, self._light_values())
        if self.sun.enabled:
            self.model.sun_forecast = lambda moment: self.sun.forecast(moment, now)
        else:
            self.model.sun_forecast = None
        if self.sun.enabled and now.minute % 15 == 0:
            self._schedule_save()  # keep what the skyline learned

        status = "waiting_for_sensors"
        if t_in is not None and t_out is not None and heating is not None:
            self._learn(now, t_in, t_out, heating > 0, self.sun_reading.sun_input)
            self.decision = decide(
                now=now,
                model=self.model,
                t_in=t_in,
                t_out=t_out,
                comfort_temp=self._opt(CONF_COMFORT_TEMP, DEFAULT_COMFORT_TEMP),
                eco_temp=self._opt(CONF_ECO_TEMP, DEFAULT_ECO_TEMP),
                in_comfort=in_comfort,
                next_change=next_change,
                max_preheat_hours=self._opt(CONF_MAX_PREHEAT, DEFAULT_MAX_PREHEAT),
                allowed_drop=self._opt(CONF_ALLOWED_DROP, DEFAULT_ALLOWED_DROP),
            )
            status = await self._control(now, self.decision, in_comfort, next_change)

        d = self.decision
        return {
            "status": status,
            "t_in": t_in,
            "t_out": t_out,
            "in_comfort": in_comfort,
            "next_change": next_change,
            "decision": d,
            "heat_up_minutes_now": (
                round(self.model.heat_up_hours(
                    t_in, self._opt(CONF_COMFORT_TEMP, DEFAULT_COMFORT_TEMP), t_out,
                    self.model.gain_at(now),
                ) * 60, 1)
                if t_in is not None and t_out is not None else None
            ),
        }
