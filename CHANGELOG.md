# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/).

## [0.6.0] - 2026-12-12

### Added
- Sun: with light sensors in the rooms the model gets a sun term `s`. The sun
  position (elevation and azimuth, so summer and winter), the direction of
  the windows and a learned skyline (buildings, balcony, trees) decide how
  much sun reaches the windows; the light level tells whether it shines.
  Light while the sun is down (lamps) is ignored.
- The skyline is learned per 10° × 2° of sky: sun measured inside proves the
  windows see that part, no sun on two different clear days shows something
  is in the way. A first estimate comes from the floor the home is on.
- Plans count on sun heat while the sun shines, for at most two hours and
  never after it goes behind the skyline.
- New setup step *Sun* with light sensors, direction of the windows, floor
  and sun threshold.
- Sensors *Sun heat gain*, *Sun on the windows* and *Sun heat at full sun*.
- Card: a sun section with a sky chart (learned skyline, today's sun path,
  the sun now) and the sun figures. Option `show_sun`.

### Changed
- Learning windows follow the heating instead of the clock. A window with
  heating lasts until an hour after the last burn, so the heat that radiators
  give off after the burn is counted, and windows without heating only start
  after that afterglow. With fixed 30-minute windows the heating power came
  out several times too low (for example 0.4 instead of about 1.5 °C/h).
- Window edges are placed at the steps of the temperature reading, where the
  real temperature is known to within a few hundredths of a degree, instead
  of using readings that can be a quarter of a degree off.
- The confidence follows the prediction error over about a day and a half of
  data instead of the last ten hours, so it no longer jumps up and down, and
  needs 36 samples (8 without and 12 with heating) of the new, longer kind.
- One window far off the model (strong sun, an open door) can only move the
  model a little.
- The *Learning window* option is now the *Minimum learning window*,
  default 60 minutes.

### Migration
- A model saved by an earlier version keeps its heat loss and free heat, but
  learns the heating power again from the default, and its sample counts
  start from zero: the old counts and heating power came from the old
  windows. Expect the confidence to be back above 60% after a few days.

## [0.5.0] - 2026-12-07

### Added
- Free heat term `g` in the thermal model: heat from sun, people, cooking
  and appliances during the day (08:00–22:00). It is learned together with
  the heat loss and heating power, and shown as the *Free heat gain* sensor
  and in the card's learning section.

### Changed
- Free heat is assumed to be zero at night, so the nights determine the heat
  loss. The old model read free heat as good insulation and underestimated
  the heat loss by roughly 40% in a house with daytime gains, which made
  optimal stop too early.
- Optimal start, optimal stop and the card's prediction use free heat only
  for intervals where it is expected the whole time.
- A model saved by an earlier version keeps its learned values and sample
  counts, and re-learns faster for a while.

## [0.4.0] - 2026-12-03

### Added
- Timeline card: `line_settings` with a colour and line style (`solid`,
  `dotted`, `dashed`, `dashdot` or `none`) for every series: inside,
  predicted, outside, thermostat setpoint, controller target, heating,
  planned preheat and comfort. The legend follows the chosen styles.
- Visual editor for the timeline card, including the line settings.

### Changed
- The heating, planned preheat and comfort bars under the chart can now be
  dotted or dashed as well.

## [0.3.2] - 2026-12-03

### Changed
- Thermostat card, normal layout on narrow cards: inside temperature,
  humidity and mode are shown side by side under the dial instead of stacked.
- On very narrow cards the mode and preset buttons show text only, so the
  labels are not cut off.

## [0.3.1] - 2026-12-03

### Changed
- The thermostat card is now a plain thermostat card: the smart controller
  (status, controller target, next action, *Active control*) is only shown
  in its own card. The `status_entity` and `show_controller` options are
  removed.
- Extra layout: tiles for average and min–max temperature of the last 24 hours.
- Normal layout: mode and preset buttons use the full card width.

## [0.3.0] - 2026-12-03

### Added
- Thermostat card `custom:auto-thermostat-control-card` with three layouts:
  `compact` (one row with stepper and icon menus), `normal` (dial, mode and
  preset buttons, smart control) and `extra` (large dial, all controls, the
  smart controller and the last 24 hours).
- Drag the setpoint on the dial, or use the −/+ buttons or arrow keys.
  Changes are sent once after a short pause.
- Support for temperature ranges, fan mode, swing mode and target humidity.
- Visual editor for the thermostat card.

### Changed
- Both cards are served from one folder and loaded automatically.

## [0.2.2] - 2026-12-02

### Changed
- Card timeline: fixed high-contrast colours instead of the theme colour,
  solid lines instead of dashed and dotted ones, and a separate amber colour
  for the thermostat setpoint.
- The future is shown as a soft tinted area with a "now" label instead of a
  vertical line, and the prediction has a light gradient fill.
- Preheat start and optimal stop are shown as labelled dots on the predicted
  curve instead of vertical dashed lines.

### Fixed
- The "stop" marker could appear in the past while the house was already
  coasting.

## [0.2.1] - 2026-12-02

### Added
- Integration icon and logo (light and dark) in `brand/`, shown in Home
  Assistant 2026.3+ and in HACS.

## [0.2.0] - 2026-12-02

### Added
- Built-in dashboard card `custom:auto-thermostat-card`, registered
  automatically: status, next action, 24 h timeline with history and model
  prediction, learning progress and learned parameters. English and Dutch,
  light and dark theme, hover tooltip, built-in *Active control* toggle.
- The Status sensor exposes all data the card needs as attributes (excluded
  from the recorder database).

## [0.1.0] - 2026-12-02

### Added
- Self-learning thermal model (heat loss coefficient `k`, heating power `h`)
  trained online with recursive least squares and slow forgetting.
- Optimal start: preheat as late as possible to reach comfort on time.
- Optimal stop: drop to eco before the comfort period ends when the house
  can coast.
- Shadow mode (default) and an *Active control* switch.
- Manual override detection: backs off until the next schedule change.
- Config and options flow, English and Dutch translations.
- Diagnostic sensors for status, decisions and learned parameters.

[0.2.2]: https://github.com/poudenes/Full-Automate-Thermostat-HA/releases/tag/v0.2.2
[0.2.1]: https://github.com/poudenes/Full-Automate-Thermostat-HA/releases/tag/v0.2.1
[0.2.0]: https://github.com/poudenes/Full-Automate-Thermostat-HA/releases/tag/v0.2.0
[0.1.0]: https://github.com/poudenes/Full-Automate-Thermostat-HA/releases/tag/v0.1.0
