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

from .const import DOMAIN
from .coordinator import AutoThermostatCoordinator
from .entity import AutoThermostatEntity


def _finite(value: float | None, digits: int = 3) -> float | None:
    if value is None or math.isinf(value) or math.isnan(value):
        return None
    return round(value, digits)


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
        m = self.coordinator.model
        return {
            "cooling_samples": m.cooling_samples,
            "heating_samples": m.heating_samples,
            "equilibrium_now": _finite(
                m.equilibrium(self.coordinator.data["t_out"]), 1
            ) if self.coordinator.data.get("t_out") is not None else None,
            "in_comfort": self.coordinator.data.get("in_comfort"),
            "next_change": self.coordinator.data.get("next_change"),
        }
