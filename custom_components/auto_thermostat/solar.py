"""Sun on the windows: geometry, a learned skyline and a short forecast.

Pure Python, no Home Assistant imports, so it can be unit tested on its own.

How much heat the sun brings in depends on three things:

1. Where the sun is. Its elevation and azimuth follow from the time and the
   location, so summer and winter are taken into account by themselves: a
   low winter sun shines straight onto a window facing south, a high summer
   sun hits it at a steep angle and brings in far less heat.
2. Whether the sky is clear. Light sensors in the rooms tell: when the sun
   is up and the light level is above a threshold, the sun is shining in.
   When the sun is down, any light comes from lamps and is ignored.
3. Whether something is in the way. Buildings across the street hide a low
   sun, a balcony above hides a high summer sun, trees hide part of it in
   summer. That *skyline* is learned: the sky is divided into cells of
   AZ_STEP by EL_STEP degrees, and every minute the cell the sun is in gets
   evidence. Sun measured inside proves the cell is open. No sun inside while
   the sky was clear (sun measured shortly before or after) shows something
   is in the way. Until a cell has evidence, an estimate from the floor the
   home is on is used. The evidence slowly fades, so the skyline follows
   the seasons (leaves on trees).

The result is `sun_input`: 0 (no sun on the windows) to 1 (a clear sun high
enough to be at full strength, straight onto the glass). The thermal model
learns how many °C/h the house warms up per unit of it.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
import math

AZ_STEP = 10  # degrees per skyline column
EL_STEP = 2  # degrees per skyline row
EL_MAX = 90

# Light sensors in W/m² are converted to lux with the luminous efficacy of
# daylight, so one threshold works for both.
LUX_PER_WATT = 110.0
DEFAULT_SUN_THRESHOLD = 2500.0  # lx inside: well above lamps, below sunshine

# A low sun is "seen" through a cell when that many minutes of sunshine were
# measured in it.
OPEN_MINUTES = 3.0
# Minutes of clear sky without sun inside after which a cell counts as half
# blocked (and so on: 2x this -> one third open). The sun spends a few
# minutes in a cell, so this takes about two clear days.
BLOCKED_MINUTES = 6.0
# Sun measured within this time before or after means the sky was clear.
CLEAR_SKY_WINDOW = timedelta(minutes=45)
# Clear sky without sun inside only counts once it happened on this many
# different days: a passing cloud rarely hides the same spot twice, a
# building always does.
BLOCKED_DAYS = 2
# Buildings hide the sun from below: once the sun was seen in a direction,
# it is visible higher up in that direction too, up to this elevation. Above
# it a balcony or overhang can hide a high summer sun.
OVERHANG_MIN_ELEVATION = 25.0
# Evidence halves in this time, so the skyline follows the seasons.
EVIDENCE_HALF_LIFE_DAYS = 120.0

# Estimate of the skyline before anything is learned: buildings of this
# height at this distance, seen from the middle of a window on the floor the
# home is on (ground floor = 0).
NEIGHBOUR_HEIGHT_M = 13.5
NEIGHBOUR_DISTANCE_M = 30.0
FLOOR_HEIGHT_M = 3.0
PRIOR_OPEN_BELOW_HORIZON = 0.1

# The forecast assumes sunshine continues for this long while the sun is
# measured, and never assumes sun when it is not shining now.
SUN_PERSIST = timedelta(hours=2)


# ---------------------------------------------------------------- geometry
def sun_position(moment: datetime, latitude: float, longitude: float) -> tuple[float, float]:
    """(elevation, azimuth) of the sun in degrees. Azimuth: 0 north, 90 east.

    NOAA's simplified algorithm; accurate to a fraction of a degree, which is
    far better than the skyline cells need.
    """
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    utc = moment.astimezone(timezone.utc)
    day_of_year = utc.timetuple().tm_yday
    hour = utc.hour + utc.minute / 60 + utc.second / 3600
    gamma = 2 * math.pi / 365 * (day_of_year - 1 + (hour - 12) / 24)
    eq_time = 229.18 * (
        0.000075
        + 0.001868 * math.cos(gamma)
        - 0.032077 * math.sin(gamma)
        - 0.014615 * math.cos(2 * gamma)
        - 0.040849 * math.sin(2 * gamma)
    )
    decl = (
        0.006918
        - 0.399912 * math.cos(gamma)
        + 0.070257 * math.sin(gamma)
        - 0.006758 * math.cos(2 * gamma)
        + 0.000907 * math.sin(2 * gamma)
        - 0.002697 * math.cos(3 * gamma)
        + 0.00148 * math.sin(3 * gamma)
    )
    true_solar_minutes = hour * 60 + eq_time + 4 * longitude
    hour_angle = math.radians(true_solar_minutes / 4 - 180)
    lat = math.radians(latitude)
    cos_zenith = math.sin(lat) * math.sin(decl) + math.cos(lat) * math.cos(decl) * math.cos(
        hour_angle
    )
    cos_zenith = min(max(cos_zenith, -1.0), 1.0)
    zenith = math.acos(cos_zenith)
    elevation = 90 - math.degrees(zenith)
    azimuth = math.degrees(
        math.atan2(
            math.sin(hour_angle),
            math.cos(hour_angle) * math.sin(lat) - math.tan(decl) * math.cos(lat),
        )
    )
    return elevation, (azimuth + 180) % 360


def clear_sky(elevation: float) -> float:
    """Strength of direct sunlight on a clear day, relative to a high sun.

    A low sun travels through more air and is weaker.
    """
    if elevation <= 0.5:
        return 0.0
    air_mass = 1 / math.sin(math.radians(elevation))
    return min(0.7 ** (air_mass**0.678) / 0.7, 1.0)


def incidence(elevation: float, azimuth: float, facing: float) -> float:
    """How straight the sun shines onto a vertical window facing `facing`."""
    if elevation <= 0:
        return 0.0
    value = math.cos(math.radians(elevation)) * math.cos(math.radians(azimuth - facing))
    return max(value, 0.0)


def prior_horizon(floor: float) -> float:
    """Estimated elevation (degrees) below which buildings hide the sun."""
    eye = max(floor, 0) * FLOOR_HEIGHT_M + 1.5
    above = NEIGHBOUR_HEIGHT_M - eye
    if above <= 0:
        return 1.0
    return max(math.degrees(math.atan(above / NEIGHBOUR_DISTANCE_M)), 1.0)


# ------------------------------------------------------------------ skyline
def _cell(elevation: float, azimuth: float) -> tuple[int, int]:
    return int(azimuth % 360 // AZ_STEP), int(min(max(elevation, 0), EL_MAX - 0.01) // EL_STEP)


@dataclass
class _Evidence:
    open: float = 0.0  # minutes of sun measured inside
    blocked: float = 0.0  # minutes of clear sky without sun inside
    updated: float = 0.0  # unix time of the last change
    blocked_days: int = 0  # different days with blocked evidence
    last_blocked_day: int = 0  # day number (unix days) of the last one


@dataclass
class Skyline:
    """Which parts of the sky the windows can see."""

    floor: float = 0.0
    cells: dict[tuple[int, int], _Evidence] = field(default_factory=dict)
    # per column: lowest row where the sun was seen (cache, rebuilt on change)
    _lowest: dict[tuple[int, float], int] | None = field(default=None, repr=False)

    def _lowest_seen(self, col: int, minutes: float) -> int | None:
        if self._lowest is None:
            lowest: dict[tuple[int, float], int] = {}
            for (c, r), ev in self.cells.items():
                for need in (1.0, OPEN_MINUTES):
                    if ev.open >= need and r < lowest.get((c, need), 10**6):
                        lowest[(c, need)] = r
            self._lowest = lowest
        return self._lowest.get((col, minutes))

    def _faded(self, cell: tuple[int, int], now: float) -> _Evidence | None:
        ev = self.cells.get(cell)
        if ev is None:
            return None
        days = max(now - ev.updated, 0) / 86400
        factor = 0.5 ** (days / EVIDENCE_HALF_LIFE_DAYS)
        if factor < 0.999:
            ev.open *= factor
            ev.blocked *= factor
            self._lowest = None
        ev.updated = now
        return ev

    def add(self, elevation: float, azimuth: float, now: float, sunny: bool, minutes: float = 1.0) -> None:
        cell = _cell(elevation, azimuth)
        ev = self._faded(cell, now) or self.cells.setdefault(cell, _Evidence(updated=now))
        if sunny:
            ev.open += minutes
            self._lowest = None
        else:
            ev.blocked += minutes
            day = int(now // 86400)
            if day != ev.last_blocked_day:
                ev.blocked_days += 1
                ev.last_blocked_day = day

    def prior(self, elevation: float, azimuth: float | None = None) -> float:
        """Openness before evidence: open above the estimated horizon, or
        above a lower cell in the same column where the sun was seen."""
        horizon = prior_horizon(self.floor)
        if azimuth is not None:
            seen = self._lowest_seen(_cell(0, azimuth)[0], 1.0)
            if seen is not None:
                horizon = min(horizon, seen * EL_STEP)
        return 1.0 if elevation >= horizon else PRIOR_OPEN_BELOW_HORIZON

    def _seen_below(self, col: int, row: int) -> bool:
        lowest = self._lowest_seen(col, OPEN_MINUTES)
        return lowest is not None and lowest < row

    def openness(self, elevation: float, azimuth: float, now: float | None = None) -> float:
        """0 (hidden) .. 1 (open) for the sun at this position."""
        if elevation <= 0:
            return 0.0
        col, row = _cell(elevation, azimuth)
        if elevation < OVERHANG_MIN_ELEVATION and self._seen_below(col, row):
            return 1.0
        ev = self.cells.get((col, row))
        if ev is None:
            return self.prior(elevation, azimuth)
        if now is not None:
            days = max(now - ev.updated, 0) / 86400
            factor = 0.5 ** (days / EVIDENCE_HALF_LIFE_DAYS)
            opened, blocked = ev.open * factor, ev.blocked * factor
        else:
            opened, blocked = ev.open, ev.blocked
        if opened >= OPEN_MINUTES:
            return 1.0
        if ev.blocked_days < BLOCKED_DAYS:
            blocked = 0.0
        base = max(self.prior(elevation, azimuth), opened / OPEN_MINUTES)
        return base / (1 + blocked / BLOCKED_MINUTES)

    def columns(self, facing: float) -> list[dict]:
        """Learned skyline per column in front of the windows, for display.

        lower: lowest elevation at which the sun reaches the windows
        upper: highest elevation (balcony or overhang above), or None
        learned: whether the column has evidence
        """
        result = []
        for col in range(360 // AZ_STEP):
            az = col * AZ_STEP + AZ_STEP / 2
            if incidence(1, az, facing) <= 0.05:
                continue
            rows = [
                self.openness(r * EL_STEP + EL_STEP / 2, az) >= 0.5
                for r in range(EL_MAX // EL_STEP)
            ]
            seen_open = [
                r for r, ok in enumerate(rows)
                if ok and (col, r) in self.cells and self.cells[(col, r)].open >= 1.0
            ]
            seen_blocked = [
                r for r, ok in enumerate(rows) if not ok and (col, r) in self.cells
            ]
            lower = next((r * EL_STEP for r, ok in enumerate(rows) if ok), None)
            upper = None
            if seen_open:
                top = max(seen_open)
                below = [r for r in seen_blocked if r < top]
                above = [r for r in seen_blocked if r > top]
                if below:  # buildings: the sun was seen above them
                    lower = (max(below) + 1) * EL_STEP
                above = [r for r in above if r * EL_STEP >= OVERHANG_MIN_ELEVATION]
                if above:  # balcony or overhang above the sun's path
                    upper = min(above) * EL_STEP
            elif seen_blocked:
                # never seen here yet, but hidden up to this height
                low = [r for r in seen_blocked if r * EL_STEP < OVERHANG_MIN_ELEVATION]
                if low:
                    lower = (max(low) + 1) * EL_STEP
            learned = any(c == col for c, _ in self.cells)
            result.append({"az": az, "lower": lower, "upper": upper, "learned": learned})
        return result

    def as_dict(self) -> dict:
        return {
            "cells": [
                [c, r, round(e.open, 2), round(e.blocked, 2), round(e.updated),
                 e.blocked_days, e.last_blocked_day]
                for (c, r), e in self.cells.items()
                if e.open >= 0.01 or e.blocked >= 0.01
            ]
        }

    @classmethod
    def from_dict(cls, data: dict | None, floor: float = 0.0) -> Skyline:
        sky = cls(floor=floor)
        for item in (data or {}).get("cells", []):
            try:
                col, row, opened, blocked, updated = item[:5]
                days, last_day = (item[5], item[6]) if len(item) >= 7 else (0, 0)
                sky.cells[(int(col), int(row))] = _Evidence(
                    float(opened), float(blocked), float(updated), int(days), int(last_day)
                )
            except (TypeError, ValueError):
                continue
        return sky


# -------------------------------------------------------------- the tracker
@dataclass
class SunReading:
    elevation: float
    azimuth: float
    light: float | None  # lux, or None when no sensor reports
    sunny: bool
    sun_input: float  # 0..1, measured sun on the windows


class SunTracker:
    """Feeds the skyline every minute and forecasts sun on the windows."""

    def __init__(
        self,
        latitude: float,
        longitude: float,
        facing: float = 180.0,
        floor: float = 0.0,
        threshold: float = DEFAULT_SUN_THRESHOLD,
        enabled: bool = True,
    ) -> None:
        self.latitude = latitude
        self.longitude = longitude
        self.facing = facing
        self.threshold = threshold
        self.enabled = enabled
        self.skyline = Skyline(floor=floor)
        self.last: SunReading | None = None
        self._last_sunny: datetime | None = None
        # cells seen without sun, waiting to learn whether the sky was clear
        self._pending: deque[tuple[datetime, float, float]] = deque()

    # ------------------------------------------------------------ geometry
    def position(self, moment: datetime) -> tuple[float, float]:
        return sun_position(moment, self.latitude, self.longitude)

    def potential(self, moment: datetime) -> float:
        """Sun on the windows at a moment if the sky is clear (0..1)."""
        el, az = self.position(moment)
        if el <= 0:
            return 0.0
        return (
            clear_sky(el)
            * incidence(el, az, self.facing)
            * self.skyline.openness(el, az, moment.timestamp())
        )

    # -------------------------------------------------------------- update
    def update(self, now: datetime, light_values: list[float]) -> SunReading:
        """Process one minute of light readings (lux). Returns the reading."""
        el, az = self.position(now)
        light = max(light_values) if light_values else None
        sunny = bool(self.enabled and light is not None and el > 0 and light >= self.threshold)
        sun_input = clear_sky(el) * incidence(el, az, self.facing) if sunny else 0.0

        if self.enabled and light is not None and el > 0 and incidence(el, az, self.facing) > 0:
            self._learn_skyline(now, el, az, sunny)
        if sunny:
            self._last_sunny = now
        self.last = SunReading(el, az, light, sunny, sun_input)
        return self.last

    def _learn_skyline(self, now: datetime, el: float, az: float, sunny: bool) -> None:
        ts = now.timestamp()
        while self._pending and now - self._pending[0][0] > CLEAR_SKY_WINDOW:
            self._pending.popleft()  # no sun around it: probably clouds
        if sunny:
            self.skyline.add(el, az, ts, True)
            # the sky was clear: the minutes without sun just before were
            # blocked by something
            for _, p_el, p_az in self._pending:
                self.skyline.add(p_el, p_az, ts, False)
            self._pending.clear()
            return
        if self._last_sunny is not None and now - self._last_sunny <= CLEAR_SKY_WINDOW:
            self.skyline.add(el, az, ts, False)
        else:
            self._pending.append((now, el, az))

    # ------------------------------------------------------------ forecast
    @property
    def sunny_now(self) -> bool:
        return self.last is not None and self.last.sunny

    def forecast(self, moment: datetime, now: datetime | None = None) -> float:
        """Expected sun on the windows at a moment (0..1).

        Only while the sun shines now, and for at most SUN_PERSIST ahead:
        plans never count on sun that is not there yet.
        """
        if not self.enabled or not self.sunny_now:
            return 0.0
        now = now or (self._last_sunny or moment)
        if moment - now > SUN_PERSIST or moment < now - timedelta(minutes=5):
            return 0.0
        return self.potential(moment)

    def sun_end(self, now: datetime, horizon: timedelta = timedelta(hours=10)) -> datetime | None:
        """When the sun leaves the windows today (clear sky), or None."""
        def reaches(moment: datetime) -> bool:
            el, az = self.position(moment)
            return (
                self.potential(moment) > 0.02
                and self.skyline.openness(el, az, moment.timestamp()) >= 0.5
            )

        if not reaches(now):
            return None
        moment = now
        while moment - now < horizon:
            moment += timedelta(minutes=5)
            if not reaches(moment):
                return moment
        return None

    def day_path(self, day: datetime, step: timedelta = timedelta(minutes=15)) -> list[list[float]]:
        """[azimuth, elevation, potential] over a day, while the sun is up."""
        start = day.replace(hour=0, minute=0, second=0, microsecond=0)
        result = []
        moment = start
        while moment < start + timedelta(days=1):
            el, az = self.position(moment)
            if el > 0:
                result.append([round(az, 1), round(el, 1), round(self.potential(moment), 3)])
            moment += step
        return result

    # --------------------------------------------------------- persistence
    def as_dict(self) -> dict:
        return {"skyline": self.skyline.as_dict()}

    def load(self, data: dict | None) -> None:
        self.skyline = Skyline.from_dict((data or {}).get("skyline"), self.skyline.floor)
