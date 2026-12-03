<p align="center"><img src="custom_components/auto_thermostat/brand/logo@2x.png" alt="Full Automate Thermostat" width="420"></p>

# Full Automate Thermostat

[![HACS Custom](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://hacs.xyz/docs/faq/custom_repositories)
[![Validate](https://github.com/poudenes/Full-Automate-Thermostat-HA/actions/workflows/validate.yml/badge.svg)](https://github.com/poudenes/Full-Automate-Thermostat-HA/actions/workflows/validate.yml)
[![Release](https://img.shields.io/github/v/release/poudenes/Full-Automate-Thermostat-HA)](https://github.com/poudenes/Full-Automate-Thermostat-HA/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A self-learning **optimal start / optimal stop** controller for Home Assistant.

It learns how fast your house cools down and heats up, and how much the outdoor
temperature affects both. It then starts heating **as late as possible** and
stops **as early as possible**: you are comfortable at the times you asked for,
while the house spends more time at a lower temperature and loses less heat.

> **Status: early release (0.x).** The integration starts in **shadow mode**:
> it learns and predicts, but does not touch your thermostat until you turn on
> the *Active control* switch.

---

## How it works

The house is modelled as one thermal mass:

```
dT_in/dt = -k · (T_in − T_out) + h · u
```

| Symbol | Meaning |
|---|---|
| `k` | heat loss coefficient (1/h): how fast the house cools towards the outdoor temperature |
| `h` | heating power (°C/h): how fast the heating warms the house at full burn |
| `u` | fraction of the time the heating was on (0..1) |

Every learning window (default 30 minutes) one sample is added to a recursive
least squares estimator. A slow forgetting factor lets the model follow the
seasons. Samples with impossible rates (open door, sunshine, cooking) are
rejected.

From the model the controller derives:

- **Optimal start**: how long it takes to reach the comfort temperature from
  the temperature the house *will have* by then, at the current outdoor
  temperature. The setpoint goes up exactly that long before comfort starts.
- **Optimal stop**: how long the house stays above
  `comfort temperature − allowed drop` without heating. The setpoint drops to
  eco that long before the comfort period ends.
- **Manual override**: if you change the thermostat by hand, the controller
  backs off until the next schedule change.

The controller only takes action when *Active control* is on **and** the model
confidence is above the configured minimum.

---

## Requirements

- Home Assistant 2024.12 or newer (2026.3 or newer to show the integration icon).
- A `climate` entity that accepts a target temperature (tested with Google Nest).
- Four inputs:

| Input | Description | Example |
|---|---|---|
| Inside temperature | `sensor` with device class temperature | `sensor.nest_inside_temperature` |
| Outside temperature | `sensor` with device class temperature | `sensor.outside_temperature` |
| Heating sensor | `sensor` that is `1` while the heating is running, `0` otherwise | `sensor.nest_heating` |
| Comfort schedule | `schedule` helper: **on** = comfort, **off** = eco | `schedule.heating` |

### Heating sensor

Most thermostats expose `hvac_action`. A template sensor turns it into a number
that is also stored in long-term statistics (its hourly mean is the fraction of
the hour the heating was on):

```yaml
template:
  - sensor:
      - name: "Thermostat heating"
        unique_id: thermostat_heating
        state: "{{ 1 if state_attr('climate.my_thermostat', 'hvac_action') == 'heating' else 0 }}"
        unit_of_measurement: "%"
        state_class: measurement
```

### Comfort schedule

Create a schedule helper under **Settings → Devices & services → Helpers →
Create helper → Schedule**, and add the periods when you want the house to be
warm. The controller uses the schedule's `next_event` to plan ahead.

### Recorder

If your `recorder:` uses an `include:` list, add the input sensors to it, so
their history is kept for analysis.

---

## Installation

### HACS (recommended)

1. Open **HACS** in Home Assistant.
2. Open the menu (⋮) → **Custom repositories**.
3. Add `https://github.com/poudenes/Full-Automate-Thermostat-HA` with category
   **Integration**.
4. Search for **Full Automate Thermostat** and click **Download**.
5. Restart Home Assistant.

[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=poudenes&repository=Full-Automate-Thermostat-HA&category=integration)

### Manual

Copy `custom_components/auto_thermostat` into the `custom_components` folder of
your Home Assistant configuration and restart Home Assistant.

---

## Configuration

**Settings → Devices & services → Add integration → Full Automate Thermostat.**

Step 1 selects the thermostat, the three sensors and the schedule. Step 2 sets:

| Option | Default | Description |
|---|---|---|
| Comfort temperature | 20 °C | Setpoint while the schedule is on |
| Eco temperature | 16 °C | Setpoint while the schedule is off |
| Allowed drop | 0.5 °C | How far the temperature may drop at the end of a comfort period (optimal stop) |
| Maximum preheat time | 4 h | Upper limit for the preheat duration |
| Learning window | 30 min | Length of one learning sample. Use longer windows for thermostats that report in 0.5 °C steps |
| Minimum confidence | 0.6 | Model confidence (0–1) required before the controller acts |

All settings can be changed later via **Configure** on the integration.

### Recommended start

1. Leave **Active control** off for one to two weeks.
2. Watch *Model confidence*, *Preheat duration* and *Heat-up time to comfort
   now*. They should become stable and realistic.
3. Disable any built-in preheat feature of your thermostat (for Nest:
   *Early-On* and *True Radiant*), so the two do not work against each other.
4. Turn **Active control** on.

---

## Entities

| Entity | Description |
|---|---|
| Status | `shadow`, `learning`, `active`, `manual_override`, `thermostat_not_heating`, `waiting_for_sensors` |
| Target setpoint | The setpoint the controller wants right now |
| Reason | `eco`, `preheat`, `comfort` or `optimal_stop` |
| Preheat start | When heating starts for the next comfort period |
| Preheat duration | Planned preheat time in minutes |
| Optimal stop | When heating stops before the current comfort period ends |
| Heat-up time to comfort now | Minutes needed to reach comfort from the current temperature |
| Heat loss coefficient | Learned `k` (diagnostic) |
| Heating power | Learned `h` (diagnostic) |
| Model confidence | 0–100 % (diagnostic) |
| Learning samples | Number of samples used (diagnostic) |
| Active control (switch) | Off = shadow mode, on = the controller sets the thermostat |

The learned model is stored in `.storage/auto_thermostat.<entry_id>` and
survives restarts.

---

## Dashboard card

The integration ships its own dashboard card. It is loaded automatically: no
extra HACS frontend download and no resource to add.

![Full Automate Thermostat card](docs/card.png)

The card shows the whole process in one view:

- **Header**: inside, outside, controller target and thermostat setpoint, the
  status and reason, and the next planned action in plain language
  (for example *"Preheat starts at 05:42 (in 6 h 12 min), comfort 20.0° at 07:00"*).
  The *Active control* switch is built in.
- **Timeline**: the last 12 hours from history and the next 12 hours from the
  model. It shows the inside temperature and the prediction, the outside
  temperature, the thermostat setpoint, the controller target, comfort periods,
  when the heating was on, and the planned preheat window. Hover for values.
- **Learning**: model confidence, learning progress for cooling and heating
  samples, and the learned parameters (heat loss, heating power, half-life of
  cooling, maximum reachable temperature, current heat-up time).

Add it via **Edit dashboard → Add card → Full Automate Thermostat**, or in YAML:

```yaml
type: custom:auto-thermostat-card
```

All options are optional:

| Option | Default | Description |
|---|---|---|
| `entity` | auto-detected | The integration's *Status* sensor |
| `switch` | auto-detected | The *Active control* switch |
| `title` | `Smart heating` | Card title |
| `hours_past` | `12` | Hours of history in the timeline |
| `hours_future` | `12` | Hours of prediction in the timeline |
| `show_header` | `true` | Show the header section |
| `show_chart` | `true` | Show the timeline |
| `show_learning` | `true` | Show the learning section |

Use the `show_*` options to split the card into several cards, for example a
compact header on the main dashboard and the timeline and learning section on
a separate view:

```yaml
type: vertical-stack
cards:
  - type: custom:auto-thermostat-card
    show_chart: false
    show_learning: false
  - type: custom:auto-thermostat-card
    show_header: false
    hours_past: 24
    hours_future: 12
```

The card follows the Home Assistant language (English and Dutch included) and
theme (light and dark).

> After updating the integration, refresh your browser (or clear the app
> cache) if the card does not show the latest version.

### Thermostat card

A second card controls the thermostat itself, in three layouts. It works with
any `climate` entity; when the integration is set up for the same thermostat,
the smart controller is built in.

![Full Automate Thermostat control card](docs/control-card.png)

| Layout | Contents |
|---|---|
| `compact` | One row: current temperature and action, a −/+ stepper, icon drop-down menus for mode, preset, fan and swing, and an *Active control* button |
| `normal` | A dial to drag the setpoint, inside, outside, humidity and controller target, buttons for mode and preset, the next planned action and the *Active control* switch |
| `extra` | A large dial, all controls, the smart controller (status, reason, preheat start, optimal stop, next schedule change, model confidence) and the last 24 hours with heating time and average temperature |

The dial shows the setpoint (knob), the measured temperature (ring) and the
controller target (magenta arrow). Thermostats with a temperature range
(`heat_cool`) get two knobs, and fan mode, swing mode and target humidity are
shown when the thermostat supports them.

```yaml
type: custom:auto-thermostat-control-card
mode: extra            # compact, normal or extra
```

| Option | Default | Description |
|---|---|---|
| `entity` | the integration's thermostat | The `climate` entity |
| `mode` | `normal` | `compact`, `normal` or `extra` |
| `name` | the entity name | Card title |
| `status_entity` | auto-detected | The integration's *Status* sensor |
| `show_controller` | `true` | Show the smart controller |

The card can also be configured in the visual editor.

---

## Troubleshooting

Enable debug logging to see every learning sample and decision:

```yaml
logger:
  logs:
    custom_components.auto_thermostat: debug
```

---

## Roadmap

- Bootstrap the model from existing long-term statistics.
- Learn dead time and overshoot after the heating stops.
- Use the weather forecast instead of the current outdoor temperature.
- Per-room temperature sensors with learned offsets.
- Learn occupancy from motion sensors and suggest a schedule.
- Solar gain and wind.

---

## Development

```bash
python3 -m unittest discover tests -v
```

The model (`model.py`) and planner (`planner.py`) have no Home Assistant
dependencies and are fully unit tested.

## License

[MIT](LICENSE)
