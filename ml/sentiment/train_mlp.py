"""Train and evaluate the feed-forward MLP on the project's fixed text splits."""

import argparse
from collections import Counter
from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import joblib
import numpy as np
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from threadpoolctl import threadpool_limits

from ml.sentiment.features import build_features, load_inset
from ml.sentiment.mixed_data import load_mixed_splits
from ml.sentiment.model import ARTIFACTS, CLASS_ORDER, normalize_text, score_model
from ml.sentiment.train import prepare_splits
from uas.web_eval.train_upgrade import (
    OFFICIAL, SEED, Recipe, Row, read_web, report, sample_weights, source_tables,
)


VALIDATION_SOURCES = (*OFFICIAL, "mobile_app_reviews")
CHECKPOINTS = (8, 16)
RECIPES = ((48, 0.005, 1.0), (64, 0.02, 1.6))
ROOT = Path(__file__).resolve().parents[2]


def evaluate(model, rows):
    probabilities, _ = score_model(model, [row.text for row in rows])
    matrix = np.asarray(probabilities, dtype=np.float64)
    return report(rows, matrix / matrix.sum(axis=1, keepdims=True))


def fit_candidates(train, validation, lexicon):
    features = build_features(2, 0.65, 0.3, lexicon).set_params(
        word__max_features=7500, char__max_features=6500,
        word__dtype=np.float32, char__dtype=np.float32,
    )
    matrix = features.fit_transform([row.text for row in train])
    targets = np.asarray([row.label for row in train])
    comparisons = []
    best = -1.0

    for hidden, alpha, web_weight in RECIPES:
        weights = sample_weights(
            "svm", Recipe("mlp", "word_char_lexicon", 1.25, alpha, web_weight), train
        ).astype(np.float32)
        network = MLPClassifier(
            hidden_layer_sizes=(hidden,), activation="relu", alpha=alpha,
            batch_size=256, learning_rate_init=0.0015, random_state=SEED,
        )
        pipeline = make_pipeline(features, network)
        for epoch in range(1, max(CHECKPOINTS) + 1):
            network.partial_fit(matrix, targets, classes=CLASS_ORDER, sample_weight=weights)
            if epoch not in CHECKPOINTS:
                continue
            scores = {name: evaluate(pipeline, validation[name]) for name in VALIDATION_SOURCES}
            average = sum(item["macroF1"] for item in scores.values()) / len(scores)
            candidate = {
                "hiddenLayerSizes": [hidden], "alpha": alpha, "webWeight": web_weight,
                "epochs": epoch, "meanValidationMacroF1": average,
                "validationMacroF1": {name: item["macroF1"] for name, item in scores.items()},
            }
            print(json.dumps(candidate), flush=True)
            comparisons.append(candidate)
            if average > best:
                best = average
                selected = candidate
                selected_scores = scores
                selected_model = make_pipeline(features, deepcopy(network))
    return selected_model, selected, selected_scores, comparisons


def measure_sarcasm(model, path):
    challenge = json.loads(path.read_text(encoding="utf-8"))["examples"]
    domains = {}
    for sarcastic, key in [(True, "sarcastic"), (False, "literalControls")]:
        rows = [
            Row(normalize_text(item["text"]), item["sentiment"], key, "test")
            for item in challenge if item["sarcastic"] is sarcastic
        ]
        probabilities, _ = score_model(model, [row.text for row in rows])
        correct = sum(
            CLASS_ORDER[int(np.argmax(probabilities_row))] == row.label
            for row, probabilities_row in zip(rows, probabilities, strict=True)
        )
        domains[key] = {"correct": correct, "total": len(rows)}
    return domains


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--smsa-cache", type=Path, required=True)
    parser.add_argument("--mixed-archive", type=Path, required=True)
    parser.add_argument("--lexicon-cache", type=Path, required=True)
    parser.add_argument("--download-lexicon", action="store_true")
    parser.add_argument("--web-corpus", type=Path, default=ROOT / ".cache/web_eval/web_corpora.jsonl")
    parser.add_argument("--sarcasm", type=Path, default=ROOT / "uas/data/sarcasm_challenge.json")
    parser.add_argument("--out", type=Path, default=ARTIFACTS)
    args = parser.parse_args()

    smsa, _, _ = prepare_splits(args.smsa_cache, download=False)
    mixed = load_mixed_splits(args.mixed_archive, smsa)
    official = [
        Row(body, label, name, split)
        for name, group in zip(OFFICIAL, (smsa, mixed), strict=True)
        for split, examples in group.items() for body, label in examples
    ]
    web, exclusions = read_web([args.web_corpus], official)
    rows = official + web
    train = [row for row in rows if row.split == "train"]
    if args.download_lexicon:
        args.lexicon_cache.mkdir(parents=True, exist_ok=True)
    lexicon = load_inset(args.lexicon_cache, download=args.download_lexicon)

    with threadpool_limits(limits=2):
        model, recipe, validation, comparisons = fit_candidates(
            train, source_tables(rows, "validation"), lexicon
        )
        if tuple(model.classes_) != CLASS_ORDER:
            raise ValueError("MLP must use the same class order as the other sentiment models.")
        results = {name: evaluate(model, test) for name, test in source_tables(rows, "test").items()}
        sarcasm = measure_sarcasm(model, args.sarcasm)

    metrics = {
        "name": "Neural Network (MLP)",
        "parameters": {
            **recipe, "seed": SEED, "activation": "relu", "learningRate": 0.0015,
            "batchSize": 256, "wordLimit": 7500, "characterLimit": 6500,
        },
        "training": {"bySource": dict(Counter(row.source for row in train)), "exclusions": exclusions},
        "validation": validation["smSA"],
        "validationCodeMixed": validation["codeMixed"],
        "validationBySource": validation,
        "validationCandidates": comparisons,
        "test": results["smSA"],
        "testCodeMixed": results["codeMixed"],
        "testBySource": results,
        "sarcasmChallenge": sarcasm,
    }
    args.out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.out) as staging:
        staged = Path(staging)
        joblib.dump(model, staged / "mlp.joblib", compress=3)
        (staged / "mlp_metrics.json").write_text(
            json.dumps(metrics, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        for name in ("mlp.joblib", "mlp_metrics.json"):
            (staged / name).replace(args.out / name)
    print(json.dumps({
        "testMacroF1": {name: scores["macroF1"] for name, scores in results.items()},
        "sarcasmChallenge": sarcasm,
    }), flush=True)


if __name__ == "__main__":
    main()
