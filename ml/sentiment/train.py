"""Train Multinomial Naive Bayes and Linear SVM on SmSA and mixed text."""

import argparse
import hashlib
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen

import joblib
import numpy as np
from sklearn import config_context
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, log_loss
from sklearn.model_selection import StratifiedKFold
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import make_pipeline
from sklearn.svm import LinearSVC

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from ml.sentiment.features import build_features, load_inset
from ml.sentiment.mixed_data import SOURCE_URL, fetch_archive, load_mixed_splits
from ml.sentiment.model import ARTIFACTS, CLASS_ORDER, LABELS, MAX_LENGTH, MODEL_NAMES, normalize_text, score_model


COMMIT = "ce728f6926a36174b9923dfe49d6a6839b6e9bb7"
SOURCE = (
    f"https://raw.githubusercontent.com/IndoNLP/indonlu/{COMMIT}/"
    "dataset/smsa_doc-sentiment-prosa"
)
FILES = {
    "train": "train_preprocess.tsv",
    "validation": "valid_preprocess.tsv",
    "test": "test_preprocess.tsv",
}
RAW_COUNTS = {"train": 11000, "validation": 1260, "test": 500}
SEED = 42
NB_PARAMETERS = {"alpha": 0.04, "mixedSampleWeight": 3}
SVM_PARAMETERS = {"wordOrder": 3, "charWeight": 0.8, "lexiconWeight": 0.3, "mixedSampleWeight": 4, "C": 0.25}

EXAMPLES = [
    {"label": "positive", "text": "Fiturnya simple banget dan everything works as expected."},
    {"label": "neutral", "text": "Meeting hari ini mulai jam 10.00 di ruang tiga."},
    {"label": "negative", "text": "This app is awful, sering error dan sama sekali nggak bisa dipakai."},
]

def read_split(cache, split, download):
    path = cache / FILES[split]
    if not path.exists():
        if not download:
            raise FileNotFoundError(f"{path} missing. Supply the TSV or use --download.")
        request = Request(f"{SOURCE}/{path.name}", headers={"User-Agent": "SmSA local model training"})
        with urlopen(request, timeout=30) as response:
            contents = response.read()
    else:
        contents = path.read_bytes()

    rows = []
    for line in contents.decode("utf-8-sig").splitlines():
        if not line.strip():
            continue
        text, label = line.rsplit("\t", 1)
        rows.append((normalize_text(text), label.strip()))

    if len(rows) != RAW_COUNTS[split] or set(label for _, label in rows) != set(CLASS_ORDER):
        raise ValueError(f"Unexpected SmSA {split} size or labels.")
    if not path.exists():
        path.write_bytes(contents)
    return rows, hashlib.sha256(contents).hexdigest()


def clean_split(rows, excluded):
    labels_by_text = {}
    for text, label in rows:
        if text and text not in excluded:
            labels_by_text.setdefault(text, set()).add(label)
    return [(text, next(iter(labels))) for text, labels in labels_by_text.items() if len(labels) == 1]


def prepare_splits(cache, download):
    source_rows = {}
    hashes = {}
    for split in FILES:
        source_rows[split], hashes[split] = read_split(cache, split, download)

    # Preserve the complete published test set. Exclude normalized duplicates
    # between splits from the earlier splits, without consulting test labels.
    test_text = {text for text, _ in source_rows["test"]}
    validation_all_text = {text for text, _ in source_rows["validation"]}
    train_all_text = {text for text, _ in source_rows["train"]}
    validation = clean_split(source_rows["validation"], test_text)
    train = clean_split(source_rows["train"], test_text | validation_all_text)
    overlap = {
        "trainValidation": len(train_all_text & validation_all_text),
        "trainTest": len(train_all_text & test_text),
        "validationTest": len(validation_all_text & test_text),
    }
    return {"train": train, "validation": validation, "test": source_rows["test"]}, hashes, overlap


def fit_nb(texts, labels, sources):
    features = TfidfVectorizer(
        ngram_range=(1, 2), min_df=2, token_pattern=r"(?u)\b\w+\b", sublinear_tf=True,
    )
    pipeline = make_pipeline(features, MultinomialNB(alpha=NB_PARAMETERS["alpha"], fit_prior=True))
    weights = np.where(sources, NB_PARAMETERS["mixedSampleWeight"], 1)
    return pipeline.fit(texts, labels, multinomialnb__sample_weight=weights)


def fit_svm(texts, labels, sources, lexicon):
    config = SVM_PARAMETERS
    features = build_features(config["wordOrder"], config["charWeight"], config["lexiconWeight"], lexicon)
    strata = [f"{source}:{label}" for source, label in zip(sources, labels, strict=True)]
    folds = StratifiedKFold(n_splits=3, shuffle=True, random_state=SEED)
    weights = np.where(sources, config["mixedSampleWeight"], 1)
    with config_context(enable_metadata_routing=True):
        linear = LinearSVC(C=config["C"], class_weight="balanced", max_iter=6000, random_state=SEED)
        pipeline = make_pipeline(features, linear.set_fit_request(sample_weight=True))
        calibrated = CalibratedClassifierCV(
            pipeline, method="sigmoid", cv=list(folds.split(texts, strata)), ensemble=False,
        )
        return calibrated.fit(texts, labels, sample_weight=weights)


def summary(y_true, y_pred, probabilities=None):
    report = classification_report(y_true, y_pred, labels=CLASS_ORDER, output_dict=True, zero_division=0)
    result = {
        "accuracy": accuracy_score(y_true, y_pred),
        "macroF1": report["macro avg"]["f1-score"],
        "perClass": {
            label: {
                "precision": report[label]["precision"],
                "recall": report[label]["recall"],
                "f1": report[label]["f1-score"],
                "support": int(report[label]["support"]),
            }
            for label in CLASS_ORDER
        },
        "confusionMatrix": confusion_matrix(y_true, y_pred, labels=CLASS_ORDER).tolist(),
    }
    if probabilities is not None:
        result["logLoss"] = log_loss(y_true, probabilities, labels=CLASS_ORDER)
    return result


def score(model, rows):
    texts, labels = zip(*rows, strict=True)
    probabilities, _ = score_model(model, texts)
    matrix = np.asarray(probabilities)
    return summary(labels, model.classes_[matrix.argmax(axis=1)], matrix)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path, help="Cache for SmSA, Zenodo, and InSet")
    parser.add_argument("--download", action="store_true", help="Download missing source data")
    parser.add_argument("--mixed-archive", type=Path, help="Path to the pinned Zenodo ZIP")
    parser.add_argument("--out", type=Path, default=ARTIFACTS)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    args.out.mkdir(parents=True, exist_ok=True)
    smsa, hashes, overlap = prepare_splits(args.cache, args.download)
    archive = args.mixed_archive or args.cache / "code-mixed-20695458.zip"
    if not archive.is_file():
        if not args.download or args.mixed_archive is not None:
            raise FileNotFoundError(f"{archive} missing. Use --download or supply --mixed-archive.")
        fetch_archive(archive)
    mixed = load_mixed_splits(archive, smsa)
    lexicon = load_inset(args.cache, args.download)
    texts, labels = zip(*(smsa["train"] + mixed["train"]), strict=True)
    sources = np.asarray([False] * len(smsa["train"]) + [True] * len(mixed["train"]))
    fitted = {
        "nb": (fit_nb(texts, labels, sources), NB_PARAMETERS),
        "svm": (fit_svm(texts, labels, sources, lexicon), SVM_PARAMETERS),
    }
    metadata = {
        "selectedModel": "svm",
        "labels": LABELS,
        "classOrder": CLASS_ORDER,
        "input": {"maxLength": MAX_LENGTH},
        "source": {
            "name": "IndoNLU SmSA",
            "url": f"https://github.com/IndoNLP/indonlu/tree/{COMMIT}/dataset/smsa_doc-sentiment-prosa",
            "paperUrl": "https://aclanthology.org/2020.aacl-main.85/",
            "revision": COMMIT,
            "sha256": hashes,
        },
        "dataset": {
            "raw": RAW_COUNTS,
            "clean": {part: len(rows) for part, rows in smsa.items()},
            "mixed": {part: len(rows) for part, rows in mixed.items()},
            "mixedSource": SOURCE_URL,
            "normalizedTextOverlap": overlap,
        },
        "examples": EXAMPLES,
    }
    with TemporaryDirectory(dir=args.out) as directory:
        staging = Path(directory)
        for key, (model, params) in fitted.items():
            metrics = {
                "name": MODEL_NAMES[key],
                "parameters": params,
                "validation": score(model, smsa["validation"]),
                "validationCodeMixed": score(model, mixed["validation"]),
                "test": score(model, smsa["test"]),
                "testCodeMixed": score(model, mixed["test"]),
            }
            joblib.dump(model, staging / f"{key}.joblib", compress=3)
            (staging / f"{key}_metrics.json").write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")
            print(f"{MODEL_NAMES[key]} macro F1, SmSA {metrics['test']['macroF1']:.4f}, mixed {metrics['testCodeMixed']['macroF1']:.4f}", flush=True)
        (staging / "metadata.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        for path in staging.iterdir():
            path.replace(args.out / path.name)


if __name__ == "__main__":
    main()
