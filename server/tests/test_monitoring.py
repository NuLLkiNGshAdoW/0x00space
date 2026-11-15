from fastapi.testclient import TestClient

from app.main import app
from app.services.monitoring import RequestMetrics, _safe_source, sanitize_sentry_event


def test_metrics_endpoint_exposes_prometheus_counters():
    with TestClient(app) as client:
        response = client.get("/api/metrics")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/plain")
    assert "# HELP http_requests_total" in response.text


def test_sentry_event_removes_sensitive_request_and_exception_data():
    event = {
        "user": {"email": "private@example.test"},
        "extra": {"password": "secret"},
        "breadcrumbs": [{"message": "submitted private form data"}],
        "transaction": "/api/users/private-id",
        "message": "private exception detail",
        "request": {
            "method": "POST",
            "url": "https://api.example.test/api/users?token=secret",
            "headers": {"Cookie": "session=secret"},
            "data": {"password": "secret"},
        },
        "exception": {"values": [{"type": "DatabaseError", "value": "private query details"}]},
    }

    assert sanitize_sentry_event(event, {}) == {
        "message": "Application error",
        "request": {"method": "POST"},
        "exception": {"values": [{"type": "DatabaseError", "value": "DatabaseError"}]},
    }


def test_sentry_source_tag_does_not_include_request_paths_or_identifiers():
    assert _safe_source("youtube_cache") == "youtube_cache"
    assert _safe_source("/api/admin/users/private-id?token=secret") == "http_request"


def test_metrics_registry_renders_prometheus_output():
    metrics = RequestMetrics()
    metrics.record("GET", "/api/videos/abc", 200, 120.5)
    metrics.record("GET", "/api/videos/abc", 200, 80.0)
    metrics.record("POST", "/api/applications", 201, 90.1)

    payload = metrics.render()

    assert '# HELP http_requests_total Total HTTP requests handled by the API.' in payload
    assert 'http_requests_total{method="GET",path="/api/videos/abc",status="200"} 2' in payload
    assert 'http_requests_total{method="POST",path="/api/applications",status="201"} 1' in payload


def test_http_errors_include_traceable_error_metadata():
    with TestClient(app) as client:
        response = client.get("/api/not-a-route")
        metrics_response = client.get("/api/metrics")

    assert response.status_code == 404
    payload = response.json()
    assert payload["detail"] == "Not Found"
    assert payload["error_code"] == "http_404"
    assert payload["request_id"]
    assert response.headers["x-request-id"] == payload["request_id"]
    assert 'path="unmatched"' in metrics_response.text
    assert "/api/not-a-route" not in metrics_response.text
