"""Collects samples, trains the model and (optionally) drives the thermostat."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
import logging
from statistics import fmean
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
    CONF_HEATING,
    CONF_INSIDE,
    CONF_MAX_PREHEAT,
    CONF_MIN_CONFIDENCE,
    CONF_OUTSIDE,
    CONF_SCHEDULE,
    CONF_WINDOW,
    DEFAULT_ALLOWED_DROP,
    DEFAULT_COMFORT_TEMP,
    DEFAULT_ECO_TEMP,
    DEFAULT_MAX_PREHEAT,
    DEFAULT_MIN_CONFIDENCE,
    DEFAULT_WINDOW,
    DOMAIN,
    SAMPLE_INTERVAL_SECONDS,
    STORAGE_VERSION,
)
from .model import ThermalModel, is_daytime
from .planner import Decision, decide

_LOGGER = logging.getLogger(__name__)


@dataclass
class Window:
    """One learning interval."""

    started: datetime
    t_in_start: float
    t_out: list[float] = field(default_factory=list)
    heating: list[float] = field(default_factory=list)
    last_tick: datetime | None = None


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
        self.window: Window | None = None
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

    def _schedule_save(self) -> None:
        self._store.async_delay_save(
            lambda: {"model": self.model.as_dict(), "active": self.active}, 30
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
    def _learn(self, now: datetime, t_in: float, t_out: float, heating: float) -> None:
        window_len = timedelta(minutes=self._opt(CONF_WINDOW, DEFAULT_WINDOW))
        w = self.window
        gap = w is not None and w.last_tick and now - w.last_tick > timedelta(minutes=5)
        if w is None or gap:
            self.window = Window(started=now, t_in_start=t_in, last_tick=now)
            return
        w.t_out.append(t_out)
        w.heating.append(heating)
        w.last_tick = now
        if now - w.started < window_len:
            return
        used = self.model.learn(
            t_in_start=w.t_in_start,
            t_in_end=t_in,
            t_out=fmean(w.t_out),
            heating_fraction=fmean(w.heating),
            hours=(now - w.started).total_seconds() / 3600,
            daytime=is_daytime(w.started + (now - w.started) / 2),
        )
        _LOGGER.debug(
            "window %s -> %s, used=%s, k=%.4f h=%.3f g=%.3f", w.t_in_start, t_in, used,
            self.model.k, self.model.h, self.model.g,
        )
        self.window = Window(started=now, t_in_start=t_in, last_tick=now)
        self._schedule_save()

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

        status = "waiting_for_sensors"
        if t_in is not None and t_out is not None and heating is not None:
            self._learn(now, t_in, t_out, 1.0 if heating > 0 else 0.0)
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
