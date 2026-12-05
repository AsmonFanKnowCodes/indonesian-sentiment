"""Load the fixed code-mixed benchmark and isolate it from SmSA."""

import csv
import hashlib
import io
from pathlib import Path
import re
from urllib.request import Request, urlopen
import zipfile

from .model import CLASS_ORDER, normalize_text

SOURCE_URL = "https://doi.org/10.5281/zenodo.20695458"
ARCHIVE_URL = (
    "https://zenodo.org/api/records/20695458/files/fathanick/"
    "Indonesian-Javanese-English-Sentiment-Analysis-with-AutoML-and-XAI-v1.0.0.zip/content"
)
ARCHIVE_MD5 = "6522065acb2e25a3d10388e5f217054d"


def fingerprint(text):
    return " ".join(re.findall(r"[^\W_]+", normalize_text(text)))


def fetch_archive(path):
    request = Request(ARCHIVE_URL, headers={"User-Agent": "Local sentiment training"})
    with urlopen(request, timeout=40) as response:
        contents = response.read()
    if hashlib.md5(contents, usedforsecurity=False).hexdigest() != ARCHIVE_MD5:
        raise ValueError("The code-mixed release checksum has changed.")
    Path(path).write_bytes(contents)


def load_mixed_splits(path, smsa):
    contents = Path(path).read_bytes()
    if hashlib.md5(contents, usedforsecurity=False).hexdigest() != ARCHIVE_MD5:
        raise ValueError("Use the pinned Zenodo release for this experiment.")
    reserved = {fingerprint(text) for rows in smsa.values() for text, _ in rows}
    splits = {}
    with zipfile.ZipFile(io.BytesIO(contents)) as archive:
        for name, member in (("test", "test"), ("validation", "valid"), ("train", "train")):
            source = next(file for file in archive.namelist() if file.endswith(f"/data/{member}.csv"))
            reader = csv.DictReader(io.StringIO(archive.read(source).decode("utf-8-sig")))
            examples = {}
            for record in reader:
                text = normalize_text(record["text_raw"] or record["text"])
                label = record["label"]
                key = fingerprint(text)
                if not key or key in reserved or label not in CLASS_ORDER:
                    continue
                examples.setdefault(key, {}).setdefault(label, text)
            reserved.update(examples)
            splits[name] = [
                (text, label)
                for choices in examples.values()
                if len(choices) == 1
                for label, text in choices.items()
            ]
    return splits
