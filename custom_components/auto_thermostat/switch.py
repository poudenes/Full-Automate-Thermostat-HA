"""Switch between shadow mode (learn + predict only) and active control."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import DOMAIN
from .coordinator import AutoThermostatCoordinator
from .entity import AutoThermostatEntity


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    coordinator: AutoThermostatCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([ActiveControlSwitch(coordinator)])


class ActiveControlSwitch(AutoThermostatEntity, SwitchEntity):
    _attr_icon = "mdi:thermostat-auto"

    def __init__(self, coordinator: AutoThermostatCoordinator) -> None:
        super().__init__(coordinator, "active_control")

    @property
    def is_on(self) -> bool:
        return self.coordinator.active

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.coordinator.async_set_active(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.coordinator.async_set_active(False)
