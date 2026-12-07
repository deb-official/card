#!/usr/bin/env python3
"""Decode the QR code in every screenshot shoot.mjs saved, as a phone camera would, and check it is the right link.

    .venv/bin/python tools/verify.py        (after: cd tools && node shoot.mjs)

Each screenshot is also read again after harsher treatment: shrunk to a third (a camera further away) and blurred
(slight focus miss), to show margin, not only a pass on a perfect image. Exit code 1 if any read fails.
"""
import json
import re
import sys
from pathlib import Path

import zxingcpp
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "tools" / "shots"
LINKS = json.loads((ROOT / "tools" / "expected.json").read_text(encoding="utf-8"))  # written by build.py
KEYS = sorted(LINKS, key=len, reverse=True)  # match "plant-code" before "plant"


def reads(img):
    return [r.text for r in zxingcpp.read_barcodes(img, formats=zxingcpp.BarcodeFormat.QRCode)]


def main():
    bad, n = [], 0
    for shot in sorted(SHOTS.glob("*.png")):
        if shot.name.startswith("nojs"):
            continue
        key = next((k for k in KEYS if re.search(rf"-{re.escape(k)}\.png$", shot.name)), None)
        if key is None or "offline" in shot.name:
            key = "linkedin"  # screens that open on the first code
        want = LINKS[key]
        img = Image.open(shot).convert("L")
        far = img.resize((max(1, img.width // 3), max(1, img.height // 3)), Image.LANCZOS)
        blur = img.filter(ImageFilter.GaussianBlur(2.2))
        res = {"as shown": reads(img), "1/3 size": reads(far), "blurred": reads(blur)}
        ok = all(v == [want] for v in res.values())
        n += 1
        line = f"{'ok  ' if ok else 'FAIL'} {shot.name:<36} -> {want if not want.startswith('BEGIN:VCARD') else 'the contact card (vCard)'}"
        if not ok:
            line += "   " + "; ".join(f"{k}: {v}" for k, v in res.items() if v != [want])
            bad.append(shot.name)
        print(line)
    full = SHOTS / "nojs-full.png"
    if full.exists():
        got = sorted(reads(Image.open(full).convert("L")))
        ok = got == sorted(LINKS.values())
        print(f"{'ok  ' if ok else 'FAIL'} {full.name:<36} -> all {len(got)} codes on the no-JavaScript page")
        n += 1
        if not ok:
            bad.append(full.name)
    print(f"\n{n - len(bad)} of {n} screenshots read correctly" + (f"; FAILED: {', '.join(bad)}" if bad else ""))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
