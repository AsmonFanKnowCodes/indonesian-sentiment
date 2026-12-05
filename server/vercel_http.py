"""Shared JSON responses for the hosted API."""

from http import HTTPStatus
import json


def respond(start_response, status, payload, allow=None):
    body = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8")
    headers = [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Content-Length", str(len(body))),
        ("Cache-Control", "no-store"),
        ("X-Content-Type-Options", "nosniff"),
    ]
    if allow:
        headers.append(("Allow", allow))
    start_response(f"{status} {HTTPStatus(status).phrase}", headers)
    return [body]


def method_not_allowed(start_response, allow):
    return respond(start_response, 405, {"error": "Metode tersebut tidak tersedia."}, allow)
