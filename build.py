#!/usr/bin/env python3
"""Build the business card into docs/, which GitHub Pages serves at https://debjyoti.org/card/.

    .venv/bin/python build.py

Edit card.json (name, role, links) or src/index.html, then run this again. Every QR code is made here
(segno), decoded straight back (zxing-cpp) to prove it holds the exact URL, and inlined as SVG, so the
page needs no network and no QR library. The build stops on any code that does not read back.
"""
import base64
import hashlib
import html
import io
import json
import re
import shutil
import sys
from pathlib import Path

import segno
import zxingcpp
from PIL import Image

ROOT = Path(__file__).resolve().parent
SRC, OUT = ROOT / "src", ROOT / "docs"

# Same size for every link code (version 4 = 33 x 33 modules) so switching never changes the module size;
# with these short URLs it still allows error correction Q (25 % of the code can be lost) or better.
LINK_VERSION, LINK_ERROR = 4, "q"
BORDER = 4  # quiet zone, in modules (the QR standard asks for 4)

ICONS = {  # card.json icon -> (sprite id, filled brand glyph?)
    "linkedin": ("i-linkedin", True), "github": ("i-github", True),
    "globe": ("i-page", False), "code": ("i-code", False), "leaf": ("i-leaf", False), "x": ("i-x", True),
    "contact": ("i-contact", False),
}
CONTACT_ERROR = "m"  # the contact code carries ~285 bytes, so it is denser than the link codes; M keeps it as small as is safe


def vcard_text(card, v):
    """vCard 3.0, which both the iPhone Camera and Android (Google Lens) offer to add to contacts."""
    def t(x):  # vCard text escaping
        return x.replace("\\", "\\\\").replace(",", "\\,").replace(";", "\\;")
    lines = ["BEGIN:VCARD", "VERSION:3.0", f"N:{t(v['family'])};{t(v['given'])};;;", f"FN:{t(card['name'])}"]
    if v.get("org"):
        lines.append(f"ORG:{t(v['org'])}")
    if v.get("title"):
        lines.append(f"TITLE:{t(v['title'])}")
    lines += [f"EMAIL;TYPE={kind}:{addr}" for kind, addr in v.get("emails", [])]
    lines += [f"URL:{u}" for u in v.get("urls", [])]
    lines.append("END:VCARD")
    return "\n".join(lines)


def links_of(card):
    """card.json lists the buttons in rows; the codes follow the same order (that is also the swipe order)."""
    return [dict(link, row=r) for r, row in enumerate(card["rows"]) for link in row]


def esc(s):
    return html.escape(s, quote=True)


def display_url(url):
    return re.sub(r"/$", "", re.sub(r"^https?://(www\.)?", "", url))


def make_qr(data, version=LINK_VERSION, error=LINK_ERROR):
    try:
        return segno.make(data, version=version, error=error, boost_error=True, micro=False)
    except segno.DataOverflowError:  # a longer link gets a bigger code rather than failing
        return segno.make(data, error=error, boost_error=True, micro=False)


def read_back(qr):
    """Decode the code from a rendered image, as a phone camera would."""
    buf = io.BytesIO()
    qr.save(buf, kind="png", scale=10, border=BORDER)
    found = zxingcpp.read_barcodes(Image.open(io.BytesIO(buf.getvalue())))
    return [r.text for r in found]


def qr_svg(qr, label):
    """One filled path of module runs on a white square; crisp at any size."""
    n = qr.symbol_size(scale=1, border=0)[0]
    size = n + 2 * BORDER
    d = []
    for y, row in enumerate(qr.matrix_iter(scale=1, border=0)):
        x = 0
        while x < n:
            if row[x]:
                run = 1
                while x + run < n and row[x + run]:
                    run += 1
                d.append(f"M{x + BORDER} {y + BORDER}h{run}v1h-{run}z")
                x += run
            else:
                x += 1
    return (f'<svg class="qr" viewBox="0 0 {size} {size}" shape-rendering="crispEdges" role="img" aria-label="{esc(label)}" '
            f'xmlns="http://www.w3.org/2000/svg"><rect width="{size}" height="{size}" fill="#fff"/>'
            f'<path fill="#000" d="{"".join(d)}"/></svg>')


def icon(name, cls="ico"):
    sid, brand = ICONS[name]
    return f'<svg class="{cls}{" ico--brand" if brand else ""}" aria-hidden="true"><use href="#{sid}"/></svg>'


def main():
    card = json.loads((ROOT / "card.json").read_text(encoding="utf-8"))
    slides, picks, report = [], [], []
    expected = {}
    for i, link in enumerate(links_of(card)):
        key = link["key"]
        if "vcard" in link:
            payload = vcard_text(card, link["vcard"])
            qr = make_qr(payload, version=None, error=CONTACT_ERROR)
            shown, what = link["note"], "contact card"
            data = (f'data-vcard="{base64.b64encode(payload.encode()).decode()}" '
                    f'data-file="{esc(card["name"])}.vcf"')
            share_label = f"Share my contact card"
        else:
            payload, shown = link["url"], display_url(link["url"])
            qr = make_qr(payload)
            what = shown
            data = f'data-url="{esc(payload)}"'
            share_label = f'Share the {esc(link["label"])} link'
        got = read_back(qr)
        if got != [payload]:
            sys.exit(f"QR for {key} reads back as {got!r}, not {payload!r}: build stopped")
        expected[key] = payload
        side = qr.symbol_size(border=0)[0]
        report.append(f"  {link['label']:<13} v{qr.version} {qr.error}  {side}x{side}  read back OK  "
                      + (payload if "vcard" not in link else f"vCard, {len(payload.encode())} bytes"))
        active = i == 0
        slides.append(
            f'      <figure class="slide{" is-active" if active else ""}" id="s-{key}" role="tabpanel" aria-labelledby="t-{key}" '
            f'{data} data-title="{esc(link["title"])}" data-display="{esc(shown)}">\n'
            f'        <button class="qrbtn" type="button" aria-label="Enlarge the {esc(link["label"])} code">{qr_svg(qr, "QR code: " + what)}</button>\n'
            f'        <figcaption class="cap">{icon(link["icon"])}<span><b class="cap__t">{esc(link["title"])}</b>'
            f'<span class="cap__u">{esc(shown).replace("/", "/<wbr>")}</span></span>'
            f'<button class="share" type="button" aria-label="{share_label}">'
            f'<svg class="ico" aria-hidden="true"><use href="#i-share"/></svg></button></figcaption>\n'
            f'      </figure>')
        if i == 0 or link["row"] != links_of(card)[i - 1]["row"]:
            picks.append(("      </div>\n" if i else "") + '      <div class="picks__row" role="presentation">')
        picks.append(
            f'        <button class="pick" type="button" role="tab" id="t-{key}" aria-controls="s-{key}" '
            f'aria-selected="{"true" if active else "false"}" tabindex="{0 if active else -1}">'
            f'{icon(link["icon"])}<span>{esc(link["label"])}</span></button>')
    picks.append("      </div>")
    # What each code must read as, for tools/verify.py (kept out of docs/, which is what gets served).
    (ROOT / "tools" / "expected.json").write_text(json.dumps(expected, indent=2) + "\n", encoding="utf-8")

    mark = (SRC / "icons" / "favicon.svg").read_text(encoding="utf-8")
    mark = re.sub(r"<!--.*?-->\s*", "", mark, flags=re.S).strip()
    mark = mark.replace("<svg ", '<svg class="mark" aria-hidden="true" ', 1)
    sprite = "\n".join("    " + l for l in (SRC / "sprite.svg").read_text(encoding="utf-8").strip().splitlines())

    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "fonts").mkdir(parents=True)
    (OUT / "icons").mkdir()
    for f in ("fraunces-latin-normal.woff2", "inter-latin-normal.woff2", "OFL.txt"):
        shutil.copy2(SRC / "fonts" / f, OUT / "fonts" / f)
    for f in (SRC / "icons").iterdir():
        shutil.copy2(f, OUT / "icons" / f.name)
    (OUT / ".nojekyll").write_text("")

    manifest = {
        "name": f"{card['name']} · Card", "short_name": "Card",
        "description": f"{card['name']}: contact, LinkedIn, X, website, PLANT and code, as QR codes to scan.",
        "id": "./", "start_url": "./", "scope": "./", "display": "standalone", "orientation": "portrait",
        "background_color": "#F5F1E8", "theme_color": "#F5F1E8",
        "icons": [
            {"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
            {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png"},
            {"src": "icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
        ],
    }
    (OUT / "manifest.webmanifest").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    page = (SRC / "index.html").read_text(encoding="utf-8")
    for k, v in {
        "SPRITE": sprite, "SLIDES": "\n".join(slides), "PICKS": "\n".join(picks), "MARK": mark,
        "NAME": esc(card["name"]), "ROLE": esc(card["role"]), "ROLE_PLAIN": esc(card["role"].replace(" · ", ", ")),
        "LINE": esc(card["line"]),
    }.items():
        page = page.replace("{{" + k + "}}", v)

    # The version is a hash of everything the worker caches, so any change reaches installed copies.
    files = ["./"] + sorted(p.relative_to(OUT).as_posix() for p in OUT.rglob("*")
                            if p.is_file() and p.name not in (".nojekyll", "OFL.txt"))
    h = hashlib.sha256(page.replace("{{VERSION}}", "").encode())
    for f in files[1:]:
        h.update(f.encode() + (OUT / f).read_bytes())
    version = h.hexdigest()[:10]
    page = page.replace("{{VERSION}}", version)
    left = re.findall(r"\{\{[A-Z_]+\}\}", page)
    if left:
        sys.exit(f"unfilled placeholders: {left}")
    (OUT / "index.html").write_text(page, encoding="utf-8")
    sw = (SRC / "sw.js").read_text(encoding="utf-8")
    sw = sw.replace("{{VERSION}}", version).replace("{{FILES}}", json.dumps(files))
    (OUT / "sw.js").write_text(sw, encoding="utf-8")

    print(f"built docs/ (version {version}, index.html {len(page.encode()) / 1024:.1f} KB)")
    print("\n".join(report))


if __name__ == "__main__":
    main()
