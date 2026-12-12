"""Tests for the sun geometry, the learned skyline and the sun term.

Run: python3 -m unittest discover tests
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import importlib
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
solar = importlib.import_module("auto_thermostat.solar")
model_mod = importlib.import_module("auto_thermostat.model")
learning_mod = importlib.import_module("auto_thermostat.learning")

LAT, LON = 52.0, 5.0  # the Netherlands
UTC = timezone.utc


def tracker(**kw) -> solar.SunTracker:
    return solar.SunTracker(LAT, LON, facing=180, floor=3, threshold=2500, **kw)


def buildings(el: float, az: float) -> bool:
    """True when the test neighbourhood hides the sun: a block to the
    south-west hides it below 12 degrees."""
    return az > 205 and el < 12


class GeometryTest(unittest.TestCase):
    def test_noon_sun_is_south_and_follows_the_seasons(self):
        el_w, az_w = solar.sun_position(datetime(2026, 12, 21, 11, 40, tzinfo=UTC), LAT, LON)
        el_s, az_s = solar.sun_position(datetime(2026, 6, 21, 11, 40, tzinfo=UTC), LAT, LON)
        self.assertAlmostEqual(az_w, 180, delta=3)
        self.assertAlmostEqual(az_s, 180, delta=3)
        self.assertAlmostEqual(el_w, 90 - LAT - 23.44, delta=1)
        self.assertAlmostEqual(el_s, 90 - LAT + 23.44, delta=1)

    def test_morning_sun_is_east_evening_west(self):
        _, az_m = solar.sun_position(datetime(2026, 3, 20, 8, 0, tzinfo=UTC), LAT, LON)
        _, az_e = solar.sun_position(datetime(2026, 3, 20, 16, 0, tzinfo=UTC), LAT, LON)
        self.assertTrue(90 < az_m < 160)
        self.assertTrue(200 < az_e < 270)

    def test_low_winter_sun_hits_a_south_window_harder_than_summer_sun(self):
        winter = solar.incidence(15, 180, 180)
        summer = solar.incidence(61, 180, 180)
        self.assertGreater(winter, 1.8 * summer)
        self.assertEqual(solar.incidence(20, 0, 180), 0.0)  # behind the house
        self.assertLess(solar.clear_sky(5), solar.clear_sky(30))

    def test_higher_floor_sees_a_lower_sun(self):
        self.assertGreater(solar.prior_horizon(0), solar.prior_horizon(3))
        self.assertGreater(solar.prior_horizon(3), solar.prior_horizon(6) - 0.001)


class SkylineTest(unittest.TestCase):
    def _clear_days(self, tr, days, start_day=1, cloudy=lambda now: False):
        for day in range(start_day, start_day + days):
            t0 = datetime(2026, 12, day, 7, 0, tzinfo=UTC)
            for m in range(9 * 60):
                now = t0 + timedelta(minutes=m)
                el, az = tr.position(now)
                sun_in = el > 0 and not buildings(el, az) and not cloudy(now)
                tr.update(now, [12000 if sun_in else 300])

    def test_learns_buildings_and_when_the_sun_leaves(self):
        tr = tracker()
        self._clear_days(tr, 3)
        now = datetime(2026, 12, 4, 11, 30, tzinfo=UTC)
        tr.update(now, [12000])
        end = tr.sun_end(now)
        # the real moment the sun goes behind the block on that day
        moment = now
        while not buildings(*tr.position(moment)):
            moment += timedelta(minutes=1)
        self.assertLess(abs((end - moment).total_seconds()), 30 * 60)
        column = next(c for c in tr.skyline.columns(180) if c["az"] == 215)
        self.assertEqual(column["lower"], 12)
        self.assertTrue(column["learned"])

    def test_a_passing_cloud_is_not_a_building(self):
        tr = tracker()
        # one day with a cloud at noon, after and before sunshine
        cloud = lambda now: now.hour == 11 and now.minute < 30
        self._clear_days(tr, 1, cloudy=cloud)
        noon = datetime(2026, 12, 2, 11, 15, tzinfo=UTC)
        el, az = tr.position(noon)
        self.assertEqual(tr.skyline.openness(el, az), 1.0)

    def test_lamps_are_not_sun(self):
        tr = tracker()
        night = datetime(2026, 12, 1, 21, 0, tzinfo=UTC)
        reading = tr.update(night, [30000])  # bright lamps, sun down
        self.assertFalse(reading.sunny)
        self.assertEqual(reading.sun_input, 0.0)

    def test_forecast_only_while_sunny_and_not_too_far(self):
        tr = tracker()
        now = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
        tr.update(now, [300])
        self.assertEqual(tr.forecast(now + timedelta(minutes=30), now), 0.0)
        tr.update(now, [12000])
        self.assertGreater(tr.forecast(now + timedelta(minutes=30), now), 0.2)
        self.assertEqual(tr.forecast(now + timedelta(hours=3), now), 0.0)

    def test_roundtrip(self):
        tr = tracker()
        self._clear_days(tr, 2)
        clone = tracker()
        clone.load(tr.as_dict())
        self.assertEqual(clone.skyline.columns(180), tr.skyline.columns(180))

    def test_disabled_without_light_sensors(self):
        tr = tracker(enabled=False)
        reading = tr.update(datetime(2026, 12, 1, 11, 0, tzinfo=UTC), [])
        self.assertFalse(reading.sunny)
        self.assertEqual(tr.forecast(datetime(2026, 12, 1, 11, 30, tzinfo=UTC)), 0.0)


class SunLearningTest(unittest.TestCase):
    def test_learns_sun_heat_and_keeps_heat_loss(self):
        """A house warmed by sun on half of the days: the sun term explains
        the sunny afternoons, so heat loss and free heat stay right."""
        k, h, g, s = 0.012, 1.5, 0.08, 2.0
        rng = random.Random(3)
        tr = tracker()
        model = model_mod.ThermalModel()
        collector = learning_mod.WindowCollector(60)
        t_room = 17.0
        heating = False
        on_since = 0
        start = datetime(2026, 12, 1, tzinfo=UTC)
        sunny_days = {d for d in range(21) if rng.random() < 0.5}
        for minute in range(21 * 1440):
            now = start + timedelta(minutes=minute)
            el, az = tr.position(now)
            visible = el > 0 and not buildings(el, az) and (minute // 1440) in sunny_days
            sun_true = solar.clear_sky(el) * solar.incidence(el, az, 180) if visible else 0.0
            reading = round((t_room + rng.uniform(-0.03, 0.03)) * 2) / 2
            if not heating and reading < 17.0:
                heating, on_since = True, minute
            elif heating and minute - on_since >= 15 and reading >= 17.5:
                heating = False
            t_out = 6.0
            free = g if model_mod.is_daytime(now) else 0.0
            for _ in range(6):
                t_room += (
                    -k * (t_room - t_out) + h * (1 if heating else 0) + free + s * sun_true
                ) / 360
            light = 12000 if visible else 300
            r = tr.update(now, [light])
            for smp in collector.tick(now, reading, t_out, heating, r.sun_input):
                model.learn(smp.t_in_start, smp.t_in_end, smp.t_out, smp.heating_fraction,
                            smp.hours, daytime=smp.day_fraction, sun=smp.sun)
        self.assertLess(abs(model.s - s) / s, 0.3)
        self.assertLess(abs(model.k - k) / k, 0.2)
        self.assertLess(abs(model.g - g), 0.05)

    def test_sun_forecast_counts_in_free_heat(self):
        model = model_mod.ThermalModel(k=0.01, h=1.5, g=0.0, s=2.0)
        moment = datetime(2026, 12, 1, 12, 0)
        self.assertEqual(model.gain_at(moment), 0.0)
        model.sun_forecast = lambda m: 0.5
        self.assertAlmostEqual(model.gain_at(moment), 1.0)
        # not stored
        self.assertNotIn("sun_forecast", model.as_dict())


if __name__ == "__main__":
    unittest.main()
