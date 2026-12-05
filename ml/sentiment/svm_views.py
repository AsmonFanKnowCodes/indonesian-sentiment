"""Optional spelling and clause views for the fitted Linear SVM."""

import re

import numpy as np


SPELLING = {
    "antri": "antre", "apk": "aplikasi", "bgs": "bagus", "bnyk": "banyak",
    "bsa": "bisa", "cepet": "cepat", "dpt": "dapat", "enakk": "enak",
    "gmn": "bagaimana", "gmna": "bagaimana", "jgn": "jangan", "kpn": "kapan",
    "krg": "kurang", "lemot": "lambat", "lumyn": "lumayan", "males": "malas",
    "mantul": "mantap", "msk": "masuk", "ngaret": "terlambat", "ngikut": "ikut",
    "nggaak": "tidak", "nggk": "tidak", "ngga": "tidak", "nggak": "tidak",
    "ngilang": "hilang", "ngirim": "kirim", "ngulang": "ulang",
    "nunggu": "menunggu", "org": "orang", "pdhl": "padahal", "parahh": "parah",
    "respon": "respons", "sbnrnya": "sebenarnya", "semogaa": "semoga",
    "sllu": "selalu", "tdk": "tidak", "udh": "sudah",
}
SPELLING.update({token: token for token in ("bagus", "baik", "berat", "buruk", "enak", "hebat", "jelek",
                                           "keren", "lancar", "lambat", "mahal", "mantap", "murah",
                                           "parah", "puas", "rapi", "rusak", "sepakat", "suka")})
REPEATED = re.compile(r"([^\W\d_])\1+", re.IGNORECASE)
TOKEN = re.compile(r"[^\W\d_]+")
STRONG_PIVOT = re.compile(r"(?:[.!?;][ ]*|\b)(?:tapi|tetapi|namun|padahal|however|but)\b[,: ]+")
QUESTION = re.compile(
    r"^(?:(?:permisi|halo|kak)[!, ]+)?"
    r"(?:kapan|berapa|dimana|di mana|dari mana|apakah ada|apa ada|ada yang tahu)\b"
)


def spelling_view(text):
    def replace(match):
        token = match.group()
        reduced = REPEATED.sub(r"\1", token)
        return SPELLING.get(token, SPELLING.get(reduced, token))

    return TOKEN.sub(replace, text)


def clause_view(text):
    matches = list(STRONG_PIVOT.finditer(text))
    if not matches:
        return text
    pivot = matches[-1]
    tail = text[pivot.end():].strip(" .,;!")
    if pivot.start() and "?" not in tail and len(TOKEN.findall(tail)) >= 3:
        return tail
    return text


def mix_view(scores, view, changed, weight, minimum_confidence):
    if not weight:
        return scores
    selected = changed & (view.max(axis=1) >= minimum_confidence)
    out = scores.copy()
    out[selected] = (1 - weight) * scores[selected] + weight * view[selected]
    return out


def adjust_views(base, spelling, clause, spelling_changed, clause_changed, questions, parameters):
    spell_weight, clause_weight, question_boost, minimum_confidence = parameters
    scores = mix_view(base, spelling, spelling_changed, spell_weight, 0.0)
    scores = mix_view(scores, clause, clause_changed, clause_weight, minimum_confidence)
    if question_boost:
        scores = scores.copy()
        scores[questions, 1] *= question_boost
        scores /= scores.sum(axis=1, keepdims=True)
    return scores


class LinearSVMViews:
    """Blend scores from views using one fitted Linear SVM and its calibration."""

    def __init__(self, svm, parameters):
        self.svm = svm
        self.parameters = parameters

    @property
    def classes_(self):
        return self.svm.classes_

    def predict_proba(self, texts):
        values = list(texts)
        spell_weight, clause_weight, question_boost, _ = self.parameters
        spelling = [spelling_view(text) for text in values] if spell_weight else values
        clauses = [clause_view(text) for text in values] if clause_weight else values
        candidates = list(dict.fromkeys(values + spelling + clauses))
        keys = {text: index for index, text in enumerate(candidates)}
        base = self.svm.predict_proba(candidates)
        return adjust_views(
            base[[keys[text] for text in values]],
            base[[keys[text] for text in spelling]],
            base[[keys[text] for text in clauses]],
            np.asarray([before != after for before, after in zip(values, spelling, strict=True)]),
            np.asarray([before != after for before, after in zip(values, clauses, strict=True)]),
            np.asarray([bool(QUESTION.match(text)) and "?" in text for text in values]),
            self.parameters,
        )


def short_text_weights(texts):
    lengths = np.asarray([len(TOKEN.findall(text)) for text in texts])
    return np.clip((12 - lengths) / 10, 0, 1)


def adjust_length(probabilities, short_weights, parameters):
    global_shift, short_shift = parameters
    shift = np.asarray(global_shift) + short_weights[:, None] * np.asarray(short_shift)
    scores = probabilities * np.exp(shift)
    return scores / scores.sum(axis=1, keepdims=True)


class LengthCalibratedSVM:
    """Adjust class probability calibration smoothly for very short inputs."""

    def __init__(self, svm, parameters):
        self.svm = svm
        self.parameters = parameters

    @property
    def classes_(self):
        return self.svm.classes_

    def predict_proba(self, texts):
        values = list(texts)
        return adjust_length(self.svm.predict_proba(values), short_text_weights(values), self.parameters)
