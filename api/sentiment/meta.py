"""Serve the benchmark and model metadata on Vercel."""

import logging

from ml.sentiment.model import metadata
from server.vercel_http import method_not_allowed, respond


def app(environ, start_response):
    if environ["REQUEST_METHOD"] != "GET":
        return method_not_allowed(start_response, "GET")
    try:
        return respond(start_response, 200, metadata())
    except Exception:
        logging.exception("Sentiment metadata could not be loaded")
        return respond(start_response, 503, {"error": "Metadata model belum tersedia."})
