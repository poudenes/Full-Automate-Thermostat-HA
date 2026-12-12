"""Self-learning thermal model of a house.

Pure Python, no Home Assistant imports, so it can be unit tested on its own.

The house is modelled as a single thermal mass (first-order RC model):

    dT_in/dt = -k * (T_in - T_out) + h * u + g * d + s * S

    k  [1/h]   heat loss coefficient: how fast the house cools down towards
               the outdoor temperature
    h  [°C/h]  heating power: how fast the boiler warms the house when it
               is on 100% of the time
    u  [0..1]  fraction of the interval the boiler was heating
    g  [°C/h]  free heat during the day: sun, people, cooking, appliances
    d  [0, 1]  1 during the day (DAY_START_HOUR..DAY_END_HOUR), 0 at night
    s  [°C/h]  sun heat: how fast a full sun straight onto the windows warms
               the house (only learned when light sensors are configured)
    S  [0..1]  sun on the windows, see solar.py

Free heat is assumed to be zero at night. That keeps k and g apart: the
nights tell how fast the house loses heat, the days how much free heat
comes in. Without that split the model would read the free heat of the day
as good insulation. With light sensors the sun gets its own term, so a
sunny afternoon is explained by the sun instead of disturbing k and g.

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
DEFAULT_S = 0.0  # °C/h -> no sun heat until learned
DEFAULT_DEAD_TIME = 0.25  # h  -> 15 min before the room starts to react

# Hours (local time) in which free heat is expected.
DAY_START_HOUR = 8
DAY_END_HOUR = 22

FORGETTING_PER_HOUR = 0.996  # ~250 hours (~10 days) of memory
INITIAL_COVARIANCE = 1.0
N_PARAMS = 4  # k, h, g, s

# Plausibility limits for a single learning sample.
MAX_RATE = 6.0  # °C/h, anything faster is a door/oven disturbance
MIN_DELTA_IN_OUT = 2.0  # °C, too little driving force to learn k

# Physical limits for the parameters.
K_LIMITS = (0.002, 1.0)
H_LIMITS = (0.1, 10.0)
G_LIMITS = (-1.0, 3.0)
S_LIMITS = (0.0, 20.0)

# Samples of each kind needed before the model is considered trained.
# (a sample is one learning window, usually one to several hours; with a
# thermostat that keeps a constant setpoint clean cooling windows are rare,
# the heating windows then span whole cycles and carry the heat loss too)
SAMPLES_TARGET = 36
COOLING_SAMPLES_TARGET = 8
HEATING_SAMPLES_TARGET = 12

# Smoothing of the squared prediction error behind the confidence, per hour
# of learning data: ~1/(1-MSE_KEEP_PER_HOUR) = ~1.5 days of memory, so one bad
# window does not swing the confidence much.
MSE_KEEP_PER_HOUR = 0.97

# Prediction errors (°C/h) beyond this are clipped before they update the
# model: ERROR_LIMIT_SIGMAS times the typical error, at least ERROR_LIMIT_MIN.
ERROR_LIMIT_SIGMAS = 3.0
ERROR_LIMIT_MIN = 0.2

# A window counts as sunny from this mean sun input; the first few of them
# update the model without clipping, so the sun term can be learned.
SUN_SAMPLE_MIN = 0.1
SUN_SAMPLES_UNCLIPPED = 6

# Bumped when the meaning of learned values changes; older models get their
# covariance reset, so they re-learn quickly from the new kind of samples.
# 2: free heat term (0.5.0)  3: windows aligned to the heating, sun (0.6.0)
MODEL_VERSION = 3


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
    s: float = DEFAULT_S
    dead_time: float = DEFAULT_DEAD_TIME
    # covariance matrix of (k, h, g, s), row-major
    p: list[float] = field(
        default_factory=lambda: _identity(N_PARAMS, INITIAL_COVARIANCE)
    )
    samples: int = 0
    cooling_samples: int = 0
    heating_samples: int = 0
    # running mean squared prediction error, for a confidence estimate
    mse: float = 1.0
    sun_samples: int = 0
    version: int = MODEL_VERSION

    # Optional: callable(moment) -> expected sun on the windows (0..1).
    # Not stored; set by the coordinator when light sensors are configured.
    sun_forecast = None

    # ------------------------------------------------------------------ learn
    def learn(
        self,
        t_in_start: float,
        t_in_end: float,
        t_out: float,
        heating_fraction: float,
        hours: float,
        daytime: bool | float = False,
        sun: float = 0.0,
    ) -> bool:
        """Feed one interval. Returns True if the sample was used.

        daytime: whether the interval was during the day, or the fraction of
        it that was.
        """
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
        x = [-delta, u, min(max(float(daytime), 0.0), 1.0), min(max(sun, 0.0), 1.0)]
        # forget per hour of data, so long and short windows age alike
        forgetting = FORGETTING_PER_HOUR ** min(max(hours, 0.25), 24.0)
        theta = [self.k, self.h, self.g, self.s]
        n = N_PARAMS
        p = self.p
        predicted = sum(t * xi for t, xi in zip(theta, x))
        error = rate - predicted
        # a window far off the model (strong sun, an open door, someone
        # lighting the fireplace) may move the estimate only a little
        limit = max(ERROR_LIMIT_MIN, ERROR_LIMIT_SIGMAS * math.sqrt(self.mse))
        step = min(max(error, -limit), limit)
        sunny = x[3] >= SUN_SAMPLE_MIN
        if sunny and self.sun_samples < SUN_SAMPLES_UNCLIPPED:
            # the first sunny windows are exactly what the sun term is for:
            # let them teach it instead of treating them as outliers
            step = error

        # RLS update
        px = [sum(p[i * n + j] * x[j] for j in range(n)) for i in range(n)]
        denom = forgetting + sum(x[i] * px[i] for i in range(n))
        gain = [v / denom for v in px]
        theta = [t + gi * step for t, gi in zip(theta, gain)]
        xp = [sum(x[i] * p[i * n + j] for i in range(n)) for j in range(n)]
        self.p = [
            (p[i * n + j] - gain[i] * xp[j]) / forgetting
            for i in range(n)
            for j in range(n)
        ]

        # keep parameters physical
        self.k = min(max(theta[0], K_LIMITS[0]), K_LIMITS[1])
        self.h = min(max(theta[1], H_LIMITS[0]), H_LIMITS[1])
        self.g = min(max(theta[2], G_LIMITS[0]), G_LIMITS[1])
        self.s = min(max(theta[3], S_LIMITS[0]), S_LIMITS[1])

        self.samples += 1
        if sunny:
            self.sun_samples += 1
        if u > 0:
            self.heating_samples += 1
        else:
            self.cooling_samples += 1
        keep = MSE_KEEP_PER_HOUR ** min(max(hours, 0.25), 24.0)
        self.mse = keep * self.mse + (1 - keep) * error * error
        return True

    # ------------------------------------------------------------ free heat
    def gain_at(self, moment: datetime) -> float:
        """Free heat (°C/h) at a moment: people and appliances, plus the sun
        when a sun forecast is attached (see solar.SunTracker.forecast)."""
        gain = self.g if is_daytime(moment) else 0.0
        if self.sun_forecast is not None and self.s > 0:
            gain += self.s * self.sun_forecast(moment)
        return gain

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
        data = min(
            self.samples / SAMPLES_TARGET,
            self.cooling_samples / COOLING_SAMPLES_TARGET,
            self.heating_samples / HEATING_SAMPLES_TARGET,
            1.0,
        )
        fit = 1.0 / (1.0 + self.mse)
        return round(data * fit, 3)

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
        valid = isinstance(p, list) and len(p) == N_PARAMS * N_PARAMS
        if not valid or values.get("version", 1) < MODEL_VERSION:
            # Model from an older version (or damaged): keep what was learned
            # as the starting point, but let the estimator move freely again,
            # so the parameters can follow the new, better samples.
            values["p"] = _identity(N_PARAMS, INITIAL_COVARIANCE)
            values.setdefault("g", DEFAULT_G)
            values.setdefault("s", DEFAULT_S)
            if values.get("version", 1) < 3:
                # Before 0.6.0 the windows followed the clock, which cut the
                # heat of a burn in two: the heating power came out far too
                # low and the sample counts mean something else now. Keep the
                # heat loss and free heat, learn the heating power again.
                values["h"] = DEFAULT_H
                values["samples"] = 0
                values["cooling_samples"] = 0
                values["heating_samples"] = 0
                values["mse"] = 1.0
            values["version"] = MODEL_VERSION
        return cls(**values)

