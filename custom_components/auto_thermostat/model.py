"""Self-learning thermal model of a house.

Pure Python, no Home Assistant imports, so it can be unit tested on its own.

The house is modelled as a single thermal mass (first-order RC model):

    dT_in/dt = -k * (T_in - T_out) + h * u + g * d

    k  [1/h]   heat loss coefficient: how fast the house cools down towards
               the outdoor temperature
    h  [°C/h]  heating power: how fast the boiler warms the house when it
               is on 100% of the time
    u  [0..1]  fraction of the interval the boiler was heating
    g  [°C/h]  free heat during the day: sun, people, cooking, appliances
    d  [0, 1]  1 during the day (DAY_START_HOUR..DAY_END_HOUR), 0 at night

Free heat is assumed to be zero at night. That keeps k and g apart: the
nights tell how fast the house loses heat, the days how much free heat
comes in. Without that split the model would read the free heat of the day
as good insulation.

All parameters are learned online with recursive least squares (RLS) and an
exponential forgetting factor, so the model slowly follows the seasons.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta
import math

# Sensible starting values for a Dutch house with radiators.
DEFAULT_K = 0.05  # 1/h  -> loses ~5% of the in/out difference per hour
DEFAULT_H = 1.5  # °C/h -> warms ~1.5 °C per hour at full burn
DEFAULT_G = 0.0  # °C/h -> no free heat until learned
DEFAULT_DEAD_TIME = 0.25  # h  -> 15 min before the room starts to react

# Hours (local time) in which free heat is expected.
DAY_START_HOUR = 8
DAY_END_HOUR = 22

FORGETTING = 0.998  # per sample; ~500 samples memory (~10 days at 30 min)
INITIAL_COVARIANCE = 1.0
N_PARAMS = 3  # k, h, g

# Plausibility limits for a single learning sample.
MAX_RATE = 6.0  # °C/h, anything faster is a door/sun/oven disturbance
MIN_DELTA_IN_OUT = 2.0  # °C, too little driving force to learn k

# Physical limits for the parameters.
K_LIMITS = (0.002, 1.0)
H_LIMITS = (0.1, 10.0)
G_LIMITS = (-1.0, 3.0)

# Samples of each kind needed before the model is considered trained.
COOLING_SAMPLES_TARGET = 48
HEATING_SAMPLES_TARGET = 24


def _identity(n: int, value: float) -> list[float]:
    return [value if i == j else 0.0 for i in range(n) for j in range(n)]


def is_daytime(moment: datetime) -> bool:
    """True when free heat is expected at this local time."""
    return DAY_START_HOUR <= moment.hour < DAY_END_HOUR


@dataclass
class ThermalModel:
    """Learned parameters plus RLS state."""

    k: float = DEFAULT_K
    h: float = DEFAULT_H
    g: float = DEFAULT_G
    dead_time: float = DEFAULT_DEAD_TIME
    # covariance matrix of (k, h, g), row-major
    p: list[float] = field(
        default_factory=lambda: _identity(N_PARAMS, INITIAL_COVARIANCE)
    )
    samples: int = 0
    cooling_samples: int = 0
    heating_samples: int = 0
    # running mean squared prediction error, for a confidence estimate
    mse: float = 1.0

    # ------------------------------------------------------------------ learn
    def learn(
        self,
        t_in_start: float,
        t_in_end: float,
        t_out: float,
        heating_fraction: float,
        hours: float,
        daytime: bool = False,
    ) -> bool:
        """Feed one interval. Returns True if the sample was used."""
        if hours <= 0:
            return False
        rate = (t_in_end - t_in_start) / hours
        if abs(rate) > MAX_RATE:
            return False
        t_mid = (t_in_start + t_in_end) / 2
        delta = t_mid - t_out
        u = min(max(heating_fraction, 0.0), 1.0)
        if u == 0 and delta < MIN_DELTA_IN_OUT:
            return False

        # regression: rate = k * x0 + h * x1 + g * x2
        x = [-delta, u, 1.0 if daytime else 0.0]
        theta = [self.k, self.h, self.g]
        n = N_PARAMS
        p = self.p
        predicted = sum(t * xi for t, xi in zip(theta, x))
        error = rate - predicted

        # RLS update
        px = [sum(p[i * n + j] * x[j] for j in range(n)) for i in range(n)]
        denom = FORGETTING + sum(x[i] * px[i] for i in range(n))
        gain = [v / denom for v in px]
        theta = [t + gi * error for t, gi in zip(theta, gain)]
        xp = [sum(x[i] * p[i * n + j] for i in range(n)) for j in range(n)]
        self.p = [
            (p[i * n + j] - gain[i] * xp[j]) / FORGETTING
            for i in range(n)
            for j in range(n)
        ]

        # keep parameters physical
        self.k = min(max(theta[0], K_LIMITS[0]), K_LIMITS[1])
        self.h = min(max(theta[1], H_LIMITS[0]), H_LIMITS[1])
        self.g = min(max(theta[2], G_LIMITS[0]), G_LIMITS[1])

        self.samples += 1
        if u > 0:
            self.heating_samples += 1
        else:
            self.cooling_samples += 1
        self.mse = 0.95 * self.mse + 0.05 * error * error
        return True

    # ------------------------------------------------------------ free heat
    def gain_at(self, moment: datetime) -> float:
        """Free heat (°C/h) at a moment."""
        return self.g if is_daytime(moment) else 0.0

    def gain_between(self, start: datetime, end: datetime) -> float:
        """Free heat that can be counted on over a whole interval.

        The lowest value in the interval, so that a plan never relies on free
        heat that only arrives later, or is gone by then.
        """
        if end < start:
            start, end = end, start
        lowest = self.gain_at(start)
        moment = start
        while moment < end:
            moment = min(moment + timedelta(minutes=15), end)
            lowest = min(lowest, self.gain_at(moment))
        return lowest

    # ---------------------------------------------------------------- predict
    def drift_temperature(self, t_out: float, gain: float = 0.0) -> float:
        """Temperature the house settles at without heating."""
        return t_out + gain / self.k

    def predict_cooling(
        self, t_in: float, t_out: float, hours: float, gain: float = 0.0
    ) -> float:
        """Indoor temperature after `hours` without heating."""
        t_drift = self.drift_temperature(t_out, gain)
        return t_drift + (t_in - t_drift) * math.exp(-self.k * hours)

    def equilibrium(self, t_out: float, gain: float = 0.0) -> float:
        """Highest indoor temperature reachable at full burn."""
        return t_out + (self.h + gain) / self.k

    def heat_up_hours(
        self, t_in: float, t_target: float, t_out: float, gain: float = 0.0
    ) -> float:
        """Hours of full burn to get from t_in to t_target (incl. dead time).

        Returns math.inf when the target cannot be reached.
        """
        if t_in >= t_target:
            return 0.0
        t_eq = self.equilibrium(t_out, gain)
        if t_target >= t_eq:
            return math.inf
        return self.dead_time + math.log((t_eq - t_in) / (t_eq - t_target)) / self.k

    def coast_hours(
        self, t_in: float, t_min: float, t_out: float, gain: float = 0.0
    ) -> float:
        """Hours the house stays above t_min without heating."""
        if t_in <= t_min:
            return 0.0
        t_drift = self.drift_temperature(t_out, gain)
        if t_min <= t_drift:
            return math.inf
        return math.log((t_in - t_drift) / (t_min - t_drift)) / self.k

    # ------------------------------------------------------------- confidence
    @property
    def confidence(self) -> float:
        """0..1, grows with the amount of data of both kinds and low error."""
        cool = min(self.cooling_samples / COOLING_SAMPLES_TARGET, 1.0)
        heat = min(self.heating_samples / HEATING_SAMPLES_TARGET, 1.0)
        fit = 1.0 / (1.0 + self.mse)
        return round(min(cool, heat) * fit, 3)

    # ---------------------------------------------------------- persistence
    def as_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict | None) -> ThermalModel:
        if not data:
            return cls()
        known = {f for f in cls.__dataclass_fields__}
        values = {key: val for key, val in data.items() if key in known}
        p = values.get("p")
        if not isinstance(p, list) or len(p) != N_PARAMS * N_PARAMS:
            # Model from before the free heat term (or damaged): keep what
            # was learned as the starting point, but let the estimator move
            # freely again, so k can correct for the free heat it absorbed.
            values["p"] = _identity(N_PARAMS, INITIAL_COVARIANCE)
            values.setdefault("g", DEFAULT_G)
        return cls(**values)

