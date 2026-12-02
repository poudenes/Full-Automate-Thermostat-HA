# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/).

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

[0.2.1]: https://github.com/poudenes/Full-Automate-Thermostat-HA/releases/tag/v0.2.1
[0.2.0]: https://github.com/poudenes/Full-Automate-Thermostat-HA/releases/tag/v0.2.0
[0.1.0]: https://github.com/poudenes/Full-Automate-Thermostat-HA/releases/tag/v0.1.0
