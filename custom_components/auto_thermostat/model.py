"""Self-learning thermal model of a house.

Pure Python, no Home Assistant imports, so it can be unit tested on its own.

The house is modelled as a single thermal mass (first-order RC model):

    dT_in/dt = -k * (T_in - T_out) + h * u

    k  [1/h]   heat loss coefficient: how fast the house cools down towards
               the outdoor temperature
    h  [°C/h]  heating power: how fast the boiler warms the house when it
               is on 100% of the time
    u  [0..1]  fraction of the interval the boiler was heating

Both parameters are learned online with recursive least squares (RLS) and an
exponential forgetting factor, so the model slowly follows the seasons.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import math

# Sensible starting values for a Dutch house with radiators.
DEFAULT_K = 0.05  # 1/h  -> loses ~5% of the in/out difference per hour
DEFAULT_H = 1.5  # °C/h -> warms ~1.5 °C per hour at full burn
DEFAULT_DEAD_TIME = 0.25  # h  -> 15 min before the room starts to react

FORGETTING = 0.998  # per sample; ~500 samples memory (~10 days at 30 min)
INITIAL_COVARIANCE = 1.0

# Plausibility limits for a single learning sample.
MAX_RATE = 6.0  # °C/h, anything faster is a door/sun/oven disturbance
MIN_DELTA_IN_OUT = 2.0  # °C, too little driving force to learn k

# Samples of each kind needed before the model is considered trained.
COOLING_SAMPLES_TARGET = 48
HEATING_SAMPLES_TARGET = 24


@dataclass
class ThermalModel:
    """Learned parameters plus RLS state."""

    k: float = DEFAULT_K
    h: float = DEFAULT_H
    dead_time: float = DEFAULT_DEAD_TIME
    # 2x2 covariance matrix, row-major [p00, p01, p10, p11]
    p: list[float] = field(
        default_factory=lambda: [INITIAL_COVARIANCE, 0.0, 0.0, INITIAL_COVARIANCE]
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

        # regression: rate = k * x1 + h * x2
        x1, x2 = -delta, u
        p00, p01, p10, p11 = self.p
        predicted = self.k * x1 + self.h * x2
        error = rate - predicted

        # RLS update
        px0 = p00 * x1 + p01 * x2
        px1 = p10 * x1 + p11 * x2
        denom = FORGETTING + x1 * px0 + x2 * px1
        g0, g1 = px0 / denom, px1 / denom
        self.k += g0 * error
        self.h += g1 * error
        xp0 = x1 * p00 + x2 * p10
        xp1 = x1 * p01 + x2 * p11
        self.p = [
            (p00 - g0 * xp0) / FORGETTING,
            (p01 - g0 * xp1) / FORGETTING,
            (p10 - g1 * xp0) / FORGETTING,
            (p11 - g1 * xp1) / FORGETTING,
        ]

        # keep parameters physical
        self.k = min(max(self.k, 0.005), 1.0)
        self.h = min(max(self.h, 0.1), 10.0)

        self.samples += 1
        if u > 0:
            self.heating_samples += 1
        else:
            self.cooling_samples += 1
        self.mse = 0.95 * self.mse + 0.05 * error * error
        return True

    # ---------------------------------------------------------------- predict
    def predict_cooling(self, t_in: float, t_out: float, hours: float) -> float:
        """Indoor temperature after `hours` without heating."""
        return t_out + (t_in - t_out) * math.exp(-self.k * hours)

    def equilibrium(self, t_out: float) -> float:
        """Highest indoor temperature reachable at full burn."""
        return t_out + self.h / self.k

    def heat_up_hours(self, t_in: float, t_target: float, t_out: float) -> float:
        """Hours of full burn to get from t_in to t_target (incl. dead time).

        Returns math.inf when the target cannot be reached.
        """
        if t_in >= t_target:
            return 0.0
        t_eq = self.equilibrium(t_out)
        if t_target >= t_eq:
            return math.inf
        return self.dead_time + math.log((t_eq - t_in) / (t_eq - t_target)) / self.k

    def coast_hours(self, t_in: float, t_min: float, t_out: float) -> float:
        """Hours the house stays above t_min without heating."""
        if t_in <= t_min:
            return 0.0
        if t_min <= t_out:
            return math.inf
        return math.log((t_in - t_out) / (t_min - t_out)) / self.k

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
        return cls(**{key: val for key, val in data.items() if key in known})
