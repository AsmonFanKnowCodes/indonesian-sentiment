"""Feature extraction for the two original sentiment classifiers."""

import csv
from urllib.request import Request, urlopen

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import FeatureUnion, make_pipeline
from sklearn.preprocessing import MinMaxScaler

from .sparse_features import LexiconStats, word_clean, word_negation


INSET_REVISION = "9cb9d2971c575d64f4f0ed13c35048095f072a5b"
INSET = f"https://raw.githubusercontent.com/fajri91/InSet/{INSET_REVISION}"


def load_inset(cache, download):
    weights = []
    for name in ("positive.tsv", "negative.tsv"):
        path = cache / name
        if not path.is_file():
            if not download:
                raise FileNotFoundError(f"{path} missing. Use --download to fetch InSet.")
            request = Request(f"{INSET}/{name}", headers={"User-Agent": "Local sentiment training"})
            with urlopen(request, timeout=30) as response:
                path.write_bytes(response.read())
        with path.open(encoding="utf-8", newline="") as stream:
            weights.append({row["word"]: int(row["weight"]) for row in csv.DictReader(stream, delimiter="\t")})
    return tuple(weights)


def build_features(word_order, char_weight, lexicon_weight, lexicon):
    word = TfidfVectorizer(
        tokenizer=word_negation, token_pattern=None, ngram_range=(1, word_order),
        min_df=2, sublinear_tf=True,
    )
    char = TfidfVectorizer(
        preprocessor=word_clean, analyzer="char_wb", ngram_range=(3, 5),
        min_df=3, max_features=45000, sublinear_tf=True,
    )
    parts = [("word", word), ("char", char)]
    weights = {"word": 1.0, "char": char_weight}
    if lexicon_weight > 0:
        parts.append(("inset", make_pipeline(LexiconStats(*lexicon), MinMaxScaler(clip=True))))
        weights["inset"] = lexicon_weight
    return FeatureUnion(parts, transformer_weights=weights)
