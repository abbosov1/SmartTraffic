"""YOLOv10 + one-to-one motion and IoU association. Count both crossing directions."""

from pathlib import Path

import numpy as np
from scipy.optimize import linear_sum_assignment

D = Path(__file__).parent / "data"
TYPES = {2: "car", 3: "motorcycle", 5: "bus", 7: "truck"}


def predict(frame, model):
    import cv2

    h, w = frame.shape[:2]
    scale = 640 / max(w, h)
    nw, nh = round(w * scale), round(h * scale)
    dx = (640 - nw) // 2
    dy = (640 - nh) // 2
    x = np.full((640, 640, 3), 114, np.uint8)
    x[dy : dy + nh, dx : dx + nw] = cv2.resize(frame, (nw, nh))
    feed = x[:, :, ::-1].transpose(2, 0, 1)[None].astype(np.float32) / 255.0
    pred = model.run(None, {"images": feed})[0][0]
    return [
        (np.array([l - dx, t - dy, r - dx, b - dy]) / scale, TYPES[int(c)])
        for l, t, r, b, p, c in pred
        if p >= 0.35 and int(c) in TYPES and b > t and r > l
    ]


def center(x):
    return (x[:2] + x[2:]) / 2


class Tracker:
    def __init__(self, line):
        self.line = line
        self.next = 0
        self.tracks = {}
        self.events = []

    def update(self, boxes, f):
        keys = list(self.tracks)
        cost = np.ones((len(keys), len(boxes))) * 10
        for i, k in enumerate(keys):
            a, v, t, _, _, _, _, _ = self.tracks[k]
            pred = a + np.tile(v, 2) * (f - t)
            for j, (b, label) in enumerate(boxes):
                if self.tracks[k][-1] != label or f - t > 4:
                    continue
                inter = np.prod(
                    np.maximum(
                        0, np.minimum(pred[2:], b[2:]) - np.maximum(pred[:2], b[:2])
                    )
                )
                iou = inter / (
                    np.prod(a[2:] - a[:2]) + np.prod(b[2:] - b[:2]) - inter + 1e-6
                )
                dist = np.linalg.norm(center(pred) - center(b)) / max(
                    np.linalg.norm(b[2:] - b[:2]), 20
                )
                if dist < 0.8:
                    cost[i, j] = 1 - iou + 0.55 * dist
        matched = {
            j: keys[i]
            for i, j in zip(*linear_sum_assignment(cost))
            if cost[i, j] < 1.25
        }
        active = []
        for j, (b, kind) in enumerate(boxes):
            y = center(b)[1]
            side = 1 if y > self.line + 3 else (-1 if y < self.line - 3 else 0)
            if j in matched:
                k = matched[j]
                a, v, t, last, hits, done, opposite, old = self.tracks[k]
                v = 0.5 * v + 0.5 * (center(b) - center(a)) / (f - t)
                hits += 1
                # A missing sampled frame breaks pending confirmation, not track identity.
                opposite = (opposite if f - t == 1 else 0) + 1 if last * side == -1 else 0
                if hits >= 3 and opposite >= 2 and not done:
                    self.events.append(
                        dict(
                            frame=f,
                            kind=kind,
                            direction="down" if side > 0 else "up",
                            track=k,
                        )
                    )
                    done = True
                # Retain the origin and require consecutive observations on the other side.
                side = last or side
            else:
                self.next += 1
                k = self.next
                v = np.zeros(2)
                hits = 1
                done = False
                opposite = 0
            self.tracks[k] = b, v, f, side, hits, done, opposite, kind
            active.append((b, kind, k))
        self.tracks = {k: t for k, t in self.tracks.items() if f - t[2] <= 4}
        return active


def analyze(path, dest, limit=210, line=0.56):
    import cv2
    import onnxruntime as ort

    cv2.setNumThreads(1)
    op = ort.SessionOptions()
    op.intra_op_num_threads = 3
    model = ort.InferenceSession(str(D / "yolo.onnx"), op)
    cap = cv2.VideoCapture(str(path))
    fps = max(1, cap.get(cv2.CAP_PROP_FPS))
    step = max(1, round(fps / 10))
    n = 0
    framecount = 0
    counts = []
    preview = None
    try:
        while n < limit and cap.grab():
            framecount += 1
            if (framecount - 1) % step:
                continue
            ok, frame = cap.retrieve()
            if not ok:
                break
            if frame.shape[0] * frame.shape[1] > 16000000:
                raise ValueError("Video o‘lchami juda katta")
            h, w = frame.shape[:2]
            if n == 0:
                track = Tracker(int(h * line))
            boxes = track.update(predict(frame, model), n)
            counts.append(len(boxes))
            if preview is None or len(boxes) > max(counts[:-1] or [0]):
                cv2.line(frame, (0, track.line), (w, track.line), (0, 200, 255), 4)
                for box, label, key in boxes:
                    l, t, r, b = box.astype(int)
                    cv2.rectangle(frame, (l, t), (r, b), (80, 240, 150), 3)
                    cv2.putText(
                        frame,
                        f"{label} {key}",
                        (l, max(21, t - 5)),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.85,
                        (80, 240, 150),
                        2,
                    )
                preview = cv2.resize(frame, (960, round(960 * h / w)))
            n += 1
    finally:
        cap.release()
    if not n:
        raise ValueError("Video ochilmadi")
    if dest:
        cv2.imwrite(str(dest), preview)
    return dict(
        metrics={
            "frames": n,
            "seconds": round(framecount / fps, 2),
            "peak": max(counts),
            "crossings": len(track.events),
            "up": sum(x["direction"] == "up" for x in track.events),
        },
        counts=counts,
        events=track.events,
    )


def train():
    return analyze(D / "vehicles.mp4", D / "demo.jpg")
