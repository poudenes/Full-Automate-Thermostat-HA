"""Diagnostic sensors: what the model learned and what it would do."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
import math
from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EntityCategory, UnitOfTemperature, UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util import dt as dt_util

from .const import (
    CONF_ALLOWED_DROP,
    CONF_CLIMATE,
    CONF_COMFORT_TEMP,
    CONF_ECO_TEMP,
    CONF_HEATING,
    CONF_INSIDE,
    CONF_OUTSIDE,
    CONF_SCHEDULE,
    DEFAULT_ALLOWED_DROP,
    DEFAULT_COMFORT_TEMP,
    DEFAULT_ECO_TEMP,
    DOMAIN,
)
from .coordinator import AutoThermostatCoordinator
from .entity import AutoThermostatEntity
from .model import (
    COOLING_SAMPLES_TARGET,
    DAY_END_HOUR,
    DAY_START_HOUR,
    HEATING_SAMPLES_TARGET,
)

# Everything the dashboard card needs, read from one entity. These change every
# minute, so keep them out of the recorder database.
STATUS_ATTRIBUTES = frozenset(
    {
        "climate_entity", "inside_sensor", "outside_sensor", "heating_sensor",
        "schedule_entity", "comfort_temp", "eco_temp", "allowed_drop",
        "t_in", "t_out", "in_comfort", "next_change", "active",
        "target_setpoint", "reason", "preheat_start", "preheat_minutes",
        "stop_at", "heat_up_minutes_now", "k", "h", "g", "day_start_hour",
        "day_end_hour", "dead_time",
        "equilibrium_now", "confidence", "samples", "cooling_samples",
        "heating_samples", "cooling_samples_target", "heating_samples_target",
        "s", "sun_enabled", "sun_input", "sunny", "light", "sun_elevation",
        "sun_azimuth", "window_azimuth", "sun_threshold", "sun_end",
        "sun_heat_now", "skyline", "sun_path",
    }
)


def _finite(value: float | None, digits: int = 3) -> float | None:
    if value is None or math.isinf(value) or math.isnan(value):
        return None
    return round(value, digits)


def _sun_heat_now(c: AutoThermostatCoordinator) -> float | None:
    if not c.sun.enabled or c.sun_reading is None:
        return None
    return _finite(c.model.s * c.sun_reading.sun_input, 3)


@dataclass(frozen=True, kw_only=True)
class AutoSensorDescription(SensorEntityDescription):
    value: Callable[[AutoThermostatCoordinator], Any]


SENSORS: tuple[AutoSensorDescription, ...] = (
    AutoSensorDescription(
        key="status",
        value=lambda c: c.data.get("status"),
    ),
    AutoSensorDescription(
        key="target_setpoint",
        device_class=SensorDeviceClass.TEMPERATURE,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        state_class=SensorStateClass.MEASUREMENT,
        value=lambda c: c.decision.setpoint if c.decision else None,
    ),
    AutoSensorDescription(
        key="reason",
        value=lambda c: c.decision.reason if c.decision else None,
    ),
    AutoSensorDescription(
        key="preheat_start",
        device_class=SensorDeviceClass.TIMESTAMP,
        value=lambda c: c.decision.preheat_start if c.decision else None,
    ),
    AutoSensorDescription(
        key="preheat_duration",
        native_unit_of_measurement=UnitOfTime.MINUTES,
        device_class=SensorDeviceClass.DURATION,
        value=lambda c: _finite(c.decision.preheat_minutes, 0) if c.decision else None,
    ),
    AutoSensorDescription(
        key="optimal_stop",
        device_class=SensorDeviceClass.TIMESTAMP,
        value=lambda c: c.decision.stop_at if c.decision else None,
    ),
    AutoSensorDescription(
        key="heat_up_time_now",
        native_unit_of_measurement=UnitOfTime.MINUTES,
        device_class=SensorDeviceClass.DURATION,
        value=lambda c: _finite(c.data.get("heat_up_minutes_now"), 0),
    ),
    AutoSensorDescription(
        key="heat_loss_coefficient",
        native_unit_of_measurement="1/h",
        state_class=SensorStateClass.MEASUREMENT,
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda c: _finite(c.model.k, 4),
    ),
    AutoSensorDescription(
        key="heating_power",
        native_unit_of_measurement="°C/h",
        state_class=SensorStateClass.MEASUREMENT,
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda c: _finite(c.model.h, 3),
    ),
    AutoSensorDescription(
        key="free_heat_gain",
        native_unit_of_measurement="°C/h",
        state_class=SensorStateClass.MEASUREMENT,
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda c: _finite(c.model.g, 3),
    ),
    AutoSensorDescription(
        key="sun_heat_gain",
        native_unit_of_measurement="°C/h",
        state_class=SensorStateClass.MEASUREMENT,
        value=lambda c: _sun_heat_now(c),
    ),
    AutoSensorDescription(
        key="sun_on_windows",
        native_unit_of_measurement="%",
        state_class=SensorStateClass.MEASUREMENT,
        value=lambda c: (
            round(c.sun_reading.sun_input * 100, 1)
            if c.sun.enabled and c.sun_reading else None
        ),
    ),
    AutoSensorDescription(
        key="sun_heat_full",
        native_unit_of_measurement="°C/h",
        state_class=SensorStateClass.MEASUREMENT,
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda c: _finite(c.model.s, 3) if c.sun.enabled else None,
    ),
    AutoSensorDescription(
        key="confidence",
        native_unit_of_measurement="%",
        state_class=SensorStateClass.MEASUREMENT,
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda c: round(c.model.confidence * 100, 1),
    ),
    AutoSensorDescription(
        key="learning_samples",
        state_class=SensorStateClass.TOTAL_INCREASING,
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda c: c.model.samples,
    ),
)


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    coordinator: AutoThermostatCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities(AutoSensor(coordinator, desc) for desc in SENSORS)


class AutoSensor(AutoThermostatEntity, SensorEntity):
    entity_description: AutoSensorDescription
    _unrecorded_attributes = STATUS_ATTRIBUTES

    def __init__(self, coordinator: AutoThermostatCoordinator, desc: AutoSensorDescription) -> None:
        super().__init__(coordinator, desc.key)
        self.entity_description = desc

    @property
    def native_value(self) -> Any:
        return self.entity_description.value(self.coordinator)

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        if self.entity_description.key != "status":
            return None
        c = self.coordinator
        m = c.model
        d = c.decision
        data = c.data or {}
        opt = c._opt  # noqa: SLF001
        t_out = data.get("t_out")
        return {
            "climate_entity": opt(CONF_CLIMATE),
            "inside_sensor": opt(CONF_INSIDE),
            "outside_sensor": opt(CONF_OUTSIDE),
            "heating_sensor": opt(CONF_HEATING),
            "schedule_entity": opt(CONF_SCHEDULE),
            "comfort_temp": opt(CONF_COMFORT_TEMP, DEFAULT_COMFORT_TEMP),
            "eco_temp": opt(CONF_ECO_TEMP, DEFAULT_ECO_TEMP),
            "allowed_drop": opt(CONF_ALLOWED_DROP, DEFAULT_ALLOWED_DROP),
            "t_in": data.get("t_in"),
            "t_out": t_out,
            "in_comfort": data.get("in_comfort"),
            "next_change": data.get("next_change"),
            "active": c.active,
            "target_setpoint": d.setpoint if d else None,
            "reason": d.reason if d else None,
            "preheat_start": d.preheat_start if d else None,
            "preheat_minutes": _finite(d.preheat_minutes, 0) if d else None,
            "stop_at": d.stop_at if d else None,
            "heat_up_minutes_now": _finite(data.get("heat_up_minutes_now"), 0),
            "k": _finite(m.k, 4),
            "h": _finite(m.h, 3),
            "g": _finite(m.g, 3),
            "day_start_hour": DAY_START_HOUR,
            "day_end_hour": DAY_END_HOUR,
            "dead_time": _finite(m.dead_time, 3),
            "equilibrium_now": (
                _finite(m.equilibrium(t_out, m.gain_at(dt_util.now())), 1)
                if t_out is not None else None
            ),
            "confidence": round(m.confidence, 3),
            "samples": m.samples,
            "cooling_samples": m.cooling_samples,
            "heating_samples": m.heating_samples,
            "cooling_samples_target": COOLING_SAMPLES_TARGET,
            "heating_samples_target": HEATING_SAMPLES_TARGET,
            **self._sun_attributes(),
        }

    def _sun_attributes(self) -> dict[str, Any]:
        c = self.coordinator
        sun = c.sun
        r = c.sun_reading
        if not sun.enabled:
            return {"sun_enabled": False}
        now = dt_util.now()
        return {
            "sun_enabled": True,
            "s": _finite(c.model.s, 3),
            "sun_input": _finite(r.sun_input, 3) if r else None,
            "sunny": r.sunny if r else None,
            "light": _finite(r.light, 0) if r and r.light is not None else None,
            "sun_elevation": _finite(r.elevation, 1) if r else None,
            "sun_azimuth": _finite(r.azimuth, 1) if r else None,
            "window_azimuth": sun.facing,
            "sun_threshold": sun.threshold,
            "sun_heat_now": _sun_heat_now(c),
            "sun_end": sun.sun_end(now) if r and r.sunny else None,
            "skyline": sun.skyline.columns(sun.facing),
            "sun_path": sun.day_path(now),
        }
