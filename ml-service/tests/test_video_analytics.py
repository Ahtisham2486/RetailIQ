import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.video_analytics import PeopleAnalyzer, validate_rtsp_url


def test_live_camera_host_must_be_explicitly_allowlisted(monkeypatch):
    monkeypatch.setenv("RTSP_ALLOWED_HOSTS", "camera.example.test,192.168.1.20")
    assert validate_rtsp_url("rtsp://camera.example.test:554/live") == "camera.example.test"
    with pytest.raises(ValueError, match="not allowlisted"):
        validate_rtsp_url("rtsp://127.0.0.1:27017/admin")


def test_only_rtsp_urls_are_accepted(monkeypatch):
    monkeypatch.setenv("RTSP_ALLOWED_HOSTS", "camera.example.test")
    with pytest.raises(ValueError, match="not allowlisted"):
        validate_rtsp_url("http://camera.example.test/video")


def test_empty_people_analysis_has_a_stable_result_shape():
    result = PeopleAnalyzer().results(30)
    assert result["durationSeconds"] == 30
    assert result["estimatedVisitors"] == 0
    assert result["averageDwellSeconds"] == 0
    assert len(result["heatmap"]) == 4
    assert all(len(row) == 4 for row in result["heatmap"])


def test_live_camera_api_requires_internal_key(monkeypatch):
    monkeypatch.setenv("INTERNAL_API_KEY", "test-internal")
    client = TestClient(app)
    response = client.post(
        "/video/live",
        json={"session_id": "12345678-1234-1234-1234-123456789abc", "rtsp_url": "rtsp://camera.example.test/live"},
    )
    assert response.status_code == 401


def test_live_camera_api_rejects_hosts_outside_allowlist(monkeypatch):
    monkeypatch.setenv("INTERNAL_API_KEY", "test-internal")
    monkeypatch.setenv("RTSP_ALLOWED_HOSTS", "camera.example.test")
    client = TestClient(app)
    response = client.post(
        "/video/live",
        json={"session_id": "12345678-1234-1234-1234-123456789abc", "rtsp_url": "rtsp://127.0.0.1:27017/admin"},
        headers={"x-internal-key": "test-internal"},
    )
    assert response.status_code == 400
