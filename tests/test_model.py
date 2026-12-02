"""Tests for the thermal model and planner (no Home Assistant needed).

Run: python3 -m unittest discover tests
"""

from __future__ import annotations

from datetime import datetime, timedelta
import importlib
import math
from pathlib import Path
import random
import sys
import types
import unittest

# Load model/planner without running the package __init__ (which needs HA).
PKG_DIR = Path(__file__).resolve().parents[1] / "custom_components" / "auto_thermostat"
pkg = types.ModuleType("auto_thermostat")
pkg.__path__ = [str(PKG_DIR)]
sys.modules["auto_thermostat"] = pkg
model_mod = importlib.import_module("auto_thermostat.model")
planner_mod = importlib.import_module("auto_thermostat.planner")
ThermalModel = model_mod.ThermalModel
decide = planner_mod.decide


def simulate_house(k: float, h: float, days: int, seed: int = 1) -> ThermalModel:
    """Generate 30-minute windows of a synthetic house and train a model."""
    rng = random.Random(seed)
    model = ThermalModel()
    t_in = 18.0
    for step in range(days * 48):
        hour = (step / 2) % 24
        t_out = 6 + 4 * math.sin((hour - 9) / 24 * 2 * math.pi)
        # simple thermostat: heat 6-9 and 17-23 to 20 °C
        want = 20.0 if (6 <= hour < 9 or 17 <= hour < 23) else 15.0
        u = 1.0 if t_in < want else 0.0
        start = t_in
        # integrate in 1-minute steps
        for _ in range(30):
            t_in += (-k * (t_in - t_out) + h * u) / 60
        measured_start = round(start * 2) / 2 + rng.uniform(-0.05, 0.05)
        measured_end = round(t_in * 2) / 2 + rng.uniform(-0.05, 0.05)
        model.learn(measured_start, measured_end, t_out, u, 0.5)
    return model


class ModelTest(unittest.TestCase):
    def test_learns_parameters_from_noisy_half_degree_data(self):
        model = simulate_house(k=0.08, h=2.0, days=14)
        self.assertAlmostEqual(model.k, 0.08, delta=0.02)
        self.assertAlmostEqual(model.h, 2.0, delta=0.4)
        self.assertGreater(model.confidence, 0.5)

    def test_cooling_prediction_matches_exponential(self):
        model = ThermalModel(k=0.1)
        self.assertAlmostEqual(
            model.predict_cooling(20, 0, 10), 20 * math.exp(-1), places=6
        )

    def test_heat_up_and_unreachable(self):
        model = ThermalModel(k=0.1, h=1.0, dead_time=0)
        # equilibrium = 5 + 10 = 15
        self.assertTrue(math.isinf(model.heat_up_hours(10, 16, 5)))
        hours = model.heat_up_hours(10, 12, 5)
        self.assertAlmostEqual(hours, math.log(5 / 3) / 0.1, places=6)

    def test_rejects_disturbances(self):
        model = ThermalModel()
        self.assertFalse(model.learn(18, 22, 5, 0, 0.5))  # +8 °C/h without heating
        self.assertEqual(model.samples, 0)

    def test_roundtrip(self):
        model = simulate_house(0.06, 1.8, days=3)
        clone = ThermalModel.from_dict(model.as_dict())
        self.assertEqual(clone, model)


class PlannerTest(unittest.TestCase):
    def setUp(self):
        self.model = ThermalModel(k=0.05, h=1.5, dead_time=0.25)
        self.now = datetime(2026, 12, 2, 4, 0)

    def test_waits_when_start_is_far_away(self):
        d = decide(
            now=self.now, model=self.model, t_in=17, t_out=5,
            comfort_temp=20, eco_temp=15, in_comfort=False,
            next_change=self.now + timedelta(hours=6),
        )
        self.assertEqual(d.reason, "eco")
        self.assertEqual(d.setpoint, 15)
        self.assertLess(d.preheat_start, self.now + timedelta(hours=6))

    def test_preheats_when_start_is_close(self):
        d = decide(
            now=self.now, model=self.model, t_in=16, t_out=5,
            comfort_temp=20, eco_temp=15, in_comfort=False,
            next_change=self.now + timedelta(minutes=45),
        )
        self.assertEqual(d.reason, "preheat")
        self.assertEqual(d.setpoint, 20)

    def test_colder_outside_means_earlier_start(self):
        kwargs = dict(
            now=self.now, model=ThermalModel(k=0.05, h=3.0), t_in=17, comfort_temp=20, eco_temp=15,
            in_comfort=False, next_change=self.now + timedelta(hours=8),
        )
        mild = decide(t_out=10, **kwargs).preheat_minutes
        cold = decide(t_out=-5, **kwargs).preheat_minutes
        self.assertGreater(cold, mild)

    def test_optimal_stop_near_end_of_comfort(self):
        end = self.now + timedelta(minutes=20)
        d = decide(
            now=self.now, model=self.model, t_in=20.2, t_out=5,
            comfort_temp=20, eco_temp=15, in_comfort=True, next_change=end,
        )
        self.assertEqual(d.reason, "optimal_stop")
        self.assertEqual(d.setpoint, 15)

    def test_no_early_stop_when_still_cold(self):
        end = self.now + timedelta(minutes=20)
        d = decide(
            now=self.now, model=self.model, t_in=18.5, t_out=5,
            comfort_temp=20, eco_temp=15, in_comfort=True, next_change=end,
        )
        self.assertEqual(d.reason, "comfort")

    def test_max_preheat_cap(self):
        d = decide(
            now=self.now, model=self.model, t_in=10, t_out=-10,
            comfort_temp=21, eco_temp=10, in_comfort=False,
            next_change=self.now + timedelta(hours=10), max_preheat_hours=3,
        )
        self.assertLessEqual(d.preheat_minutes, 180)


if __name__ == "__main__":
    unittest.main()
