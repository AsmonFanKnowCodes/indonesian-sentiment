"""Run the fitted sentiment models using a small JSON-lines protocol."""
from importlib import import_module
from pathlib import Path
import contextlib
import json
import sys
import traceback

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

def serializable(value):
    if hasattr(value, "item"):
        return value.item()
    raise TypeError(f"Cannot encode {type(value).__name__}")

def process(command):
    task = command["task"]
    action = command["action"]
    if task != "sentiment" or action not in {"meta", "predict"}:
        raise ValueError("Pilih layanan prediksi yang tersedia.")
    with contextlib.redirect_stdout(sys.stderr):
        model = import_module(f"ml.{task}.model")
        if action == "meta":
            return model.metadata()
        return model.predict(command["payload"])

for line in sys.stdin:
    command = {}
    try:
        command = json.loads(line)
        message = {"id": command["id"], "data": process(command)}
        encoded = json.dumps(message, allow_nan=False, default=serializable)
    except ValueError as exc:
        encoded = json.dumps({"id": command.get("id"), "status": 400, "error": str(exc)})
    except Exception:
        traceback.print_exc(file=sys.stderr)
        encoded = json.dumps({"id": command.get("id"), "status": 503,
                              "error": "Model lokal gagal memuat atau menyelesaikan prediksi."})
    print(encoded, flush=True)
