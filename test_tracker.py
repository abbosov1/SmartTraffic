import unittest
import numpy as np
from traffic import Tracker


class CrossingTest(unittest.TestCase):
    def track(self, samples):
        tracker = Tracker(100)
        for f, (y, kind) in enumerate(samples):
            tracker.update([(np.array([10, 80+y, 60, 120+y]), kind)], f)
        return [event["direction"] for event in tracker.events]

    def test_early_confirmation(self):
        self.assertEqual(self.track([(d, "car") for d in [-6, 6, 8, 12, -9]]), ["down"])

    def test_noise(self):
        for path in ([-5, 5], [-6, 7, -7], [-6, 3, -2, 0, 3]):
            self.assertFalse(self.track([(d, "car") for d in path]))

    def test_different_vehicle(self):
        self.assertFalse(self.track([(-6, "car"), (-4, "car"), (8, "bus")]))

    def test_confirm_opposite_side_twice(self):
        for path, expected in (
            ([-8, -9, 6, -8], []),
            ([-8, -9, 6, 0, 8], []),
            ([-8, -9, 6, 9], ["down"]),
            ([8, 9, -6, -9], ["up"]),
            ([-8, -9, 6, 9, -8, -9, 8, 9], ["down"]),
        ):
            with self.subTest(path=path):
                self.assertEqual(self.track([(d, "car") for d in path]), expected)

    def test_gap_breaks_pending_confirmation_but_retains_track(self):
        def run(path):
            tracker = Tracker(100)
            keys = []
            for f, d in enumerate(path):
                boxes = [] if d is None else [(np.array([10, 80+d, 60, 120+d]), "car")]
                keys.extend(k for _, _, k in tracker.update(boxes, f))
            return tracker, keys
        tracker, keys = run([-8, -9, 6, None, 9])
        self.assertEqual(len(set(keys)), 1)
        self.assertFalse(tracker.events)
        tracker, keys = run([-8, -9, 6, None, 9, 12])
        self.assertEqual(len(set(keys)), 1)
        self.assertEqual([(event["frame"], event["direction"]) for event in tracker.events], [(5, "down")])
        tracker, keys = run([8, 9, -6, None, -9, -12])
        self.assertEqual(len(set(keys)), 1)
        self.assertEqual([(event["frame"], event["direction"]) for event in tracker.events], [(5, "up")])
        tracker, keys = run([-8, -9, 6, None, 9, None, 12])
        self.assertEqual(len(set(keys)), 1)
        self.assertFalse(tracker.events)

    def test_emitted_lock_survives_short_gap_and_recross(self):
        tracker = Tracker(100)
        keys = []
        for f, d in enumerate([-8, -9, 6, 9, None, -8, -9, 8, 9]):
            boxes = [] if d is None else [(np.array([10, 80+d, 60, 120+d]), "car")]
            keys.extend(k for _, _, k in tracker.update(boxes, f))
        self.assertEqual(len(set(keys)), 1)
        self.assertEqual([(event["frame"], event["direction"]) for event in tracker.events], [(3, "down")])
