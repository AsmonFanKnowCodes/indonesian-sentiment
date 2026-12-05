"""Fit two candidate classifiers and compare a locked choice with the local release."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from dataclasses import asdict, dataclass
import hashlib
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory

import joblib
import numpy as np
from sklearn import config_context
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.model_selection import StratifiedKFold
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import FeatureUnion, make_pipeline
from sklearn.svm import LinearSVC
from threadpoolctl import threadpool_limits

from ml.sentiment.features import build_features, load_inset
from ml.sentiment.language import context_adjustment, read_context
from ml.sentiment.mixed_data import fetch_archive, fingerprint, load_mixed_splits
from ml.sentiment.model import ARTIFACTS, CLASS_ORDER, MODEL_NAMES, normalize_text
from ml.sentiment.sparse_features import NEGATION, normalized_words, word_clean
from ml.sentiment.train import prepare_splits, summary

# Persist custom feature objects by their importable name, including after python -m.
MODULE_NAME = "uas.web_eval.train_upgrade"
if __name__ == "__main__":
    sys.modules[MODULE_NAME] = sys.modules[__name__]

SEED = 42
OFFICIAL = ("smSA", "codeMixed")
SPLITS = ("train", "validation", "test")
VALIDATION_GUARD = 0.015
TEST_GUARD = 0.010
CONTRAST = r"tapi|tetapi|namun|malah|meski(?:pun)?|walau(?:pun)?|padahal|but|although|though|however|yet"
BOUNDARY = re.compile(rf"[.!?;:…]+|\b(?:{CONTRAST})\b", re.IGNORECASE)
CONTRAST_SEARCH = re.compile(rf"\b(?:{CONTRAST})\b")
RECOVERY = re.compile(
    r"\b(?:(?:akhirnya|sekarang|kini|udah|sudah)\s+(?:berfungsi|bisa|lancar|"
    r"normal|beres|diperbaiki|selesai|pulih|aman)|(?:fixed|resolved|works)\s+(?:now|again)|"
    r"(?:problem|issue)\s+(?:solved|resolved)|berhasil\s+(?:login|masuk|membaik|diperbaiki))\b"
)
PAST = re.compile(r"\b(?:awal(?:nya)?|sempat|tadi(?:nya)?|dulu|used to|at first|initially|before)\b")
REPORT = re.compile(
    r"\b(?:menurut|katanya|tertulis|dikutip|kutipan|laporan|data menunjukkan|berdasarkan|"
    r"jadwal|mengumumkan|reported|according to|scheduled|information)\b"
)
VISIBLE_IRONY = re.compile(r"\b(?:yeah[,\s]+right|oh[,\s]+sure|ya[,\s]+kali)\b|(?:^|\s)/s(?=\s|$)")
EN_NEGATION = {"not", "never", "no", "without", "hardly", "neither"}
ALL_NEGATION = NEGATION | EN_NEGATION
CONTRACTION = re.compile(r"\b(?:aren|isn|wasn|weren|haven|hasn|hadn|don|doesn|didn|wouldn|can|won|couldn|shouldn)[’']t\b")
EN_WORDS = {
    "good": 3, "great": 4, "excellent": 4, "love": 4, "nice": 2, "smooth": 2,
    "helpful": 3, "happy": 3, "fixed": 2, "resolved": 3, "amazing": 4,
    "awesome": 4, "satisfied": 3, "affordable": 2, "reliable": 2, "recommend": 3,
    "awful": -4, "bad": -3, "terrible": -4, "slow": -2, "broken": -4,
    "hate": -4, "failed": -3, "error": -2, "crash": -3,
    "laggy": -3, "stuck": -3, "useless": -4, "disappointed": -4,
    "horrible": -4, "worst": -4, "overpriced": -3, "crashes": -3, "ignored": -3,
}


@dataclass(frozen=True)
class Row:
    text: str
    label: str
    source: str
    split: str
    group: str | None = None
    tags: tuple[str, ...] = ()


@dataclass(frozen=True)
class Recipe:
    name: str
    features: str
    neutral: float
    parameter: float
    web_weight: float = 0.0


def language_tokens(text):
    # Preserve negation when tokenization would split "wasn't" into two fragments.
    return normalized_words(CONTRACTION.sub(lambda m: m.group()[:-3] + " not", text))


def clause_words(text):
    tokens = language_tokens(text)
    output = []
    scope = 0
    for token in tokens:
        if not token[0].isalnum() or CONTRAST_SEARCH.fullmatch(token):
            scope = 0
        elif token in ALL_NEGATION:
            scope = 3
        elif scope:
            output.append("neg_" + token)
            scope -= 1
        output.append(token)
    return output


class ClauseEvidence(TransformerMixin, BaseEstimator):
    """Non-negative contrast, reporting, negation and recovery features."""

    def __init__(self, positive, negative):
        self.positive = positive
        self.negative = negative

    def fit(self, X, y=None):
        return self

    def clause_polarity(self, tokens):
        positive, negative, scope = 0.0, 0.0, 0
        for i, token in enumerate(tokens):
            if token in ALL_NEGATION:
                scope = 3
                continue
            if not token[0].isalnum():
                scope = 0
                continue
            next_token = " ".join(tokens[i:i + 2])
            score = (
                self.positive.get(next_token, self.positive.get(token, 0))
                + self.negative.get(next_token, self.negative.get(token, 0))
            ) or EN_WORDS.get(token, 0)
            score *= -1 if scope else 1
            positive += max(0, score)
            negative += max(0, -score)
            scope = max(0, scope - 1)
        length = max(1, len(tokens)) * 5
        return positive / length, negative / length

    def transform(self, X):
        out = []
        for text in X:
            clauses = [clause for clause in BOUNDARY.split(text) if clause.strip()] or [text]
            tokens = language_tokens(text)
            scores = [self.clause_polarity(language_tokens(clause)) for clause in clauses]
            first_pos, first_neg = scores[0]
            final_pos, final_neg = scores[-1]
            max_pos = max(pos for pos, _ in scores)
            max_neg = max(neg for _, neg in scores)
            contrast = bool(CONTRAST_SEARCH.search(text))
            past = bool(PAST.search(text))
            recovery = bool(RECOVERY.search(text))
            report = bool(REPORT.search(text))
            quoted = any(c in text for c in ('"', "“", "”", "«", "»"))
            out.append((
                first_pos, first_neg, final_pos, final_neg, max_pos, max_neg,
                max(0.0, first_pos - final_pos), max(0.0, final_neg - first_neg),
                first_pos * final_neg, first_neg * final_pos,
                float(contrast), float(past), float(recovery), float(past and recovery),
                float(report), float(quoted), float(report and quoted), float(bool(VISIBLE_IRONY.search(text))),
                min(sum(token in ALL_NEGATION for token in tokens), 4) / 4,
                min(len(clauses), 6) / 6, min(text.count("!"), 4) / 4, min(text.count("?"), 4) / 4,
                min(len(tokens), 50) / 50,
            ))
        return np.asarray(out, dtype=np.float32)


clause_words.__module__ = MODULE_NAME
ClauseEvidence.__module__ = MODULE_NAME


def make_features(key, version, lexicon):
    if version == "production":
        if key == "nb":
            return TfidfVectorizer(
                ngram_range=(1, 2), min_df=2, token_pattern=r"(?u)\b\w+\b", sublinear_tf=True,
            )
        return build_features(3, 0.8, 0.3, lexicon)

    word = TfidfVectorizer(
        tokenizer=clause_words, token_pattern=None, ngram_range=(1, 2 if key == "nb" else 3),
        min_df=2, sublinear_tf=True,
    )
    char = TfidfVectorizer(
        preprocessor=word_clean, analyzer="char_wb", ngram_range=(3, 5),
        min_df=3, max_features=45000, sublinear_tf=True,
    )
    if version == "production_with_clause_signals":
        return FeatureUnion(
            [
                ("production", build_features(3, 0.8, 0.3, lexicon)),
                ("scope", word),
                ("clause", ClauseEvidence(*lexicon)),
            ],
            transformer_weights={"production": 1.0, "scope": 0.18, "clause": 0.55},
        )
    return FeatureUnion(
        [("word", word), ("char", char), ("clause", ClauseEvidence(*lexicon))],
        transformer_weights={"word": 1.0, "char": 0.24 if key == "nb" else 0.78, "clause": 0.7},
    )


def read_web(paths, official_rows):
    """Prefer the held-out split across duplicate fingerprints and preserve group boundaries."""
    official_keys = {fingerprint(row.text) for row in official_rows}
    allowed: list[Row] = []
    denied: Counter[str] = Counter()
    for path in paths:
        with path.open(encoding="utf-8-sig") as handle:
            for line in handle:
                if not line.strip():
                    continue
                item = json.loads(line)
                label = item.get("label")
                source = item.get("source")
                split = item.get("split")
                body = item.get("text")
                if label not in CLASS_ORDER or not source or source in OFFICIAL or split not in SPLITS or not isinstance(body, str):
                    denied["invalid"] += 1
                    continue
                normalized = normalize_text(body)
                f = fingerprint(normalized)
                if not f or f in official_keys or len(normalized) > 2000:
                    denied["official_overlap_or_empty_or_too_long"] += 1
                    continue
                if split == "train" and (item.get("train_allowed") is False or item.get("purpose") == "holdout"):
                    denied["training_not_permitted"] += 1
                    continue
                group = item.get("group")
                tags = tuple(
                    name for name in ("code_switch", "slang", "ambivalent", "publisher_sarcasm")
                    if item.get(name) is True
                )
                allowed.append(Row(normalized, label, source, split, str(group) if group else None, tags))

    group_split = {}
    used: set[str] = set()
    result = []
    for split in reversed(SPLITS):
        for row in allowed:
            if row.split != split:
                continue
            key = (row.source, row.group)
            known = group_split.setdefault(key, row.split) if row.group else split
            fingerprint_key = fingerprint(row.text)
            if known != split:
                denied["group_overlap"] += 1
            elif fingerprint_key in used:
                denied["web_duplicate"] += 1
            else:
                result.append(row)
                used.add(fingerprint_key)
    return result, dict(denied)


def source_tables(rows, split):
    groups = defaultdict(list)
    for row in rows:
        if row.split == split:
            groups[row.source].append(row)
    return dict(groups)


def tagged_test_tables(rows):
    slices = defaultdict(list)
    for row in rows:
        if row.split == "test":
            for tag in row.tags:
                slices[f"{row.source}:{tag}"].append(row)
    return dict(slices)


def sample_weights(key, recipe, rows):
    source_counts = Counter(row.source for row in rows)
    label_counts = Counter((row.source, row.label) for row in rows)
    weights = []
    for row in rows:
        if row.source == "smSA":
            weight = 1.0
        elif row.source == "codeMixed":
            weight = 3.0 if key == "nb" else 4.0
        else:
            source_factor = min(1.0, 5500 / source_counts[row.source])
            class_factor = (source_counts[row.source] / (3 * label_counts[row.source, row.label])) ** 0.35
            weight = recipe.web_weight * source_factor * np.clip(class_factor, 0.6, 1.6)
        weights.append(weight * (recipe.neutral if row.label == "neutral" else 1.0))
    return np.asarray(weights)


def recipe_grid(key, has_web):
    parameter = 0.04 if key == "nb" else 0.25
    candidates = [
        Recipe("neutral_weight", "production", 1.32, parameter),
        Recipe("clause_signals", "bilingual_clauses", 1.17, parameter),
        Recipe("clause_neutral_weight", "bilingual_clauses", 1.38, parameter),
    ]
    if has_web:
        candidates.extend([
            Recipe("natural_web", "production", 1.12, parameter, 0.55),
            Recipe("natural_web_neutral", "production", 1.28, parameter, 0.8),
            Recipe("natural_web_clauses", "bilingual_clauses", 1.10, parameter, 0.55),
            Recipe("natural_web_clauses_neutral", "bilingual_clauses", 1.27, parameter, 0.8),
        ])
    return candidates


def model_estimator(key, parameter):
    return (
        MultinomialNB(alpha=parameter, fit_prior=True)
        if key == "nb" else LinearSVC(C=parameter, class_weight="balanced", max_iter=7000, random_state=SEED)
    )


def proxy_probabilities(key, estimator, matrix):
    if key == "nb":
        return estimator.predict_proba(matrix)
    margins = estimator.decision_function(matrix)
    weights = np.exp(margins - margins.max(axis=1, keepdims=True))
    return weights / weights.sum(axis=1, keepdims=True)


def prepared_texts(rows):
    texts = [row.text for row in rows]
    contexts = [read_context(body) for body in texts]
    return texts, [context.lexical_text for context in contexts], contexts


def adjusted_probabilities(predict, originals, translations, contexts):
    probabilities = np.array(predict(originals), dtype=float)
    index = [i for i, (a, b) in enumerate(zip(originals, translations, strict=True)) if a != b]
    if index:
        extra = predict([translations[i] for i in index])
        probabilities[index] = 0.55 * probabilities[index] + 0.45 * extra
    return np.asarray([context_adjustment(p, c) for p, c in zip(probabilities, contexts, strict=True)])


def report(rows, probabilities):
    classes = np.asarray(CLASS_ORDER)
    target = np.asarray([row.label for row in rows])
    top = probabilities.argmax(axis=1)
    metrics = summary(target, classes[top], probabilities)
    one_hot = target[:, None] == classes[None, :]
    confidence = probabilities[np.arange(len(rows)), top]
    hit = target == classes[top]
    gaps = np.sort(probabilities, axis=1)[:, -1] - np.sort(probabilities, axis=1)[:, -2]
    groups = np.minimum((10 * confidence).astype(int), 9)
    ece = 0.0
    for i in range(10):
        sel = groups == i
        if sel.any():
            ece += sel.mean() * abs(confidence[sel].mean() - hit[sel].mean())
    accepts = (confidence >= 0.63) & (gaps >= 0.15)
    metrics["confidence"] = {
        "brierMulticlass": float(np.square(probabilities - one_hot).sum(axis=1).mean()),
        "topLabelECE10": float(ece),
        "n": len(rows),
        "clearCaseThresholds": {"minTopScore": 0.63, "minGap": 0.15},
        "clearCaseCoverage": float(accepts.mean()),
        "clearCaseAccuracy": float(hit[accepts].mean()) if accepts.any() else None,
    }
    return metrics


def score_domains(predict, domains):
    output = {}
    for name, rows in domains.items():
        original, translated, contexts = prepared_texts(rows)
        output[name] = report(rows, adjusted_probabilities(predict, original, translated, contexts))
    return output


def selection_key(scores, baseline):
    # Predeclared validation objective. Both official domains gate the candidates.
    values = [scores[domain]["macroF1"] for domain in OFFICIAL]
    legal = all(scores[domain]["macroF1"] >= baseline[domain]["macroF1"] - VALIDATION_GUARD for domain in OFFICIAL)
    mean_original = float(np.mean(values))
    neutral = float(np.mean([scores[domain]["perClass"]["neutral"]["f1"] for domain in OFFICIAL]))
    web_sources = [score for domain, score in scores.items() if domain not in OFFICIAL and score["confidence"]["n"] >= 50]
    if web_sources:
        main = 0.65 * mean_original + 0.22 * float(np.mean([s["macroF1"] for s in web_sources])) + 0.13 * neutral
    else:
        main = 0.84 * mean_original + 0.16 * neutral
    return bool(legal), float(main)


def fit_calibrated_svm(recipe, rows, lexicon):
    texts = [row.text for row in rows]
    labels = [row.label for row in rows]
    source_label = [row.source + ":" + row.label for row in rows]
    source_counts = Counter(source_label)
    strata = [sl if source_counts[sl] >= 3 else lab for sl, lab in zip(source_label, labels, strict=True)]
    folds = StratifiedKFold(n_splits=3, shuffle=True, random_state=SEED)
    with config_context(enable_metadata_routing=True):
        estimator = model_estimator("svm", recipe.parameter).set_fit_request(sample_weight=True)
        pipeline = make_pipeline(make_features("svm", recipe.features, lexicon), estimator)
        pipeline = CalibratedClassifierCV(
            pipeline, method="sigmoid", cv=list(folds.split(texts, strata)), ensemble=False,
        )
        pipeline.fit(texts, labels, sample_weight=sample_weights("svm", recipe, rows))
    return pipeline


def candidate_train(key, baseline, train, validation, lexicon):
    baseline_validation = score_domains(baseline.predict_proba, validation)
    has_web = any(row.source not in OFFICIAL for row in train)
    batches = defaultdict(list)
    for recipe in recipe_grid(key, has_web):
        batches[recipe.features, bool(recipe.web_weight)].append(recipe)

    raw = []
    for (version, has_extra), recipes in batches.items():
        rows = train if has_extra else [row for row in train if row.source in OFFICIAL]
        x = [row.text for row in rows]
        y = [row.label for row in rows]
        extractor = make_features(key, version, lexicon)
        features = extractor.fit_transform(x)
        for recipe in recipes:
            classifier = model_estimator(key, recipe.parameter)
            weights = sample_weights(key, recipe, rows)
            classifier.fit(features, y, sample_weight=weights)
            proxy = lambda texts: proxy_probabilities(key, classifier, extractor.transform(texts))
            scores = score_domains(proxy, validation)
            pair = (recipe, selection_key(scores, baseline_validation), scores)
            raw.append(pair)
            print(f"VALIDATION {key:3s} {recipe.name:26s} {pair[1]}", flush=True)
    ranked = sorted(raw, key=lambda item: item[1], reverse=True)

    if key == "nb":
        chosen = ranked[0][0]
        rows = train if chosen.web_weight else [row for row in train if row.source in OFFICIAL]
        pipeline = make_pipeline(
            make_features(key, chosen.features, lexicon),
            model_estimator(key, chosen.parameter),
        )
        pipeline.fit([row.text for row in rows], [row.label for row in rows],
                     multinomialnb__sample_weight=sample_weights(key, chosen, rows))
        best = (chosen, selection_key(score_domains(pipeline.predict_proba, validation), baseline_validation), pipeline)
        exact = [(chosen.name, score_domains(pipeline.predict_proba, validation))]
    else:
        calibrated = []
        # Refit and sigmoid-calibrate each shortlisted estimator on training-only folds.
        for recipe, _, _ in ranked[:2]:
            rows = train if recipe.web_weight else [row for row in train if row.source in OFFICIAL]
            pipeline = fit_calibrated_svm(recipe, rows, lexicon)
            val = score_domains(pipeline.predict_proba, validation)
            score = selection_key(val, baseline_validation)
            print(f"CALIBRATED {key} {recipe.name} {score}", flush=True)
            calibrated.append((recipe, score, pipeline, val))
        best = max(calibrated, key=lambda item: item[1])[:3]
        exact = [(recipe.name, val) for recipe, _, _, val in calibrated]
    recipe, rank, model = best
    print(f"LOCKED {key} {recipe.name} {rank}", flush=True)
    return recipe, rank, model, {
        "baseline": baseline_validation,
        "screened": [{"recipe": asdict(r), "objective": rank[1], "guardPassed": rank[0], "scores": v} for r, rank, v in raw],
        "finalists": {name: scores for name, scores in exact},
    }


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


ALTERNATE_RECIPE = Recipe("natural_web_clause_addon", "production_with_clause_signals", 1.28, 0.25, 0.8)


def alternate_fit(args, train, lexicon):
    if not any(row.source not in OFFICIAL for row in train):
        raise ValueError("The alternate needs the frozen web training split.")
    with threadpool_limits(args.threads):
        model = fit_calibrated_svm(ALTERNATE_RECIPE, train, lexicon)
    joblib.dump(model, args.out / "svm.joblib", compress=3)
    write_json(args.out / "alternate_fit.json", {
        "recipe": asdict(ALTERNATE_RECIPE),
        "trainCounts": dict(Counter(row.source for row in train)),
        "devAndTestUsedInFit": False,
    })


def alternate_select(args, rows, validation, baseline):
    if not args.incumbent or not args.dev_source:
        raise ValueError("Alternate selection needs --incumbent and --dev-source.")
    dev_sources = set(args.dev_source)
    if not dev_sources.issubset(validation) or any(
        row.source in dev_sources and row.split != "validation" for row in rows
    ):
        raise ValueError("Publisher-dev source must be validation-only.")
    dev_rows = [row for name in sorted(dev_sources) for row in validation[name]]
    if len(dev_rows) < 40 or set(row.label for row in dev_rows) != set(CLASS_ORDER):
        raise ValueError("Publisher-dev set needs enough resolved rows and all sentiment labels.")
    dev_name = "publisher_polarity_dev"
    validation = {name: part for name, part in validation.items() if name not in dev_sources}
    validation[dev_name] = dev_rows
    focal = [
        row for row in dev_rows if row.label == "negative" and "publisher_sarcasm" in row.tags
    ]
    if focal:
        domains = {**validation, dev_name + ":sarcasticNegative": focal}
    else:
        domains = validation
    incumbent = joblib.load(args.incumbent / "svm.joblib")
    alternative = joblib.load(args.alternate_select / "svm.joblib")
    with threadpool_limits(args.threads):
        base_scores = score_domains(baseline.predict_proba, validation)
        current_scores = score_domains(incumbent.predict_proba, domains)
        next_scores = score_domains(alternative.predict_proba, domains)
    current_rank = selection_key({name: current_scores[name] for name in validation}, base_scores)
    next_rank = selection_key({name: next_scores[name] for name in validation}, base_scores)
    dev_gain = next_scores[dev_name]["macroF1"] - current_scores[dev_name]["macroF1"]
    key = dev_name + ":sarcasticNegative"
    sarcasm_gain = next_scores[key]["accuracy"] - current_scores[key]["accuracy"] if focal else None
    chosen = next_rank[0] and next_rank[1] >= current_rank[1] - VALIDATION_GUARD and dev_gain >= 0.01 and (
        sarcasm_gain is None or sarcasm_gain >= 0
    )
    write_json(args.out / "alternate_selection.json", {
        "recipe": asdict(ALTERNATE_RECIPE),
        "selectionUsesTestScores": False,
        "publisherDev": {name: sum(row.source == name for row in dev_rows) for name in sorted(dev_sources)},
        "validationOnly": {"archived": base_scores, "naturalWebIncumbent": current_scores, "alternate": next_scores},
        "publisherDevGainMacroF1": dev_gain,
        "publisherDevSarcasticNegativeGain": sarcasm_gain,
        "officialValidationGuardPassed": next_rank[0],
        "incumbentValidationObjective": current_rank[1],
        "alternateValidationObjective": next_rank[1],
        "pickAlternate": chosen,
    })
    print(f"Alternate selected on validation: {chosen}; publisher-dev gain {dev_gain:+.4f}; focal gain {sarcasm_gain}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--mixed-archive", type=Path, required=True)
    parser.add_argument("--lexicon-cache", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--baseline", type=Path, default=ARTIFACTS)
    parser.add_argument("--evaluate-from", type=Path, help="Score official and tagged tests from already locked weights")
    parser.add_argument("--alternate-fit", action="store_true", help="Fit the predefined SVM clause addon without scoring")
    parser.add_argument("--alternate-select", type=Path, help="Select the addon using publisher or official validation only")
    parser.add_argument("--incumbent", type=Path)
    parser.add_argument("--dev-source", action="append", default=[])
    parser.add_argument("--web-jsonl", type=Path, action="append", default=[])
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--threads", type=int, choices=(1, 2, 3), default=2)
    args = parser.parse_args()
    if args.out.resolve() == ARTIFACTS.resolve() or args.out.resolve() == args.baseline.resolve():
        raise ValueError("Candidate output must differ from the deployed and baseline artifacts.")
    args.cache.mkdir(parents=True, exist_ok=True)
    args.out.mkdir(parents=True, exist_ok=True)
    smsa, hashes, overlap = prepare_splits(args.cache, args.download)
    if not args.mixed_archive.is_file():
        if not args.download:
            raise FileNotFoundError(args.mixed_archive)
        fetch_archive(args.mixed_archive)
    mixed = load_mixed_splits(args.mixed_archive, smsa)
    original = [
        Row(text, label, source, split)
        for source, parts in zip(OFFICIAL, (smsa, mixed), strict=True)
        for split, examples in parts.items() for text, label in examples
    ]
    web, rejected = read_web(args.web_jsonl, original)
    rows = original + web
    train = [row for row in rows if row.split == "train"]
    validation = source_tables(rows, "validation")
    baseline = {key: joblib.load(args.baseline / f"{key}.joblib") for key in MODEL_NAMES}
    if args.alternate_select is not None:
        alternate_select(args, rows, validation, baseline["svm"])
        return
    if args.alternate_fit:
        alternate_fit(args, train, load_inset(args.lexicon_cache or args.cache, args.download))
        return
    if args.evaluate_from is not None:
        domains = {**source_tables(rows, "test"), **tagged_test_tables(rows)}
        scores = {}
        with threadpool_limits(args.threads):
            for key, old in baseline.items():
                current = joblib.load(args.evaluate_from / f"{key}.joblib")
                scores[key] = {
                    "baseline": score_domains(old.predict_proba, domains),
                    "locked": score_domains(current.predict_proba, domains),
                }
        write_json(args.out / "locked_test_slices.json", scores)
        return
    lexicon = load_inset(args.lexicon_cache or args.cache, args.download)
    print(f"Dataset: {Counter((row.source, row.split) for row in rows)}", flush=True)
    winners = {}
    with threadpool_limits(args.threads):
        for key, old in baseline.items():
            winners[key] = candidate_train(key, old, train, validation, lexicon)
        # No test scoring before both model recipes have been locked.
        test = source_tables(rows, "test")
        report_data = {
            "datasetCounts": {split: {name: len(values) for name, values in source_tables(rows, split).items()} for split in SPLITS},
            "webRejected": rejected,
            "officialSmSASha256": hashes,
            "officialNormalizedOverlap": overlap,
            "webInputs": {str(path): hashlib.sha256(path.read_bytes()).hexdigest() for path in args.web_jsonl},
            "selection": {
                "seed": SEED,
                "validationGuardMacroF1": VALIDATION_GUARD,
                "testReleaseGuardMacroF1": TEST_GUARD,
                "key": "Macro-F1 of the two official validation sets and eligible new validation sources, with neutral F1; official penalties gated.",
                "testRole": "Release guard only. Rejected candidates never replace a baseline based on the test ranking.",
            },
            "models": {},
        }
        with TemporaryDirectory(dir=args.out) as temporary:
            staging = Path(temporary)
            metadata = json.loads((args.baseline / "metadata.json").read_text(encoding="utf-8"))
            for key, (recipe, rank, model, details) in winners.items():
                candidate_test = score_domains(model.predict_proba, test)
                baseline_test = score_domains(baseline[key].predict_proba, test)
                qualifies = rank[0] and all(
                    candidate_test[domain]["macroF1"] >= baseline_test[domain]["macroF1"] - TEST_GUARD
                    for domain in OFFICIAL
                )
                val = details["finalists"][recipe.name]
                improves = rank[1] > selection_key(details["baseline"], details["baseline"])[1]
                release = qualifies and improves
                report_data["models"][key] = {
                    "recipe": asdict(recipe), "validationRank": list(rank), "releaseRecommended": release,
                    "baselineTest": baseline_test, "candidateTest": candidate_test, "validation": details,
                }
                # The output directory contains candidates even when they fail the release gate.
                joblib.dump(model, staging / f"{key}.joblib", compress=3)
                write_json(staging / f"{key}_metrics.json", {
                    "name": MODEL_NAMES[key], "parameters": asdict(recipe),
                    "validation": val["smSA"], "validationCodeMixed": val["codeMixed"],
                    "test": candidate_test["smSA"], "testCodeMixed": candidate_test["codeMixed"],
                })
                print(f"TEST {key} baseline → candidate: " +
                      ", ".join(f"{name} {baseline_test[name]['macroF1']:.4f} → {score['macroF1']:.4f}"
                                for name, score in candidate_test.items()) + f"; release={release}", flush=True)
            write_json(staging / "metadata.json", metadata)
            write_json(staging / "upgrade_report.json", report_data)
            for file in staging.iterdir():
                file.replace(args.out / file.name)
    print(args.out / "upgrade_report.json")


if __name__ == "__main__":
    main()
