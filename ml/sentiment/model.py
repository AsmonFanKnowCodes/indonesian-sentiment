"""Run Multinomial Naive Bayes and Linear SVM on local text."""

from functools import lru_cache
import json
from pathlib import Path
import unicodedata

import joblib

from .language import context_adjustment, lexical_probabilities, read_context


ARTIFACTS = Path(__file__).resolve().parent / "artifacts"
MODEL_NAMES = {"nb": "Multinomial Naive Bayes", "svm": "Linear SVM"}
CLASS_ORDER = ("negative", "neutral", "positive")
MAX_LENGTH = 2000
LABELS = {"negative": "Negatif", "neutral": "Netral", "positive": "Positif"}


def normalize_text(text):
    return " ".join(unicodedata.normalize("NFKC", text).casefold().split())


@lru_cache(maxsize=1)
def metadata():
    data = json.loads((ARTIFACTS / "metadata.json").read_text(encoding="utf-8"))
    data["metrics"] = {
        key: {
            **json.loads((ARTIFACTS / f"{key}_metrics.json").read_text(encoding="utf-8")),
            "name": name,
        }
        for key, name in MODEL_NAMES.items()
    }
    data["selectedModel"] = "svm"
    return data


@lru_cache(maxsize=1)
def load_models():
    return {key: joblib.load(ARTIFACTS / f"{key}.joblib") for key in MODEL_NAMES}


def score_model(model, texts):
    contexts = [read_context(text) for text in texts]
    scored = lexical_probabilities(model, texts, [item.lexical_text for item in contexts])
    return (
        [context_adjustment(probability, item) for probability, item in zip(scored, contexts, strict=True)],
        contexts,
    )


def predict(payload):
    text = payload.get("text") if isinstance(payload, dict) else None
    if not isinstance(text, str):
        raise ValueError("Masukkan teks bahasa Indonesia atau campuran Indonesia dan Inggris.")
    if len(text) > MAX_LENGTH:
        raise ValueError(f"Teks maksimal {MAX_LENGTH:,} karakter.".replace(",", "."))
    normalized = normalize_text(text)
    if not any(character.isalpha() for character in normalized):
        raise ValueError("Masukkan teks yang mengandung huruf.")

    context = read_context(normalized)
    results = {}
    for name, model in load_models().items():
        if tuple(model.classes_) != CLASS_ORDER:
            raise ValueError("Sentiment models must use the same class order.")
        probs = lexical_probabilities(model, [normalized], [context.lexical_text])[0]
        adjusted = context_adjustment(probs, context)
        scores = {label: float(score) for label, score in zip(CLASS_ORDER, adjusted, strict=True)}
        results[name] = {"label": max(scores, key=scores.get), "scores": scores}

    selected_model = metadata()["selectedModel"]
    prediction = {
        "label": results[selected_model]["label"],
        "selectedModel": selected_model,
        "models": results,
    }
    if context.note:
        prediction["contextNote"] = context.note
    return prediction
