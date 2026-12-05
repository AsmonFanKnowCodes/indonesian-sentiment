"""Local lexical normalization and contextual cues for mixed-language feedback."""

from dataclasses import dataclass
import re

import numpy as np


PHRASES = {
    "not worth it": "tidak sepadan", "waste of money": "buang buang uang",
    "waste of time": "buang buang waktu", "doesn't work": "tidak berfungsi",
    "does not work": "tidak berfungsi", "not working": "tidak berfungsi",
    "can't log in": "tidak bisa masuk", "can't login": "tidak bisa masuk",
    "won't open": "tidak bisa dibuka", "won't load": "tidak bisa dimuat",
    "doesn't load": "tidak bisa dimuat", "not impressed": "tidak terkesan",
    "not bad": "tidak buruk", "not good": "tidak bagus",
    "took forever": "sangat lama", "super slow": "sangat lambat",
    "super helpful": "sangat membantu", "so helpful": "sangat membantu",
    "love it": "sangat suka", "works fine": "berfungsi dengan baik",
    "as expected": "sesuai harapan", "on time": "tepat waktu",
    "user friendly": "mudah digunakan", "easy to use": "mudah digunakan",
    "highly recommend": "sangat merekomendasikan", "well done": "bagus sekali",
    "customer service": "layanan pelanggan", "five stars": "bintang lima",
    "selambat siput": "sangat lambat", "as slow as a snail": "sangat lambat",
    "bikin naik pitam": "membuat sangat marah", "naik darah": "marah",
    "darah mendidih": "sangat marah", "makan hati": "sangat kecewa",
    "besar kepala": "sombong", "angkat topi": "sangat menghargai",
    "angkat jempol": "sangat menghargai", "berat di ongkir": "ongkir mahal",
    "worth it": "sepadan", "overpriced": "terlalu mahal", "affordable": "terjangkau",
    "awful": "sangat buruk", "terrible": "sangat buruk", "horrible": "sangat buruk",
    "worst": "terburuk", "bad": "buruk", "poor": "buruk", "rude": "kasar",
    "disappointed": "kecewa", "disappointing": "mengecewakan",
    "broken": "rusak", "unusable": "tidak bisa dipakai",
    "crashes": "gagal berfungsi", "crashed": "gagal berfungsi", "crash": "gagal berfungsi",
    "freezes": "macet", "froze": "macet", "laggy": "lambat", "stuck": "macet",
    "unresponsive": "tidak responsif", "slow": "lambat", "annoying": "menyebalkan",
    "confusing": "membingungkan", "ignored": "diabaikan",
    "cancelled": "dibatalkan", "canceled": "dibatalkan", "useless": "percuma",
    "great": "bagus", "excellent": "sangat bagus", "fantastic": "sangat bagus",
    "amazing": "luar biasa", "awesome": "luar biasa", "helpful": "membantu",
    "friendly": "ramah", "reliable": "andal", "fast": "cepat",
    "smooth": "lancar", "responsive": "responsif", "satisfied": "puas",
    "recommend": "merekomendasikan", "refund": "pengembalian dana",
    "delivery": "pengiriman", "shipped": "dikirim", "arrived": "tiba",
    "received": "diterima", "support": "dukungan", "feature": "fitur",
    "update": "pembaruan", "checkout": "pembayaran",
}

FIGURATIVE = re.compile(
    r"\b(?:selambat siput|slow as a snail|naik pitam|naik darah|darah mendidih|"
    r"makan hati|besar kepala|angkat topi|angkat jempol|ibarat|bagaikan)\b"
)
LEXICAL = re.compile(
    r"(?<!\w)(?:" + "|".join(re.escape(key) for key in sorted(PHRASES, key=len, reverse=True)) + r")(?!\w)"
)
IRONIC_MARKER = re.compile(
    r"(?:^|[^\w/])/s(?:\s|[.!?]|$)|\b(?:yeah[\s,]+right|oh[\s,]+sure|ya[\s,]+kali)\b"
)
PRAISE_THEN_EVENT = re.compile(
    r"^(?:(?:oh|wah|wow|wih|oke|well)[\s,]+)?"
    r"(?:(?:layanan(?:nya)?|pelayanan(?:nya)?|servis(?:nya)?|support(?:nya)?|the service)"
    r"\s+(?:(?:memang|is|was)\s+)?)?"
    r"[\"“]?(?:(?:hebat|bagus|keren|mantap|top|jago|profesional|efisien)(?: banget| sekali)?|"
    r"(?:cepat|cepet|gercep)(?: banget| sekali)?(?: (?:balas|bales|jawab|respons|respon)nya)?|"
    r"(?:super )?(?:fast|quick) (?:reply|response)|"
    r"luar biasa(?: (?:efisien|cepat|praktis|jelas|profesional|bagus))?|"
    r"terima kasih(?: sudah (?:transparan|membantu|menjelaskan|mempermudah))?|"
    r"(?:great|nice|excellent|fast|premium)(?: job| service| support)?|fantastic|amazing|"
    r"exactly what i (?:needed|wanted)|just what i (?:needed|wanted)|"
    r"thanks(?: for (?:the (?:help|update|support)|being so (?:helpful|transparent)))?|"
    r"well done|bintang lima|lima bintang|five stars)[\"”]?(?:[\s,]+(?:ya|nih|dong))?"
    r"\s*[!,:;.?\u2014\u2013]\s*(?P<event>.+)"
)
REPORTED_PRAISE = re.compile(
    r"^(?:katanya|supposedly|dibilang|konon)\b.{0,70}"
    r"\b(?:hebat|bagus|keren|mantap|profesional|bintang lima|cepat|fast|excellent|premium)\b"
)
NEUTRAL_REPORT = re.compile(
    r"^(?:kutipan|contoh kalimat|transkrip|judul|menurut laporan|"
    r"(?:dia|mereka|petugas|admin|pelanggan|penulis) (?:bilang|mengatakan|menulis))\b"
)
DELAYED_REPLY = re.compile(
    r"\b(?:(?:baru|akhirnya) di(?:jawab|balas|bales|respons|respon|tanggapi) (?:setelah )?"
    r"|di(?:jawab|balas|bales|respons|respon|tanggapi) setelah )"
    r"(?:(?:nunggu|menunggu) )?(?:sehari|seminggu|"
    r"(?:[1-9]\d*|satu|dua|tiga|empat|lima|enam|tujuh|beberapa) (?:hari|minggu|bulan))\b"
    r"|\b(?:answered|replied|responded) (?:after )?"
    r"(?:[1-9]\d*|one|two|three|four|five|a few|several) (?:days?|weeks?)"
    r"(?: later)?\b"
)
REPLY_WAS_QUICK = re.compile(
    r"\b(?:lebih (?:cepat|cepet) dari (?:perkiraan|biasanya)|lebih awal dari jadwal|"
    r"faster than (?:expected|usual)|ahead of schedule)\b"
)
EXPECTATION_REVERSAL = re.compile(
    r"^(?:(?:gue|gw|gua|aku|saya) (?:kira|kirain|pikir)|kukira|kirain|"
    r"i (?:thought|expected|assumed))\s+[^.!?]{1,120}?"
    r"(?:[,.;!\s]+|[,.;!]+\s*(?:eh|oh|wah|wow|well)[,\s]+)"
    r"(?:ternyata|turns out(?: that)?)\b[,:\s]+(?P<actual>.+)"
)
ADVERSE_EVENT = re.compile(
    r"\b(?:dibatalkan|dibatalin|dicancel|di-cancel|ke-cancel|batal total|rusak|crash(?:es|ed|ing)?|freez(?:es|ing)|froze|"
    r"error terus|gagal(?: terus| login| masuk| berfungsi| dibuka)?|dibentak|ditipu|"
    r"hangus|diabaikan|diblokir|dilempar|hilang|telat|terlambat|wrong item|"
    r"(?:(?:ke-|di-?)?reset|restarted) sendiri|reset without warning|"
    r"ulang dari awal|mulai dari nol lagi|lost (?:all |my )?(?:data|progress|work)\b|"
    r"(?:disuruh|harus) (?:tetap )?(?:bolak-balik|bolak balik|balik lagi|ulang lagi)|"
    r"bolak[- ]balik (?:[2-9]|\d\d+|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|berkali)[\w-]* kali|"
    r"(?:lari|run) (?:satu |dua |tiga |a )?marat(?:on|hon)\b.{0,35}\b(?:kantor|loket|meja)|"
    r"(?:biaya|tagihan|potongan) (?:tambahan|tersembunyi)(?:nya)?\b.{0,35}\b(?:baru|muncul|masuk|ditagih)|"
    r"(?:baru|mendadak) (?:muncul |ketahuan |ditagih )?(?:biaya|tagihan|potongan)|hidden (?:fees?|charges?)|"
    r"nggak (?:datang|sampai|bisa|dibalas)|gak (?:datang|sampai|bisa|dibalas)|"
    r"tidak (?:datang|sampai|bisa|berfungsi|dibalas|laku|jalan)|"
    r"belum (?:tiba|datang|sampai|dibalas|masuk|dikirim)|"
    r"no (?:reply|response|delivery|update)|never (?:arrived|worked|responded)|"
    r"not (?:delivered|working)|doesn't work|still (?:waiting|broken)|"
    r"(?:nunggu|menunggu|antre|antri|wait(?:ed|ing)?|took)\s+(?:selama |for )?"
    r"(?:[2-9]|\d\d+|dua|tiga|empat|lima|enam|seven|eight|two|three|four|five|six)"
    r"\s+(?:jam|hours?|hari|days?)|"
    r"menunggu (?:berjam-jam|sampai)|nunggu (?:berjam-jam|sampai)|"
    r"lambat sekali|sangat lambat|memalukan|"
    r"cancelled|canceled)\b"
)
BALANCED_OPEN = re.compile(r"^(?:tapi|tetapi|namun|meski|although|but|however)\b")
NEGATED_EVENT = re.compile(
    r"\b(?:tidak|tak|bukan|nggak|ngga|gak|ga|enggak|tanpa|not|never|no|"
    r"wasn't|isn't|weren't|didn't|doesn't|don't|won't|hasn't|haven't)"
    r"(?:\s+(?:pernah|lagi|jadi|benar-benar|really|even|actually|yet|get|been|be)){0,2}\s*$"
)
PAST_ISSUE = re.compile(r"\b(?:sempat|awalnya|tadinya|used to|earlier)\b")
CLAUSE_END = re.compile(r"[.!?;,:\u2014\u2013]|\b(?:tapi|tetapi|namun|walau|meski|although|but|however)\b")
RECOVERY = re.compile(
    r"\b(?:akhirnya (?:beres|lancar|berfungsi|sampai|berhasil)|"
    r"sudah (?:diperbaiki|berfungsi|beres|selesai|normal|sampai)|"
    r"(?:sekarang|kini) (?:sudah )?(?:normal|berfungsi|lancar|beres)|"
    r"berhasil diperbaiki|works (?:now|again)|fixed (?:it|now)|"
    r"(?:issue|problem) (?:is |was |has been )?resolved)\b"
)

# A clipped taunt needs both a target and a put-down. Full matching keeps
# descriptions of housing, quoted speech and negated insults out of this cue.
ADDRESSEE = r"(?:lu|lo|loe|elo|elu|kau|kaw|kw|kamu|ente|anda)"
RELATIVE = rf"(?:bapak|bokap|ayah|ibu|nyokap|emak|mak|mama|papa|keluarga)(?:mu| {ADDRESSEE})"
PUT_DOWN = r"(?:goblok|goblog|tolol|bego|bodoh|idiot|dungu|pecundang|otak udang|sampah masyarakat)"
DIRECT_TAUNT = re.compile(
    rf"(?:(?:woi|woy|oi|hey|hei|(?:wk){{2,}}k?|haha+) )?"
    rf"(?:{RELATIVE} (?:(?:tuh|itu) )?rumah(?:nya|nye)? kardus"
    rf"|(?:{ADDRESSEE}|{RELATIVE}) (?:(?:tuh|itu|emang|memang|dasar) )?{PUT_DOWN}"
    rf"|(?:dasar )?{PUT_DOWN} (?:(?:banget|amat) )?{ADDRESSEE}"
    rf"|otak(?:mu| {ADDRESSEE}) (?:kosong|udang)"
    rf"|dasar {PUT_DOWN}"
    rf"|you(?:'re| are) (?:(?:a|an) )?(?:idiot|loser|moron))"
    rf"(?: (?:banget|amat|sih|dah|deh|dong|gan|bro|(?:wk){{2,}}k?|haha+))*"
)
DENIED_INSULT = re.compile(
    rf"^(?:{ADDRESSEE}|{RELATIVE}) (?:bukan|tidak|nggak|gak|ga|enggak) (?:orang )?{PUT_DOWN}"
    rf"\s*[,.;!]\s*(?P<actual>\w.+)$"
)

# The same descriptor can occur in an ordinary question or in a taunting
# address. Restrict this reading to the complete construction.
IDENTITY_TERM = (
    r"(?:gay|lesbian|biseksual|bisexual|homoseksual|heteroseksual|transgender|"
    r"muslim|kristen|katolik|hindu|buddha|yahudi|orang (?:israel|palestina|indonesia))"
)
IDENTITY_DESCRIPTION = re.compile(
    rf"(?:(?:apa|apakah|emang) )?(?:{ADDRESSEE}|aku|saya|gue|gw|dia|mereka)"
    rf"(?: (?:itu|tuh|adalah|seorang|juga))* {IDENTITY_TERM}(?: (?:ya|kah|kan))?"
)
IDENTITY_TAUNT = re.compile(rf"dasar {ADDRESSEE}(?: (?:itu|tuh))? {IDENTITY_TERM}")


def is_direct_taunt(text):
    words = re.sub(r"[\s,.!:;…]+", " ", text).strip()
    return DIRECT_TAUNT.fullmatch(words) is not None


@dataclass(frozen=True)
class Context:
    lexical_text: str
    sarcastic_contrast: bool = False
    note: str | None = None
    actual_clause: str | None = None
    direct_insult: bool = False
    identity_label: str | None = None


def has_unresolved_issue(text):
    recoveries = [match.start() for match in RECOVERY.finditer(text)]
    for issue in ADVERSE_EVENT.finditer(text):
        prefix = CLAUSE_END.split(text[:issue.start()])[-1]
        if NEGATED_EVENT.search(prefix):
            continue
        if recoveries and (issue.start() < recoveries[-1] or PAST_ISSUE.search(prefix)):
            continue
        return True
    return False


def reply_delay_conflicts(praise, event):
    if not re.search(r"\b(?:cepat|cepet|gercep|fast|quick)\b", praise) or REPLY_WAS_QUICK.search(event):
        return False
    return any(
        not NEGATED_EVENT.search(CLAUSE_END.split(event[:delay.start()])[-1])
        for delay in DELAYED_REPLY.finditer(event)
    )


def read_context(text):
    text = text.replace("\u2019", "'").replace("\u02bc", "'")
    lexical_text = LEXICAL.sub(lambda match: PHRASES[match.group()], text)
    short = re.sub(r"[\s,!]+", " ", text.rstrip(".!? ")).strip()
    if IDENTITY_TAUNT.fullmatch(short):
        return Context(
            lexical_text, identity_label="negative",
            note="Sapaan “dasar” yang diarahkan ke seseorang bisa bernada mengejek. Maknanya juga bergantung pada hubungan penutur.",
        )
    if IDENTITY_DESCRIPTION.fullmatch(short):
        return Context(
            lexical_text, identity_label="neutral",
            note="Kalimat hanya menyebut atau menanyakan identitas. Nada percakapan bisa memberi konteks tambahan.",
        )
    if is_direct_taunt(text):
        return Context(
            lexical_text,
            direct_insult=True,
            note="Terdeteksi kemungkinan ejekan langsung. Aturan konteks memberi bobot negatif pada skor model.",
        )
    denial = DENIED_INSULT.match(text)
    if denial and "?" not in denial["actual"]:
        return Context(
            lexical_text,
            actual_clause=denial["actual"].rstrip(" .,!"),
            note="Pembicara menyangkal hinaan. Penilaian setelah bantahan ikut dipertimbangkan.",
        )
    opener = PRAISE_THEN_EVENT.match(text)
    event = (opener.group("event") if opener else text).strip()
    marker = bool(IRONIC_MARKER.search(text) or REPORTED_PRAISE.match(text))
    delayed_reply = opener is not None and reply_delay_conflicts(text[:opener.start("event")], event)
    contrast = not NEUTRAL_REPORT.match(text) and (has_unresolved_issue(event) or delayed_reply) and (
        marker or (opener is not None and not BALANCED_OPEN.match(event))
    )
    if contrast:
        return Context(
            lexical_text, True,
            "Pujian bertentangan dengan kejadian negatif. Kalimat ini mungkin bernada sarkastik.",
        )
    if marker:
        return Context(lexical_text, note="Ada petunjuk ironi. Maksudnya bergantung pada konteks.")
    reversal = EXPECTATION_REVERSAL.match(text)
    if reversal:
        actual = reversal.group("actual").strip()
        if actual and "?" not in actual:
            return Context(
                lexical_text,
                note="Kalimat membedakan dugaan awal dan penilaian setelah melihat hasil.",
                actual_clause=actual,
            )
    if FIGURATIVE.search(text):
        return Context(lexical_text, note="Ada ungkapan kiasan. Konteks dapat mengubah maknanya.")
    return Context(lexical_text)


def context_adjustment(probabilities, context):
    if context.direct_insult and np.argmax(probabilities) == 0:
        return probabilities
    if not (context.sarcastic_contrast or context.direct_insult):
        return probabilities
    evidence = np.array([0.90, 0.06, 0.04])
    return 0.48 * probabilities + 0.52 * evidence


def weigh_actual_clause(probabilities, actual_scores):
    lower, top = sorted(actual_scores)[-2:]
    if top < 0.68 or top - lower < 0.20:
        return probabilities
    return 0.30 * probabilities + 0.70 * actual_scores


def lexical_probabilities(model, texts, lexical_texts):
    original = model.predict_proba(texts)
    changed = [
        index for index, (before, after) in enumerate(zip(texts, lexical_texts, strict=True))
        if before != after
    ]
    if changed:
        translated = model.predict_proba([lexical_texts[index] for index in changed])
        original[changed] = 0.55 * original[changed] + 0.45 * translated
    return original
