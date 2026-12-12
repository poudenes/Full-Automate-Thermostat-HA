"""Tests for the heating-aligned learning windows (no Home Assistant needed).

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

PKG_DIR = Path(__file__).resolve().parents[1] / "custom_components" / "auto_thermostat"
if "auto_thermostat" not in sys.modules:
    pkg = types.ModuleType("auto_thermostat")
    pkg.__path__ = [str(PKG_DIR)]
    sys.modules["auto_thermostat"] = pkg
model_mod = importlib.import_module("auto_thermostat.model")
learning_mod = importlib.import_module("auto_thermostat.learning")
ThermalModel = model_mod.ThermalModel
WindowCollector = learning_mod.WindowCollector


def simulate(
    days: int,
    seed: int = 1,
    method: str = "events",
    k: float = 0.012,
    g: float = 0.1,
    radiator: tuple[float, float, float] = (6.0, 3.0, 1.0),
    night_setpoint: float = 17.0,
):
    """A house with slow radiators and a thermostat in 0.5 °C steps.

    The radiator warms up at rate a, loses heat to the room at b (per hour,
    per degree of difference); the room picks it up at c. The effective
    model values are k/(1+c/b), g/(1+c/b) and a*(c/b)/(1+c/b).

    method "clock" learns from fixed 30-minute windows, like before 0.6.0.
    """
    a, b, c = radiator
    rng = random.Random(seed)
    model = ThermalModel()
    collector = WindowCollector(60)
    t_room = t_rad = 17.0
    heating = False
    on_since = 0
    window: list | None = None
    start = datetime(2026, 12, 1)
    for minute in range(days * 1440):
        now = start + timedelta(minutes=minute)
        hour = now.hour + now.minute / 60
        t_out = 7 + 3 * math.sin((hour - 9) / 24 * 2 * math.pi)
        setpoint = 17.0 if 7 <= hour < 22 else night_setpoint
        reading = round((t_room + rng.uniform(-0.03, 0.03)) * 2) / 2
        # thermostat: burn of at least 12 minutes, at most 25 once warm
        if not heating and reading < setpoint:
            heating, on_since = True, minute
        elif heating and minute - on_since >= 12 and reading >= setpoint + 0.5:
            heating = False
        elif heating and minute - on_since >= 25 and reading >= setpoint:
            heating = False
        u = 1.0 if heating else 0.0
        free = g if model_mod.is_daytime(now) else 0.0
        for _ in range(6):  # 10-second steps
            d_rad = a * u - b * (t_rad - t_room)
            d_room = c * (t_rad - t_room) - k * (t_room - t_out) + free
            t_rad += d_rad / 360
            t_room += d_room / 360
        if method == "events":
            for s in collector.tick(now, reading, t_out, heating):
                model.learn(s.t_in_start, s.t_in_end, s.t_out,
                            s.heating_fraction, s.hours, daytime=s.day_fraction)
        else:
            if window is None:
                window = [now, reading, [], []]
            window[2].append(t_out)
            window[3].append(u)
            if now - window[0] >= timedelta(minutes=30):
                middle = window[0] + (now - window[0]) / 2
                model.learn(window[1], reading, sum(window[2]) / len(window[2]),
                            sum(window[3]) / len(window[3]), 0.5,
                            daytime=model_mod.is_daytime(middle))
                window = None
    ratio = c / b
    truth = (k / (1 + ratio), a * ratio / (1 + ratio), g / (1 + ratio))
    return model, truth


class CollectorTest(unittest.TestCase):
    def _feed(self, collector, start, minutes, reading_at, heating_at):
        out = []
        for m in range(minutes):
            now = start + timedelta(minutes=m)
            out += collector.tick(now, reading_at(m), 7.0, heating_at(m))
        return out

    def test_edges_are_midpoints_of_steps(self):
        c = WindowCollector(60)
        start = datetime(2026, 12, 1, 1, 0)
        # cooling: 17.5 -> 17.0 at minute 70, -> 16.5 at minute 200
        reading = lambda m: 17.5 if m < 70 else (17.0 if m < 200 else 16.5)
        samples = self._feed(c, start, 260, reading, lambda m: False)
        self.assertEqual(len(samples), 1)
        s = samples[0]
        self.assertEqual(s.kind, "cool")
        self.assertEqual((s.t_in_start, s.t_in_end), (17.25, 16.75))
        self.assertAlmostEqual(s.hours, 130 / 60)
        self.assertEqual(s.heating_fraction, 0.0)

    def test_heating_window_waits_for_the_afterglow(self):
        c = WindowCollector(60)
        start = datetime(2026, 12, 1, 1, 0)
        # step down at 70 (starts a window), burn 75-95, room rises late:
        # steps at 100 (to 17.5) and at 190 (to 18.0)
        def reading(m):
            if m < 70:
                return 17.5
            if m < 100:
                return 17.0
            return 17.5 if m < 190 else 18.0
        samples = self._feed(c, start, 200, reading, lambda m: 75 <= m < 95)
        # step at 100 is too soon after the burn; step at 190 closes it
        self.assertEqual(len(samples), 1)
        s = samples[0]
        self.assertEqual(s.kind, "heat")
        self.assertEqual((s.t_in_start, s.t_in_end), (17.25, 17.75))
        self.assertAlmostEqual(s.hours, 2.0)
        self.assertAlmostEqual(s.heating_fraction, 20 / 120)

    def test_no_cooling_window_in_the_afterglow(self):
        c = WindowCollector(60)
        start = datetime(2026, 12, 1, 1, 0)
        # burn before the first step; cooling steps soon after are not clean
        reading = lambda m: 18.0 if m < 30 else (17.5 if m < 100 else 17.0)
        samples = self._feed(c, start, 110, reading, lambda m: m < 10)
        self.assertEqual(samples, [])

    def test_gap_starts_over(self):
        c = WindowCollector(60)
        start = datetime(2026, 12, 1, 1, 0)
        c.tick(start, 17.5, 7.0, False)
        c.tick(start + timedelta(minutes=1), 17.0, 7.0, False)
        # 30 minutes without readings
        later = start + timedelta(minutes=31)
        self.assertEqual(c.tick(later, 16.5, 7.0, False), [])
        self.assertEqual(c.tick(later + timedelta(minutes=200), 16.0, 7.0, False), [])


class LearningTest(unittest.TestCase):
    def test_clock_windows_underestimate_heating_power(self):
        model, (k, h, g) = simulate(days=14, method="clock")
        self.assertLess(model.h, 0.5 * h)

    def test_heating_aligned_windows_learn_the_real_values(self):
        for seed in (1, 2):
            model, (k, h, g) = simulate(days=14, seed=seed)
            self.assertLess(abs(model.h - h) / h, 0.15)
            self.assertLess(abs(model.k - k) / k, 0.15)
            self.assertLess(abs(model.g - g), 0.03)
            self.assertGreater(model.confidence, 0.6)

    def test_with_night_setback(self):
        model, (k, h, g) = simulate(days=14, night_setpoint=15.0)
        self.assertLess(abs(model.h - h) / h, 0.15)
        self.assertLess(abs(model.k - k) / k, 0.15)


if __name__ == "__main__":
    unittest.main()
