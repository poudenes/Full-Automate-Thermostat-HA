"""Config and options flow."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigEntry, ConfigFlow, OptionsFlow
from homeassistant.core import callback
from homeassistant.helpers import selector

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
)


def _temp_sensor() -> selector.EntitySelector:
    return selector.EntitySelector(
        selector.EntitySelectorConfig(domain="sensor", device_class="temperature")
    )


def _number(
    lo: float, hi: float, step: float, unit: str | None = None
) -> selector.NumberSelector:
    config = selector.NumberSelectorConfig(
        min=lo, max=hi, step=step, mode=selector.NumberSelectorMode.BOX
    )
    if unit:
        config["unit_of_measurement"] = unit
    return selector.NumberSelector(config)


def _entities_schema(d: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            vol.Required(CONF_CLIMATE, default=d.get(CONF_CLIMATE)): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="climate")
            ),
            vol.Required(CONF_INSIDE, default=d.get(CONF_INSIDE)): _temp_sensor(),
            vol.Required(CONF_OUTSIDE, default=d.get(CONF_OUTSIDE)): _temp_sensor(),
            vol.Required(CONF_HEATING, default=d.get(CONF_HEATING)): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="sensor")
            ),
            vol.Required(CONF_SCHEDULE, default=d.get(CONF_SCHEDULE)): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="schedule")
            ),
        }
    )


def _tuning_schema(d: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            vol.Required(CONF_COMFORT_TEMP, default=d.get(CONF_COMFORT_TEMP, DEFAULT_COMFORT_TEMP)): _number(10, 25, 0.5, "°C"),
            vol.Required(CONF_ECO_TEMP, default=d.get(CONF_ECO_TEMP, DEFAULT_ECO_TEMP)): _number(9, 22, 0.5, "°C"),
            vol.Required(CONF_ALLOWED_DROP, default=d.get(CONF_ALLOWED_DROP, DEFAULT_ALLOWED_DROP)): _number(0, 2, 0.1, "°C"),
            vol.Required(CONF_MAX_PREHEAT, default=d.get(CONF_MAX_PREHEAT, DEFAULT_MAX_PREHEAT)): _number(0.5, 8, 0.5, "h"),
            vol.Required(
                CONF_WINDOW, default=max(d.get(CONF_WINDOW, DEFAULT_WINDOW), DEFAULT_WINDOW)
            ): _number(60, 240, 15, "min"),
            vol.Required(CONF_MIN_CONFIDENCE, default=d.get(CONF_MIN_CONFIDENCE, DEFAULT_MIN_CONFIDENCE)): _number(0, 1, 0.05),
        }
    )


def _sun_schema(d: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            vol.Optional(
                CONF_LIGHT_SENSORS, default=d.get(CONF_LIGHT_SENSORS, [])
            ): selector.EntitySelector(
                selector.EntitySelectorConfig(
                    domain="sensor",
                    device_class=["illuminance", "irradiance"],
                    multiple=True,
                )
            ),
            vol.Required(
                CONF_WINDOW_AZIMUTH,
                default=d.get(CONF_WINDOW_AZIMUTH, DEFAULT_WINDOW_AZIMUTH),
            ): _number(0, 355, 5, "°"),
            vol.Required(CONF_FLOOR, default=d.get(CONF_FLOOR, DEFAULT_FLOOR)): _number(0, 60, 1),
            vol.Required(
                CONF_SUN_THRESHOLD,
                default=d.get(CONF_SUN_THRESHOLD, DEFAULT_SUN_THRESHOLD),
            ): _number(200, 50000, 100, "lx"),
        }
    )


class AutoThermostatConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    def __init__(self) -> None:
        self._data: dict[str, Any] = {}

    async def async_step_user(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            await self.async_set_unique_id(user_input[CONF_CLIMATE])
            self._abort_if_unique_id_configured()
            self._data.update(user_input)
            return await self.async_step_tuning()
        return self.async_show_form(step_id="user", data_schema=_entities_schema({}))

    async def async_step_tuning(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            self._data.update(user_input)
            return await self.async_step_sun()
        return self.async_show_form(step_id="tuning", data_schema=_tuning_schema({}))

    async def async_step_sun(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            self._data.update(user_input)
            return self.async_create_entry(title="Full Automate Thermostat", data=self._data)
        return self.async_show_form(step_id="sun", data_schema=_sun_schema({}))

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        return AutoThermostatOptionsFlow()


class AutoThermostatOptionsFlow(OptionsFlow):
    async def async_step_init(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            # an emptied optional list is left out of the input: keep it empty
            user_input.setdefault(CONF_LIGHT_SENSORS, [])
            return self.async_create_entry(data=user_input)
        current = {**self.config_entry.data, **self.config_entry.options}
        schema = (
            _entities_schema(current)
            .extend(_tuning_schema(current).schema)
            .extend(_sun_schema(current).schema)
        )
        return self.async_show_form(step_id="init", data_schema=schema)
