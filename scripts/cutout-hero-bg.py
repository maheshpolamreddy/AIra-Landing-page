"""
Clean hero asset: remove black studio plate with rembg, composite onto
the landing hero wash color so black blazers stay solid (no white holes).
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image
from rembg import remove

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "public" / "images" / "_hero_source_black.png"
DST = ROOT / "public" / "images" / "hero_students_airax_v2.png"

PAGE_RGB = (238, 242, 255)  # #eef2ff — hero wash


def main() -> None:
    src = Image.open(SRC).convert("RGBA")
    cut = remove(src).convert("RGBA")

    # Opaque page-colored plate; paste cutout with its alpha
    canvas = Image.new("RGBA", cut.size, (*PAGE_RGB, 255))
    canvas.alpha_composite(cut)

    # Flatten to opaque PNG for Next/Image predictability
    out = Image.new("RGB", canvas.size, PAGE_RGB)
    out.paste(canvas, mask=canvas.split()[-1])
    out.save(DST, format="PNG", optimize=True)

    arr = np.array(Image.open(DST))
    print(f"saved {DST} size={out.size}")
    print(f"corner={arr[2, 2].tolist()} center={arr[arr.shape[0]//2, arr.shape[1]//2].tolist()}")


if __name__ == "__main__":
    main()
