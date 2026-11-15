"""Anonymous people-count estimates for uploaded clips and allowlisted RTSP cameras."""
from collections import defaultdict
from math import hypot
from urllib.parse import urlparse
import os
import threading
import time

import cv2


GRID_SIZE = 4
MAX_FRAME_WIDTH = 640
MAX_VIDEO_SECONDS = 15 * 60
LIVE_SESSIONS = {}
LIVE_SESSIONS_LOCK = threading.Lock()


def validate_rtsp_url(url):
    parsed = urlparse(url)
    allowed_hosts = {
        host.strip().lower()
        for host in os.environ.get("RTSP_ALLOWED_HOSTS", "").split(",")
        if host.strip()
    }
    hostname = (parsed.hostname or "").lower()
    if parsed.scheme != "rtsp" or not hostname or hostname not in allowed_hosts:
        raise ValueError("Camera host is not allowlisted. Configure RTSP_ALLOWED_HOSTS on the ML service.")
    if parsed.port is not None and not 1 <= parsed.port <= 65535:
        raise ValueError("Camera port is invalid.")
    return parsed.hostname


class PeopleAnalyzer:
    def __init__(self):
        self.detector = cv2.HOGDescriptor()
        self.detector.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
        self.grid = [[0 for _ in range(GRID_SIZE)] for _ in range(GRID_SIZE)]
        self.samples = 0
        self.frames = 0
        self.peak = 0
        self.occupancy_sum = 0
        self.next_track_id = 0
        self.tracks = {}

    def process(self, frame, timestamp):
        height, width = frame.shape[:2]
        scale = min(1.0, MAX_FRAME_WIDTH / max(width, 1))
        if scale < 1:
            frame = cv2.resize(frame, (int(width * scale), int(height * scale)))
            height, width = frame.shape[:2]
        boxes, _ = self.detector.detectMultiScale(
            frame, winStride=(8, 8), padding=(8, 8), scale=1.05
        )
        centers = []
        for x, y, w, h in boxes:
            cx, cy = (x + w / 2) / width, (y + h / 2) / height
            centers.append((cx, cy))
            column = min(GRID_SIZE - 1, int(cx * GRID_SIZE))
            row = min(GRID_SIZE - 1, int(cy * GRID_SIZE))
            self.grid[row][column] += 1

        previous = {
            track_id: point
            for track_id, point in self.tracks.items()
            if timestamp - point["last_seen"] <= 5
        }
        assigned = set()
        for cx, cy in centers:
            candidates = [
                (hypot(cx - point["x"], cy - point["y"]), track_id)
                for track_id, point in previous.items()
                if track_id not in assigned
            ]
            distance, track_id = min(candidates, default=(2, None))
            if distance > 0.18 or track_id is None:
                track_id = self.next_track_id
                self.next_track_id += 1
                self.tracks[track_id] = {"first_seen": timestamp, "last_seen": timestamp, "dwell": 0}
            else:
                track = self.tracks[track_id]
                track["dwell"] += max(0, timestamp - track["last_seen"])
                track["last_seen"] = timestamp
            self.tracks[track_id]["x"] = cx
            self.tracks[track_id]["y"] = cy
            assigned.add(track_id)

        count = len(centers)
        self.frames += 1
        self.samples += 1
        self.peak = max(self.peak, count)
        self.occupancy_sum += count
        return count

    def results(self, duration_seconds):
        visits = len(self.tracks)
        total_dwell = sum(track["dwell"] for track in self.tracks.values())
        return {
            "durationSeconds": round(duration_seconds, 1),
            "framesProcessed": self.frames,
            "framesAnalyzed": self.samples,
            "estimatedVisitors": visits,
            "averageOccupancy": round(self.occupancy_sum / self.samples, 2) if self.samples else 0,
            "peakOccupancy": self.peak,
            "averageDwellSeconds": round(total_dwell / visits, 1) if visits else 0,
            "heatmap": self.grid,
        }


def analyze_video(path):
    capture = cv2.VideoCapture(path)
    if not capture.isOpened():
        capture.release()
        raise ValueError("Could not open this video. Try a valid MP4, MOV, or AVI file.")

    fps = capture.get(cv2.CAP_PROP_FPS)
    frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    if not fps or fps <= 0 or frame_count <= 0:
        capture.release()
        raise ValueError("The video does not contain readable frame-rate metadata.")
    duration = frame_count / fps
    if duration > MAX_VIDEO_SECONDS:
        capture.release()
        raise ValueError("Video is longer than the 15-minute analysis limit.")

    analyzer = PeopleAnalyzer()
    sample_every = max(1, round(fps))
    frame_number = 0
    try:
        while True:
            success, frame = capture.read()
            if not success:
                break
            if frame_number % sample_every == 0:
                analyzer.process(frame, frame_number / fps)
            frame_number += 1
    finally:
        capture.release()

    if analyzer.samples == 0:
        raise ValueError("No readable frames were found in this video.")
    return analyzer.results(duration)


class LiveCamera:
    def __init__(self, session_id, url):
        self.session_id = session_id
        self.url = url
        self.stop_event = threading.Event()
        self.lock = threading.Lock()
        self.status = "starting"
        self.error = None
        self.started_at = time.time()
        self.analyzer = PeopleAnalyzer()
        self.thread = threading.Thread(target=self._run, daemon=True)

    def start(self):
        self.thread.start()

    def _run(self):
        capture = cv2.VideoCapture(self.url, cv2.CAP_FFMPEG)
        capture.set(cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 5000)
        capture.set(cv2.CAP_PROP_READ_TIMEOUT_MSEC, 5000)
        if not capture.isOpened():
            with self.lock:
                self.status = "failed"
                self.error = "Could not connect to the configured RTSP camera."
            return

        with self.lock:
            self.status = "running"
        last_sample = 0.0
        try:
            while not self.stop_event.is_set():
                success, frame = capture.read()
                if not success:
                    if self.stop_event.is_set():
                        break
                    with self.lock:
                        self.status = "failed"
                        self.error = "Camera stream ended or stopped returning frames."
                    break
                now = time.time() - self.started_at
                if now - last_sample >= 1:
                    with self.lock:
                        self.analyzer.process(frame, now)
                    last_sample = now
        finally:
            capture.release()
            with self.lock:
                if self.status != "failed":
                    self.status = "stopped"

    def stop(self):
        self.stop_event.set()
        self.thread.join(timeout=7)
        return self.snapshot()

    def snapshot(self):
        with self.lock:
            return {
                "sessionId": self.session_id,
                "status": self.status,
                "error": self.error,
                "metrics": self.analyzer.results(time.time() - self.started_at),
            }


def start_live_session(session_id, url):
    validate_rtsp_url(url)
    with LIVE_SESSIONS_LOCK:
        active_count = sum(
            camera.status in {"starting", "running"}
            for camera in LIVE_SESSIONS.values()
        )
        if active_count >= 2:
            raise ValueError("The service supports at most two active camera streams.")
        active = LIVE_SESSIONS.get(session_id)
        if active and active.status in {"starting", "running"}:
            raise ValueError("This live analysis session is already running.")
        camera = LiveCamera(session_id, url)
        LIVE_SESSIONS[session_id] = camera
        camera.start()
    time.sleep(0.2)
    return camera.snapshot()


def get_live_session(session_id):
    with LIVE_SESSIONS_LOCK:
        camera = LIVE_SESSIONS.get(session_id)
    return camera.snapshot() if camera else None


def stop_live_session(session_id):
    with LIVE_SESSIONS_LOCK:
        camera = LIVE_SESSIONS.get(session_id)
    return camera.stop() if camera else None
