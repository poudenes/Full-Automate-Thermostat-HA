"""Constants for Full Automate Thermostat."""

DOMAIN = "auto_thermostat"

CONF_CLIMATE = "climate_entity"
CONF_INSIDE = "inside_sensor"
CONF_OUTSIDE = "outside_sensor"
CONF_HEATING = "heating_sensor"
CONF_SCHEDULE = "schedule_entity"
CONF_COMFORT_TEMP = "comfort_temp"
CONF_ECO_TEMP = "eco_temp"
CONF_ALLOWED_DROP = "allowed_drop"
CONF_MAX_PREHEAT = "max_preheat_hours"
CONF_WINDOW = "learning_window_minutes"
CONF_MIN_CONFIDENCE = "min_confidence"

DEFAULT_COMFORT_TEMP = 20.0
DEFAULT_ECO_TEMP = 16.0
DEFAULT_ALLOWED_DROP = 0.5
DEFAULT_MAX_PREHEAT = 4.0
# The Nest reports in 0.5 °C steps, so short windows are mostly noise.
DEFAULT_WINDOW = 30
DEFAULT_MIN_CONFIDENCE = 0.6

SAMPLE_INTERVAL_SECONDS = 60
STORAGE_VERSION = 1

SIGNAL_UPDATE = f"{DOMAIN}_update"
