import functools
import re

import numpy as np
from sklearn.base import BaseEstimator, TransformerMixin

TOKEN_RE = re.compile(r"\w+|[.!?,;:]+|[^\x00-\x7f\s]", re.UNICODE)
URL_RE = re.compile(r"\b(?:https?://|www\.)\S+")
REPEATED_RE = re.compile(r"([^\W\d_])\1{2,}", re.UNICODE)
NEGATION = {"tidak", "bukan", "tanpa", "belum", "kurang", "jangan", "enggan", "tak"}
SLANG = {
    "ga":"tidak", "gak":"tidak", "gk":"tidak", "ngga":"tidak", "nggak":"tidak", "ngak":"tidak",
    "enggak":"tidak", "engga":"tidak", "tdk":"tidak", "gag":"tidak", "kagak":"tidak",
    "bgt":"banget", "banged":"banget", "bangett":"banget", "bgtt":"banget",
    "yg":"yang", "dgn":"dengan", "sm":"sama", "udh":"sudah", "udah":"sudah",
    "blm":"belum", "jg":"juga", "bs":"bisa", "trs":"terus", "tp":"tapi", "tpi":"tapi",
    "sy":"saya", "gw":"saya", "gue":"saya", "gua":"saya", "ane":"saya",
    "lu":"kamu", "loe":"kamu", "lo":"kamu", "kalian":"kamu",
    "krn":"karena", "karna":"karena", "klo":"kalau", "kalo":"kalau", "kl":"kalau",
    "aja":"saja", "aj":"saja", "mnrt":"menurut", "menurt":"menurut", "sdh":"sudah",
    "lg":"lagi", "makasih":"terima kasih", "thx":"terima kasih", "thanks":"terima kasih",
    "pgn":"ingin", "pengen":"ingin", "kluar":"keluar", "gimana":"bagaimana",
}

@functools.lru_cache(maxsize=256)
def normalized_words(text):
    text = URL_RE.sub(" urltoken ", text)
    text = re.sub(r"(?<!\w)@\w+", " usertoken ", text)
    text = REPEATED_RE.sub(r"\1\1", text)
    tokens = []
    for token in TOKEN_RE.findall(text):
        if token.isdecimal():
            tokens.append("numtoken")
        else:
            tokens.extend(SLANG.get(token, token).split())
    return tuple(tokens)


def word_clean(text):
    return " ".join(normalized_words(text))


def word_negation(text):
    tokens = normalized_words(text)
    features = []
    scope = 0
    for token in tokens:
        if token and not token[0].isalnum():
            scope = 0
        elif token in {"tapi", "tetapi", "namun", "melainkan", "malah"}:
            scope = 0
        elif token in NEGATION:
            scope = 3
        elif scope:
            features.append("neg_" + token)
            scope -= 1
        features.append(token)
    return features


class LexiconStats(TransformerMixin, BaseEstimator):
    def __init__(self, positive, negative):
        self.positive = positive
        self.negative = negative

    def fit(self, X, y=None):
        return self

    def transform(self, X):
        return np.asarray([self._text(text) for text in X], dtype=np.float32)

    def _text(self, text):
        tokens = normalized_words(text)
        score = []
        plain = []
        found = []
        scope = 0
        for index, token in enumerate(tokens):
            if (token and not token[0].isalnum()) or token in {"tapi", "tetapi", "namun", "melainkan", "malah"}:
                scope = 0
            elif token in NEGATION:
                scope = 3
                continue
            phrase = " ".join(tokens[index:index + 2])
            p = self.positive.get(phrase, self.positive.get(token, 0))
            n = self.negative.get(phrase, self.negative.get(token, 0))
            value = p + n
            if value:
                plain.append(value)
                score.append(-value if scope else value)
                found.append(index)
            scope = max(0, scope - 1)
        positive = [s for s in score if s > 0]
        negative = [s for s in score if s < 0]
        n = max(1, len(tokens))
        return [
            np.log1p(n), text.count("!"), text.count("?"), text.count(":"), text.count("@"),
            sum(t == "numtoken" for t in tokens) / n, sum(t in NEGATION for t in tokens)/n,
            np.log1p(len(positive)), np.log1p(len(negative)), len(score)/n,
            sum(positive)/n, sum(negative)/n, sum(plain)/n, sum(score)/n, max([0, *score]), min([0, *score]),
            int(not positive), int(not negative), (found[-1] / n if found else 0),
        ]
