"""Turns a stream of readings into learning samples.

Pure Python, no Home Assistant imports, so it can be unit tested on its own.

Two things make learning from a typical thermostat hard, and both are
handled here.

1. Readings come in steps (often 0.5 °C). The reading itself can be up to a
   quarter of a degree off, and the thermostat switches the heating on right
   after a downward step, so a raw reading at that moment is biased. But at
   the moment the reading *steps*, the real temperature is known precisely:
   when 17.0 becomes 16.5, it is 16.75. So every window starts and ends at a
   step, and uses that midpoint as its temperature.

2. Radiators keep giving off heat after a burn, and a thermostat in a hallway
   sees it late: most of the rise comes after the burn. A window with heating
   therefore only ends at a step that comes at least AFTERGLOW after the last
   burn, so the whole effect of the heat stays in the window. With a
   thermostat that cycles around its setpoint this is one full cycle, from
   one switch-on to the next.

Windows without heating only count when they start at least AFTERGLOW after
the last burn, so they show the clean heat loss. Every window lasts at least
`min_minutes`, so a reading that flips back and forth does not count.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from statistics import fmean

from .model import is_daytime

AFTERGLOW = timedelta(minutes=60)
MIN_WINDOW = timedelta(minutes=60)
MAX_WINDOW = timedelta(hours=24)
MAX_GAP = timedelta(minutes=5)


@dataclass
class Sample:
    """One finished window, ready for ThermalModel.learn()."""

    t_in_start: float
    t_in_end: float
    t_out: float
    heating_fraction: float
    hours: float
    middle: datetime
    kind: str  # "heat" or "cool"
    day_fraction: float  # share of the window during the day
    sun: float = 0.0  # mean sun on the windows (0..1)


@dataclass
class _Anchor:
    """Start of the running window: a step of the reading."""

    time: datetime
    temp: float
    clean: bool  # no afterglow of an earlier burn at the start
    t_out: list[float] = field(default_factory=list)
    heating: list[float] = field(default_factory=list)
    day: list[float] = field(default_factory=list)
    sun: list[float] = field(default_factory=list)


class WindowCollector:
    """Feed it one reading per minute; it returns finished samples."""

    def __init__(self, min_minutes: float = 60) -> None:
        self.min_length = max(timedelta(minutes=min_minutes), MIN_WINDOW)
        self._anchor: _Anchor | None = None
        self._reading: float | None = None
        self._last_tick: datetime | None = None
        self._last_on: datetime | None = None
        self._started: datetime | None = None

    def _since_burn(self, now: datetime) -> timedelta:
        """Time since the heating last ran (or since we started watching)."""
        ref = self._last_on or self._started or now
        return now - ref

    def tick(
        self,
        now: datetime,
        reading: float,
        t_out: float,
        heating: bool,
        sun: float = 0.0,
    ) -> list[Sample]:
        """Add a reading. Returns the sample a step completed, if any."""
        if self._last_tick is not None and now - self._last_tick > MAX_GAP:
            # missed readings (restart, sensor outage): start over
            self._anchor = None
            self._reading = None
            self._last_on = None
            self._started = None
        if self._started is None:
            self._started = now
        self._last_tick = now

        samples: list[Sample] = []
        previous = self._reading
        self._reading = reading
        if previous is not None and reading != previous:
            sample = self._step(now, (reading + previous) / 2)
            if sample is not None:
                samples.append(sample)

        if heating:
            self._last_on = now
        if self._anchor is not None:
            self._anchor.t_out.append(t_out)
            self._anchor.heating.append(1.0 if heating else 0.0)
            self._anchor.day.append(1.0 if is_daytime(now) else 0.0)
            self._anchor.sun.append(sun)
        return samples

    def _step(self, now: datetime, temp: float) -> Sample | None:
        """The reading stepped; the real temperature is `temp` right now."""
        a = self._anchor
        clean_here = self._since_burn(now) >= AFTERGLOW
        if a is None or not a.heating:
            self._anchor = _Anchor(now, temp, clean_here)
            return None

        length = now - a.time
        if length > MAX_WINDOW:
            # too long to trust (sensor stuck): start again here
            self._anchor = _Anchor(now, temp, clean_here)
            return None
        if length < self.min_length:
            return None  # keep the window running

        heated = any(a.heating)
        if heated:
            if not clean_here:
                return None  # afterglow still running: wait for a later step
            kind = "heat"
        elif a.clean:
            kind = "cool"
        else:
            # started in the afterglow of an earlier burn: not usable
            self._anchor = _Anchor(now, temp, clean_here)
            return None

        sample = Sample(
            t_in_start=a.temp,
            t_in_end=temp,
            t_out=fmean(a.t_out),
            heating_fraction=fmean(a.heating),
            hours=length.total_seconds() / 3600,
            middle=a.time + length / 2,
            kind=kind,
            day_fraction=fmean(a.day),
            sun=fmean(a.sun),
        )
        self._anchor = _Anchor(now, temp, clean_here)
        return sample
