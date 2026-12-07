"""Optimal start / optimal stop decisions.

Pure Python, no Home Assistant imports.

Idea: heat as *late* as possible and stop as *early* as possible. The longer
the house sits at a lower temperature, the less heat leaks out, while the
learned model makes sure it is still comfortable at the moments you asked for.

Free heat (sun, people) is only counted for an interval when it is expected
during the whole interval, so plans err on the warm side.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
import math

from .model import ThermalModel


@dataclass
class Decision:
    setpoint: float
    reason: str  # comfort | preheat | optimal_stop | eco
    preheat_start: datetime | None = None
    preheat_minutes: float | None = None
    stop_at: datetime | None = None


def decide(
    *,
    now: datetime,
    model: ThermalModel,
    t_in: float,
    t_out: float,
    comfort_temp: float,
    eco_temp: float,
    in_comfort: bool,
    next_change: datetime | None,
    max_preheat_hours: float = 4.0,
    allowed_drop: float = 0.5,
) -> Decision:
    """Return the setpoint the thermostat should have right now.

    in_comfort:  the schedule currently asks for comfort
    next_change: when the schedule flips (end of comfort, or next start)
    """
    if in_comfort:
        return _comfort_period(
            now, model, t_in, t_out, comfort_temp, eco_temp, next_change, allowed_drop
        )
    return _eco_period(
        now, model, t_in, t_out, comfort_temp, eco_temp, next_change, max_preheat_hours
    )


def _comfort_period(now, model, t_in, t_out, comfort, eco, end, allowed_drop):
    if end is None:
        return Decision(comfort, "comfort")
    coast = model.coast_hours(
        t_in, comfort - allowed_drop, t_out, model.gain_between(now, end)
    )
    # never stop early while we are not even at comfort yet
    if t_in < comfort - 0.25 or math.isinf(coast):
        stop_at = None if math.isinf(coast) else end
        return Decision(comfort, "comfort", stop_at=stop_at)
    stop_at = end - timedelta(hours=coast)
    if now >= stop_at:
        return Decision(eco, "optimal_stop", stop_at=stop_at)
    return Decision(comfort, "comfort", stop_at=stop_at)


def _eco_period(now, model, t_in, t_out, comfort, eco, start, max_preheat):
    if start is None:
        return Decision(eco, "eco")
    hours_until = (start - now).total_seconds() / 3600
    if hours_until <= 0:
        return Decision(comfort, "preheat", preheat_start=start, preheat_minutes=0)

    # The house keeps cooling until we start, so the start temperature depends
    # on the start moment itself. A few fixed-point iterations settle it.
    def heat_gain(hours: float) -> float:
        hours = 0.0 if math.isinf(hours) else min(hours, hours_until)
        return model.gain_between(start - timedelta(hours=hours), start)

    need = model.heat_up_hours(t_in, comfort, t_out, heat_gain(hours_until))
    for _ in range(6):
        if math.isinf(need):
            break
        idle = max(hours_until - need, 0.0)
        idle_gain = model.gain_between(now, now + timedelta(hours=idle))
        # the thermostat keeps eco temp as a floor
        t_at_start = max(model.predict_cooling(t_in, t_out, idle, idle_gain), eco)
        need = model.heat_up_hours(
            min(t_in, t_at_start), comfort, t_out, heat_gain(need)
        )

    need = min(need, max_preheat)
    preheat_start = start - timedelta(hours=need)
    minutes = round(need * 60, 1)
    if now >= preheat_start:
        return Decision(comfort, "preheat", preheat_start, minutes)
    return Decision(eco, "eco", preheat_start, minutes)
