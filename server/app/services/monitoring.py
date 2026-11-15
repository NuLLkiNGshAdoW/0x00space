"""Privacy-conscious error reporting and lightweight request metrics."""
import logging
import re
from collections import defaultdict

import sentry_sdk
from sentry_sdk.integrations.fastapi import FastApiIntegration

logger = logging.getLogger("uvicorn.error")
_sentry_enabled = False


class RequestMetrics:
    """In-memory Prometheus-compatible counters for HTTP requests."""

    def __init__(self):
        self._requests = defaultdict(int)

    def record(self, method: str, path: str, status_code: int, duration_ms: float) -> None:
        method = (method or "GET").upper()
        self._requests[(method, _sanitize_metric_label(path), str(status_code))] += 1

    def render(self) -> str:
        lines = [
            "# HELP http_requests_total Total HTTP requests handled by the API.",
            "# TYPE http_requests_total counter",
        ]
        for (method, path, status_code), count in sorted(self._requests.items()):
            lines.append(
                f'http_requests_total{{method="{method}",path="{path}",status="{status_code}"}} {count}'
            )
        return "\n".join(lines) + "\n"


request_metrics = RequestMetrics()


def configure_monitoring(dsn: str, environment: str, release: str = "") -> None:
    global _sentry_enabled
    _sentry_enabled = bool(dsn)
    if not _sentry_enabled:
        return

    sentry_sdk.init(
        dsn=dsn,
        environment=environment,
        release=release or None,
        send_default_pii=False,
        max_request_body_size="never",
        before_send=sanitize_sentry_event,
        integrations=[FastApiIntegration()],
    )


def capture_exception(error: Exception, *, source: str) -> None:
    logger.error(
        "Unhandled application error source=%s type=%s",
        _safe_source(source),
        type(error).__name__,
    )
    if not _sentry_enabled:
        return

    with sentry_sdk.push_scope() as scope:
        scope.set_tag("source", _safe_source(source))
        sentry_sdk.capture_exception(error)


def sanitize_sentry_event(event, hint):
    event.pop("user", None)
    event.pop("extra", None)
    event.pop("breadcrumbs", None)
    event.pop("transaction", None)
    event["message"] = "Application error"

    exception = event.get("exception", {})
    for value in exception.get("values", []):
        value["value"] = value.get("type") or "Error"

    request = event.get("request")
    if request:
        method = request.get("method")
        event["request"] = {"method": method} if method else {}

    return event


def _safe_source(source: str) -> str:
    if source.isascii() and source.replace("_", "").replace("-", "").isalnum() and len(source) <= 48:
        return source
    return "http_request"


def _sanitize_metric_label(path: str) -> str:
    value = (path or "/").split("?", 1)[0]
    value = value.replace("\\", "/")
    value = value.replace('"', '\\"')
    value = re.sub(r"\s+", " ", value)
    if len(value) > 128:
        value = value[:125] + "..."
    return value or "/"
