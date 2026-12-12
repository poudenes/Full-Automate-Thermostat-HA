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


def simulate_house(
    k: float,
    h: float,
    days: int,
    seed: int = 1,
    g: float = 0.0,
    use_daytime: bool = True,
    comfort: float = 20.0,
    eco: float = 15.0,
) -> ThermalModel:
    """Generate 30-minute windows of a synthetic house and train a model.

    g is free heat (°C/h) during the day (08-22). With use_daytime=False the
    model is not told which samples are daytime, like the old model.
    """
    rng = random.Random(seed)
    model = ThermalModel()
    t_in = 18.0
    start_day = datetime(2026, 12, 1)
    for step in range(days * 48):
        moment = start_day + timedelta(minutes=30 * step)
        hour = (step / 2) % 24
        t_out = 6 + 4 * math.sin((hour - 9) / 24 * 2 * math.pi)
        # simple thermostat: heat 6-9 and 17-23 to comfort
        want = comfort if (6 <= hour < 9 or 17 <= hour < 23) else eco
        u = 1.0 if t_in < want else 0.0
        start = t_in
        day = model_mod.is_daytime(moment + timedelta(minutes=15))
        # integrate in 1-minute steps
        for _ in range(30):
            t_in += (-k * (t_in - t_out) + h * u + (g if day else 0.0)) / 60
        measured_start = round(start * 2) / 2 + rng.uniform(-0.05, 0.05)
        measured_end = round(t_in * 2) / 2 + rng.uniform(-0.05, 0.05)
        model.learn(
            measured_start, measured_end, t_out, u, 0.5,
            daytime=day if use_daytime else False,
        )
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

    def test_learns_free_heat_and_true_heat_loss(self):
        # a well insulated house with free heat during the day
        model = simulate_house(k=0.03, h=1.6, g=0.25, days=21, seed=3)
        self.assertAlmostEqual(model.k, 0.03, delta=0.012)
        self.assertAlmostEqual(model.g, 0.25, delta=0.12)
        self.assertAlmostEqual(model.h, 1.6, delta=0.4)

    def test_without_free_heat_term_heat_loss_is_underestimated(self):
        # what the old two-parameter model did: free heat looks like insulation
        with_term = simulate_house(k=0.03, h=1.6, g=0.25, days=21, seed=3)
        without = simulate_house(k=0.03, h=1.6, g=0.25, days=21, seed=3, use_daytime=False)
        self.assertLess(without.k, with_term.k)
        self.assertLess(abs(with_term.k - 0.03), abs(without.k - 0.03))

    def test_migrates_two_parameter_model(self):
        old = {
            "k": 0.0073, "h": 1.021, "dead_time": 0.25,
            "p": [0.001, 0.0, 0.0, 0.01], "samples": 194,
            "cooling_samples": 164, "heating_samples": 30, "mse": 0.48,
        }
        model = ThermalModel.from_dict(old)
        self.assertEqual(model.k, 0.0073)
        # heating power from clock-aligned windows is not trusted: re-learned
        self.assertEqual(model.h, model_mod.DEFAULT_H)
        self.assertEqual(model.g, 0.0)
        self.assertEqual(len(model.p), 16)
        self.assertEqual(model.cooling_samples, 0)
        self.assertEqual(model.confidence, 0.0)
        self.assertEqual(model.version, model_mod.MODEL_VERSION)
        # still learns after migration
        self.assertTrue(model.learn(18, 17.9, 7, 0, 0.5, daytime=False))

    def test_migrates_free_heat_model_without_version(self):
        old = {
            "k": 0.0096, "h": 0.377, "g": 0.069, "dead_time": 0.25,
            "p": [1, 0, 0, 0, 1, 0, 0, 0, 1], "samples": 371,
            "cooling_samples": 317, "heating_samples": 54, "mse": 0.73,
        }
        model = ThermalModel.from_dict(old)
        self.assertEqual((model.k, model.g), (0.0096, 0.069))
        self.assertEqual(model.h, model_mod.DEFAULT_H)
        self.assertEqual(model.samples, 0)
        # a current model is loaded as it is
        clone = ThermalModel.from_dict(model.as_dict())
        self.assertEqual(clone.as_dict(), model.as_dict())

    def test_one_odd_window_moves_the_model_only_a_little(self):
        model = ThermalModel(k=0.01, h=1.5, g=0.1, mse=0.01)
        model.p = [1e-4, 0, 0, 0, 0, 1e-2, 0, 0, 0, 0, 1e-2, 0, 0, 0, 0, 1e-2]
        # strong sun: +1.5 °C in an hour without heating
        model.learn(17.5, 19.0, 9.0, 0.0, 1.0, daytime=1.0)
        self.assertLess(abs(model.g - 0.1), 0.05)

    def test_free_heat_only_counts_when_it_covers_the_interval(self):
        model = ThermalModel(g=0.3)
        day = datetime(2026, 12, 2, 12, 0)
        self.assertEqual(model.gain_at(day), 0.3)
        self.assertEqual(model.gain_at(datetime(2026, 12, 2, 23, 0)), 0.0)
        self.assertEqual(model.gain_between(day, day + timedelta(hours=3)), 0.3)
        # runs into the night
        self.assertEqual(model.gain_between(day, day + timedelta(hours=11)), 0.0)
        # negative free heat (ventilation) is always taken into account
        cold = ThermalModel(g=-0.2)
        self.assertEqual(cold.gain_between(day, day + timedelta(hours=11)), -0.2)

    def test_free_heat_slows_cooling(self):
        model = ThermalModel(k=0.05)
        self.assertGreater(
            model.predict_cooling(20, 5, 4, gain=0.3), model.predict_cooling(20, 5, 4)
        )
        self.assertGreater(
            model.coast_hours(20, 19.5, 5, gain=0.3), model.coast_hours(20, 19.5, 5)
        )
        # free heat alone keeps the house above the minimum
        self.assertTrue(math.isinf(model.coast_hours(20, 19.5, 15, gain=0.3)))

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

    def test_free_heat_means_earlier_stop_during_the_day(self):
        model = ThermalModel(k=0.05, h=1.5, g=0.3)
        afternoon = datetime(2026, 12, 2, 15, 0)
        end = afternoon + timedelta(hours=3)
        kwargs = dict(
            model=model, t_in=20.2, t_out=5, comfort_temp=20, eco_temp=15,
            in_comfort=True,
        )
        day = decide(now=afternoon, next_change=end, **kwargs)
        no_gain = decide(
            now=afternoon, next_change=end, **{**kwargs, "model": ThermalModel(k=0.05, h=1.5)}
        )
        self.assertLess(day.stop_at, no_gain.stop_at)

    def test_no_free_heat_counted_for_a_night_preheat(self):
        night = datetime(2026, 12, 2, 2, 0)
        start = night + timedelta(hours=5)  # comfort at 07:00
        kwargs = dict(
            now=night, t_in=17, t_out=5, comfort_temp=20, eco_temp=15,
            in_comfort=False, next_change=start,
        )
        with_g = decide(model=ThermalModel(k=0.05, h=1.5, g=0.5), **kwargs)
        without = decide(model=ThermalModel(k=0.05, h=1.5), **kwargs)
        self.assertEqual(with_g.preheat_minutes, without.preheat_minutes)

    def test_max_preheat_cap(self):
        d = decide(
            now=self.now, model=self.model, t_in=10, t_out=-10,
            comfort_temp=21, eco_temp=10, in_comfort=False,
            next_change=self.now + timedelta(hours=10), max_preheat_hours=3,
        )
        self.assertLessEqual(d.preheat_minutes, 180)


if __name__ == "__main__":
    unittest.main()
