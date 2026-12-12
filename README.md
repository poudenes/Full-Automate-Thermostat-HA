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
dT_in/dt = -k · (T_in − T_out) + h · u + g · d + s · S
```

| Symbol | Meaning |
|---|---|
| `k` | heat loss coefficient (1/h): how fast the house cools towards the outdoor temperature |
| `h` | heating power (°C/h): how fast the heating warms the house at full burn |
| `u` | fraction of the time the heating was on (0..1) |
| `g` | free heat (°C/h) during the day: sun, people, cooking, appliances |
| `d` | 1 during the day (08:00–22:00), 0 at night |
| `s` | sun heat (°C/h): how fast a full sun straight onto the windows warms the house (only with light sensors) |
| `S` | sun on the windows right now, 0..1 (see [Sun](#sun)) |

Free heat is assumed to be zero at night. The nights then show how fast the
house really loses heat, and the days how much free heat comes in. Without
this split, free heat would look like good insulation and the controller would
stop heating too early. Plans only count on free heat for an interval when it
is expected during the whole interval, so a night preheat never relies on
sunshine that comes later.

Samples are added to a recursive least squares estimator. A slow forgetting
factor (about ten days of data) lets the model follow the seasons. Samples
with impossible rates are rejected, and a sample far off the model (strong
sun, an open door) can only move it a little.

### Sun

With light sensors in the rooms (for example the lux sensor of a motion
sensor), the sun gets its own term in the model. Without them, sunshine is
part of the average free heat `g`.

Three things decide how much heat the sun brings in:

1. **Where the sun is.** Its elevation and azimuth follow from the time and
   your home's location, so summer and winter are taken into account by
   themselves. A low winter sun shines straight onto a window facing south
   and brings in much more heat than a high summer sun.
2. **Whether the sun shines in.** When the sun is up and the light level is
   above the *sun threshold* (default 2500 lx), the sun is shining in. With
   the sun down, light comes from lamps and is ignored.
3. **Whether something is in the way.** Buildings across the street, a
   balcony above, trees. This **skyline** is learned: the sky is divided into
   cells of 10° × 2°. Sun measured inside proves that the windows see a cell.
   No sun inside on two different days while the sky was clear (sun measured
   shortly before or after) shows that something is in the way. Until a cell
   is learned, an estimate from the *floor* your home is on is used. Evidence
   slowly fades, so the skyline follows the seasons.

From this, `S` is the strength of a clear sun (weaker when low) × how straight
it shines onto the glass × whether the windows see it. The model learns `s`:
how many °C/h a full sun warms your home.

Plans count on the sun only while it shines now, for at most two hours, and
never after it goes behind the skyline. So the controller can stop heating
earlier on a sunny afternoon, but it never skips preheating because of sun
that might come.

### Learning windows

Learning windows follow the heating, not the clock:

- **Edges at the steps of the reading.** Many thermostats report in 0.5 °C
  steps. The moment the reading steps from 17.0 to 16.5, the real temperature
  is 16.75, so every window starts and ends at a step and uses that midpoint.
  That is far more precise than the reading itself.
- **Heating windows include the afterglow.** Radiators keep giving off heat
  after a burn, and the thermostat sees it late: most of the rise often comes
  after the heating has stopped. A window with heating ends only at a step at
  least an hour after the last burn, so the whole effect of the heat is in it.
  With a thermostat that cycles around a fixed setpoint, that is one cycle.
- **Cooling windows start after the afterglow**, so they show the clean heat
  loss.

Windows last at least the *Minimum learning window* (default 60 minutes). With
fixed 30-minute windows (before 0.6.0) the rise after a burn landed in a
window "without heating", which made the heating power look several times too
low and the confidence jump up and down.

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
| Minimum learning window | 60 min | Shortest learning sample; windows follow the heating and are often longer (see [Learning windows](#learning-windows)) |
| Minimum confidence | 0.6 | Model confidence (0–1) required before the controller acts |

Step 3 (optional) sets up the sun:

| Option | Default | Description |
|---|---|---|
| Light sensors | – | Light sensors in the rooms (lux, or W/m²). The highest value counts. Leave empty to skip the sun |
| Direction of the windows | 180° | 0 = north, 90 = east, 180 = south, 270 = west |
| Floor | 0 | Floor your home is on (0 = ground floor), for the first estimate of the skyline |
| Sun threshold | 2500 lx | Light level inside that means the sun is shining in |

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
| Free heat gain | Learned `g`, free heat during the day (diagnostic) |
| Sun heat gain | How fast the sun warms the house right now (°C/h) |
| Sun on the windows | `S` right now, 0–100 % |
| Sun heat at full sun | Learned `s` (diagnostic) |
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
- **Sun** (with light sensors): a sky chart in front of your windows with the
  learned skyline, today's sun path and where the sun is now, plus the sun on
  the windows, the sun heat now and at full sun, the light level inside and
  when the sun leaves the windows.

  ![Sun section](docs/sun-card.png)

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
| `show_sun` | `true` | Show the sun section (only with light sensors) |
| `line_settings` | – | Colour and line style per timeline series, see below |

### Line settings

Every series in the timeline can get its own colour and line style. Colours
can be any CSS colour (`"#2196f3"`, `orange`, `rgb(255, 112, 67)`) or an
`[r, g, b]` list. Line styles: `solid`, `dotted`, `dashed`, `dashdot` or
`none` to hide the series. All settings are optional, and they can also be
set in the visual editor under *Line settings*.

```yaml
type: custom:auto-thermostat-card
line_settings:
  inside_color: "#2196f3"
  inside_line: solid
  predicted_color: "#f06292"
  predicted_line: dashed
  outside_color: "#cfd8dc"
  outside_line: solid
  thermostat_setpoint_color: orange
  thermostat_setpoint_line: solid
  controlled_target_color: "#e040fb"
  controlled_target_line: dotted
  heating_color: "#ff7043"
  heating_line: dotted
  planned_preheat_color: "#e53935"
  planned_preheat_line: dashdot
  comfort_color: "#43a047"
  comfort_line: solid
```

| Series | Default colour | Shown as |
|---|---|---|
| `inside` | `#29b6f6` light blue | Measured inside temperature |
| `predicted` | same as inside | The model's prediction, with a light fill |
| `outside` | `#8fa3ad` grey | Outside temperature |
| `thermostat_setpoint` | `#ffb300` amber | Setpoint of the thermostat |
| `controlled_target` | `#d946ef` magenta | The setpoint the controller wants |
| `heating` | `#ff6e40` orange | Bar under the chart while the heating was on |
| `planned_preheat` | `#ff6e40` orange (faded) | Bar for the planned preheat |
| `comfort` | `#4caf50` green | Comfort periods (background, bar and the comfort temperature line) |

The legend under the chart follows the same colours and styles.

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

A second card is a plain thermostat card in three layouts. It works with any
`climate` entity and does not depend on the smart controller: the controller
has its own card above.

![Full Automate Thermostat thermostat card](docs/control-card.png)

| Layout | Contents |
|---|---|
| `compact` | One row: temperature, humidity and action, a −/+ stepper, and icon drop-down menus for mode, preset, fan and swing |
| `normal` | A dial to drag the setpoint, temperature, humidity and mode, and buttons for mode and preset |
| `extra` | A large dial, all controls, and the last 24 hours: a chart, heating time, average and min–max temperature |

The dial shows the setpoint (knob) and the measured temperature (ring).
Thermostats with a temperature range (`heat_cool`) get two knobs, and fan mode,
swing mode and target humidity are shown when the thermostat supports them.

```yaml
type: custom:auto-thermostat-control-card
entity: climate.my_thermostat
mode: extra            # compact, normal or extra
```

| Option | Default | Description |
|---|---|---|
| `entity` | first `climate` entity | The thermostat |
| `mode` | `normal` | `compact`, `normal` or `extra` |
| `name` | the entity name | Card title |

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
- Use the weather forecast instead of the current outdoor temperature, and
  its cloud cover to plan with tomorrow's sun.
- Per-room temperature sensors with learned offsets.
- Learn occupancy from motion sensors and suggest a schedule.
- Windows in more than one direction, and wind.

---

## Development

```bash
python3 -m unittest discover tests -v
```

The model (`model.py`) and planner (`planner.py`) have no Home Assistant
dependencies and are fully unit tested.

## License

[MIT](LICENSE)
