"""Run the release's sentiment classifiers on Vercel."""

import json
import logging

from ml.sentiment.model import predict
from server.vercel_http import method_not_allowed, respond


MAX_BODY_BYTES = 24_576


def app(environ, start_response):
    if environ["REQUEST_METHOD"] != "POST":
        return method_not_allowed(start_response, "POST")
    media_type = environ.get("CONTENT_TYPE", "").partition(";")[0].strip().lower()
    if media_type != "application/json":
        return respond(start_response, 415, {"error": "Kirim input prediksi dalam format JSON."})
    try:
        length = int(environ.get("CONTENT_LENGTH") or 0)
        if length <= 0:
            raise ValueError
        if length > MAX_BODY_BYTES:
            return respond(start_response, 413, {"error": "Input prediksi terlalu panjang."})
        payload = json.loads(environ["wsgi.input"].read(length).decode("utf-8"))
        if not isinstance(payload, dict):
            raise ValueError
    except (ValueError, RecursionError):
        return respond(start_response, 400, {"error": "Masukkan objek JSON yang valid."})

    try:
        return respond(start_response, 200, predict(payload))
    except ValueError as exc:
        return respond(start_response, 400, {"error": str(exc)})
    except Exception:
        logging.exception("Sentiment inference failed")
        return respond(start_response, 503, {"error": "Model gagal memuat atau menyelesaikan prediksi."})
