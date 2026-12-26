#!/usr/bin/env python3
"""駕駛員原圖 tools/src/pilots/*.jpg → assets/thumb/pilot_*.webp"""
import pathlib
from PIL import Image
R = pathlib.Path(__file__).resolve().parents[1]
for f in sorted((R / "tools/src/pilots").glob("*.jpg")):
    im = Image.open(f).convert("RGB"); im.thumbnail((480, 640), Image.LANCZOS); im.save(R / f"assets/thumb/pilot_{f.stem}.webp", quality=84, method=6); print(f.stem, im.size)
