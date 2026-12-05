"""Run the three local sentiment classifiers."""

from functools import lru_cache
import json
from pathlib import Path
import unicodedata

import joblib

from .language import context_adjustment, lexical_probabilities, read_context, weigh_actual_clause


ARTIFACTS = Path(__file__).resolve().parent / "artifacts"
# Keep the model list used by the two-model training and evaluation scripts.
MODEL_NAMES = {"nb": "Multinomial Naive Bayes", "svm": "Linear SVM"}
DEMO_MODEL_NAMES = {**MODEL_NAMES, "mlp": "Neural Network (MLP)"}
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
        for key, name in DEMO_MODEL_NAMES.items()
    }
    if data.get("selectedModel") not in DEMO_MODEL_NAMES:
        data["selectedModel"] = "svm"
    return data


def review_flags(results, selected_model, policy):
    scores = sorted(results[selected_model]["scores"].values(), reverse=True)
    margin = scores[0] - scores[1]
    minimum_margin = policy.get("minimumMargin", 0.0)
    return {
        "disagreement": len({item["label"] for item in results.values()}) > 1,
        "closeScores": margin < minimum_margin,
    }


@lru_cache(maxsize=2)
def load_models(names=tuple(MODEL_NAMES)):
    models = {}
    for key in names:
        path = ARTIFACTS / f"{key}.joblib"
        if key == "mlp" and not path.is_file():
            path = ARTIFACTS / "mlp-inference.joblib"
        models[key] = joblib.load(path)
    return models


def contextual_scores(model, texts, contexts):
    scored = lexical_probabilities(model, texts, [item.lexical_text for item in contexts])
    adjusted = [context_adjustment(p, c) for p, c in zip(scored, contexts, strict=True)]
    reversals = [(index, c.actual_clause) for index, c in enumerate(contexts) if c.actual_clause]
    if reversals:
        indices, clauses = zip(*reversals, strict=True)
        clause_scores = lexical_probabilities(model, clauses, [read_context(c).lexical_text for c in clauses])
        for index, probabilities in zip(indices, clause_scores, strict=True):
            adjusted[index] = weigh_actual_clause(adjusted[index], probabilities)
    return adjusted, scored


def score_model(model, texts, contexts=None):
    if contexts is None:
        contexts = [read_context(text) for text in texts]
    adjusted, _ = contextual_scores(model, texts, contexts)
    return adjusted, contexts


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
    for name, model in load_models(tuple(DEMO_MODEL_NAMES)).items():
        if tuple(model.classes_) != CLASS_ORDER:
            raise ValueError("Sentiment models must use the same class order.")
        adjusted, original = contextual_scores(model, [normalized], [context])
        scores = {label: float(score) for label, score in zip(CLASS_ORDER, adjusted[0], strict=True)}
        results[name] = {"label": max(scores, key=scores.get), "scores": scores}
        if context.direct_insult or results[name]["label"] != CLASS_ORDER[original[0].argmax()]:
            initial = int(original[0].argmax())
            results[name]["beforeContext"] = {
                "label": CLASS_ORDER[initial],
                "score": float(original[0][initial]),
            }

    meta = metadata()
    selected_model = meta["selectedModel"]
    prediction = {
        "label": results[selected_model]["label"],
        "selectedModel": selected_model,
        "models": results,
        "review": review_flags(results, selected_model, meta.get("comparisonPolicy", {})),
    }
    if context.note:
        prediction["contextNote"] = context.note
    if context.identity_label:
        # Preserve each classifier's actual distribution for comparison.
        prediction["label"] = context.identity_label
        prediction["contextDecision"] = context.identity_label
    return prediction
