# Card

A digital business card for meeting people in person: one QR code at a time, big enough to scan from a phone held out at arm's length. Live at **https://debjyoti.org/card/**. It works offline once opened.

Eight codes, in two rows:

- **You:** LinkedIn · Contact (adds name, title, university, both emails, website and LinkedIn to the other person's contacts) · X · Website · GitHub
- **Your work:** PLANT (project page) · PLANT code · MISTILL code

## On the phone

1. **Install:** open https://debjyoti.org/card/ in Safari, tap Share, then **Add to Home Screen**. Open the new **Card** icon once while online; after that it works in airplane mode.
2. **Show a code:** tap a button, then turn the phone around. **Tap the code** for the hand-over view: your name and the code edge to edge, with nothing else on screen to touch. Tap anywhere to go back.
3. **Swipe** left or right on the code for the next one. Swipes need a deliberate drag and are off in the hand-over view, so a brush of the thumb cannot change the code.
4. **Share** (the round button) sends the link by AirDrop, Messages and so on. On the contact code it sends a contact file (`.vcf`).
5. The screen stays on for 3 minutes after the last touch. Turn brightness up in a dim hall, and lock portrait orientation.
6. `https://debjyoti.org/card/#plant` (or `#contact`, `#github`, …) opens on that code.

## Changing it

Everything you would change is in `card.json`: the name, role and research line, and the buttons (row by row, in order). A button has a `url`, or a `vcard` for a contact card. Then:

```sh
python3 -m venv .venv && .venv/bin/pip install segno zxing-cpp pillow   # once
.venv/bin/python build.py                                                # writes docs/
```

`build.py` makes every QR code, decodes it back and stops if a code does not read as its exact link. Link codes are all the same size (version 4, error correction Q or H). The contact code carries more and is denser (version 12, M).

## Checking it

```sh
cd tools && npm install && node shoot.mjs && cd .. && .venv/bin/python tools/verify.py
```

After publishing, `node tools/live.mjs` repeats the essentials on https://debjyoti.org/card/ itself (every code, and offline after one visit); decode its screenshots in `tools/shots/live/` the same way.

`shoot.mjs` renders the card in WebKit (iPhone SE to Pro Max, portrait and landscape, light and dark) and Chromium (Pixel 7). It taps, swipes, uses the keyboard, goes offline and reloads, and checks that nothing scrolls. `verify.py` decodes the code in every screenshot, as shown, shrunk to a third and blurred.

## Publishing

GitHub Pages serves `docs/` from `main`. Commit and push, and the live card updates within a minute or two. An installed card picks the update up on its own: it opens from its saved copy at once and fetches the new one for next time, so open it twice.

## Files

- `card.json`: the content. `build.py`: makes `docs/` from `card.json` and `src/`.
- `src/index.html`: page template (styles and script inline). `src/sw.js`: the offline worker. `src/sprite.svg`: icons, most from debjyoti.org.
- `src/fonts/`, `src/icons/`: Fraunces and Inter (SIL Open Font License, `OFL.txt`) and the app icons, from debjyoti.org.
- `docs/`: the built card, as served. Do not edit by hand.
- `tools/`: the checks above.
