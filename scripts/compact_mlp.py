"""Export the existing MLP with only the fitted state needed for inference."""

import hashlib
import json
from pathlib import Path
from uuid import uuid4

import joblib
from sklearn.neural_network import MLPClassifier
from sklearn.utils.validation import check_is_fitted


ARTIFACTS = Path(__file__).resolve().parents[1] / "ml" / "sentiment" / "artifacts"
SOURCE_NAME = "mlp.joblib"
OUTPUT_NAME = "mlp-inference.joblib"
MANIFEST_NAME = "mlp-inference-manifest.json"


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    source = ARTIFACTS / SOURCE_NAME
    source_hash = sha256(source)
    pipeline = joblib.load(source)
    classifier = pipeline.named_steps["mlpclassifier"]
    if type(classifier) is not MLPClassifier:
        raise TypeError("Expected the released sklearn MLPClassifier pipeline")
    check_is_fitted(classifier, ["coefs_", "intercepts_"])
    # Prediction reads the fitted weights, never the optimizer or training snapshots.
    for name in ("_best_coefs", "_best_intercepts", "_optimizer"):
        classifier.__dict__.pop(name, None)

    prefix = f".compact-{uuid4().hex}"
    output = ARTIFACTS / f"{prefix}.joblib"
    manifest_path = ARTIFACTS / f"{prefix}.json"
    try:
        joblib.dump(pipeline, output, compress=3)
        manifest = {"sourceSha256": source_hash, "inferenceSha256": sha256(output)}
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        print(f"MLP inference artifact: {source.stat().st_size:,} to {output.stat().st_size:,} bytes")
        output.replace(ARTIFACTS / OUTPUT_NAME)
        manifest_path.replace(ARTIFACTS / MANIFEST_NAME)
    finally:
        output.unlink(missing_ok=True)
        manifest_path.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
