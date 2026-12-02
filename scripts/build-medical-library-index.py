"""Build a local page-level text index of a PDF library (default E:\\medecine).

The index stays outside the repository. It is consumed by the Medical Hub's
`medical_library_search` / `medical_library_open` tools; the PDFs are never
copied into the repo.

Requirements: `pypdf` and, for encrypted PDFs, `cryptography`:
    pip install pypdf cryptography

Usage:
    python scripts/build-medical-library-index.py

Environment:
    MEDICAL_LIBRARY_SOURCE  source PDF directory (default E:\\medecine)
    MEDICAL_LIBRARY_OUTPUT  index output directory (default E:\\medecine-index)
"""

from __future__ import annotations

import json
import logging
import os
import re
import time
import unicodedata
import warnings
from datetime import datetime, timezone

from pypdf import PdfReader

logging.getLogger("pypdf").setLevel(logging.ERROR)
warnings.filterwarnings("ignore")

SOURCE = os.environ.get("MEDICAL_LIBRARY_SOURCE", r"E:\medecine")
OUTPUT = os.environ.get("MEDICAL_LIBRARY_OUTPUT", r"E:\medecine-index")
PAGES_FILE = os.path.join(OUTPUT, "pages.jsonl")
MANIFEST_FILE = os.path.join(OUTPUT, "manifest.json")
MAX_PAGES_PER_FILE = 400
SKIP_IF_FIRST_EMPTY = 3


def normalize(value: str) -> str:
    text = unicodedata.normalize("NFD", value)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = text.lower()
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def clean(value: str) -> str:
    text = value.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def main() -> None:
    os.makedirs(OUTPUT, exist_ok=True)
    started = time.time()
    files = []
    for base, _dirs, names in os.walk(SOURCE):
        for name in names:
            if name.lower().endswith(".pdf"):
                files.append(os.path.join(base, name))
    files.sort()

    manifest = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "sourceRoot": SOURCE,
        "output": OUTPUT,
        "files": len(files),
        "indexed": 0,
        "noText": [],
        "errors": [],
        "pages": 0,
        "chars": 0,
    }

    with open(PAGES_FILE, "w", encoding="utf-8", newline="\n") as out:
        for position, path in enumerate(files, start=1):
            relative = os.path.relpath(path, SOURCE).replace("\\", "/")
            try:
                reader = PdfReader(path)
                if reader.is_encrypted:
                    try:
                        reader.decrypt("")
                    except Exception:
                        manifest["errors"].append({"file": relative, "error": "encrypted"})
                        continue
                page_count = len(reader.pages)
                if page_count == 0:
                    manifest["noText"].append(relative)
                    continue

                records = []
                first_texts = []
                limit = min(page_count, MAX_PAGES_PER_FILE)
                for index in range(limit):
                    try:
                        raw = reader.pages[index].extract_text() or ""
                    except Exception:
                        raw = ""
                    text = clean(raw)
                    if index < SKIP_IF_FIRST_EMPTY:
                        first_texts.append(text)
                    if len(text) < 30:
                        continue
                    records.append({
                        "file": relative,
                        "page": index + 1,
                        "chars": len(text),
                        "text": text,
                        "norm": normalize(text),
                    })

                if len(first_texts) == SKIP_IF_FIRST_EMPTY and all(len(t) < 30 for t in first_texts):
                    manifest["noText"].append(relative)
                    continue

                if not records:
                    manifest["noText"].append(relative)
                    continue

                for record in records:
                    out.write(json.dumps(record, ensure_ascii=False) + "\n")
                    manifest["pages"] += 1
                    manifest["chars"] += record["chars"]
                manifest["indexed"] += 1
            except Exception as error:  # noqa: BLE001 - report and keep the corpus moving
                manifest["errors"].append({"file": relative, "error": type(error).__name__})

            if position % 20 == 0 or position == len(files):
                print(
                    f"[{position}/{len(files)}] indexed={manifest['indexed']} "
                    f"pages={manifest['pages']} noText={len(manifest['noText'])} "
                    f"errors={len(manifest['errors'])}",
                    flush=True,
                )

    manifest["durationSec"] = round(time.time() - started, 1)
    with open(MANIFEST_FILE, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(manifest, handle, ensure_ascii=False, indent=2)
    print(json.dumps(manifest, ensure_ascii=False, indent=2), flush=True)


if __name__ == "__main__":
    main()
