"""Independently verify and render the public monitoring-station edit."""

import hashlib
import json
import re
import sys
from pathlib import Path

import pypdfium2 as pdfium
from PIL import ImageChops
from pypdf import PdfReader


OLD = "12 monitoring stations"
NEW = "15 monitoring stations"


def normalized(text):
    return re.sub(r"\s+", " ", text).strip()


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify(root):
    # Accept both the live check folder and the Playwright download folder.
    original, edited = root / "original.pdf", root / "edited.pdf"
    if not edited.exists():
        (edited,) = root.rglob("The Living Alps-edited.pdf")
        original = edited.with_name("The Living Alps.pdf")
    if digest(original) != digest(Path("dist/the-living-alps.pdf")):
        raise ValueError("The original download does not match the built public sample.")
    paths = [original, edited]
    readers = [PdfReader(path) for path in paths]
    docs = [pdfium.PdfDocument(path) for path in paths]
    if any(len(doc) != 8 for doc in docs):
        raise ValueError("The export must keep all eight pages.")
    report = {"original": digest(original), "edited": digest(edited), "pages": []}
    for i in range(8):
        pages = [doc[i] for doc in docs]
        if pages[0].get_size() != pages[1].get_size():
            raise ValueError("Page dimensions changed.")
        text_pages = [page.get_textpage() for page in pages]
        texts = [tp.get_text_range() for tp in text_pages]
        independent = [reader.pages[i].extract_text() for reader in readers]
        for pair in [texts, independent]:
            before, after = map(normalized, pair)
            if i == 1:
                if before.count(OLD) != 1 or after.count(NEW) != 1 or OLD in after:
                    raise ValueError("Expected one real text replacement on page 2.")
                before = before.replace(OLD, NEW)
            if before != after:
                raise ValueError(f"Unrelated text changed on page {i + 1}.")

        # A picture of the new text over retained old glyphs would fail the
        # extraction checks. Compare every rendered pixel outside the number.
        bitmaps = [page.render(scale=2) for page in pages]
        pictures = [bitmap.to_pil().convert("RGB") for bitmap in bitmaps]
        bounds = ImageChops.difference(*pictures).getbbox()
        if i != 1 and bounds is not None:
            raise ValueError(f"Unexpected visual difference on page {i + 1}.")
        if i == 1:
            if not bounds:
                raise ValueError("No visible change on page 2.")
            idx = texts[0].index(OLD)
            boxes = [text_pages[0].get_charbox(idx + j) for j in range(2)]
            h = pages[0].get_height()
            pad = 7
            allowed = (
                2 * min(b[0] for b in boxes) - pad,
                2 * (h - max(b[3] for b in boxes)) - pad,
                2 * max(b[2] for b in boxes) + pad,
                2 * (h - min(b[1] for b in boxes)) + pad,
            )
            if (bounds[0] < allowed[0] or bounds[1] < allowed[1]
                    or bounds[2] > allowed[2] or bounds[3] > allowed[3]):
                raise ValueError(f"Changed pixels {bounds} outside number area {allowed}.")
            for label, picture in zip(["original", "edited"], pictures):
                picture.save(root / f"pdfium-{label}.png")
        report["pages"].append({"page": i + 1, "pdfiumAndPypdf": "pass", "changedPixelsBox": bounds})
    (root / "independent.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report))


if __name__ == "__main__":
    verify(Path(sys.argv[1]))
