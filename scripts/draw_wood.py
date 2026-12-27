"""Draws the hand-painted wood textures: the board, a dark plank and a light plank."""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "textures")
rng = np.random.default_rng(5)


def tile(w, h, base, dark, light, strokes=9, knot=False, bevel=True, scale=2):
    W, H = w * scale, h * scale
    img = Image.new("RGB", (W, H), base)
    d = ImageDraw.Draw(img, "RGBA")
    xs = np.linspace(-20, W + 20, 80)
    for i in range(strokes):
        y = rng.uniform(0, H)
        amp, freq, phase = rng.uniform(2, 9) * scale, rng.uniform(0.6, 1.8), rng.uniform(0, 7)
        width = rng.uniform(1.2, 4.5) * scale
        ys = y + amp * np.sin(xs / W * freq * 6.28 + phase)
        start, end = sorted(rng.integers(0, 80, 2))
        if end - start < 25:
            start, end = 0, 80
        n = end - start
        color = (dark if i % 3 else light) + (int(rng.uniform(70, 160)),)
        for k in range(start, end - 1):
            taper = np.sin(np.pi * (k - start + 0.5) / n) ** 0.5
            d.line([(xs[k], ys[k]), (xs[k + 1], ys[k + 1])], fill=color, width=max(1, int(width * taper)))
    if knot:
        cx, cy = rng.uniform(0.25, 0.75) * W, rng.uniform(0.3, 0.7) * H
        for j, rad in enumerate((15, 10, 5)):
            d.ellipse([cx - rad * 1.7 * scale, cy - rad * 0.8 * scale, cx + rad * 1.7 * scale, cy + rad * 0.8 * scale],
                      outline=dark + (150,), width=2 * scale, fill=dark + (190,) if j == 2 else None)
    if bevel:
        e = 3 * scale
        d.line([(0, e / 2), (W, e / 2)], fill=(255, 240, 200, 120), width=e)
        d.line([(e / 2, 0), (e / 2, H)], fill=(255, 240, 200, 80), width=e)
        d.line([(0, H - e / 2), (W, H - e / 2)], fill=(50, 22, 5, 130), width=e)
        d.line([(W - e / 2, 0), (W - e / 2, H)], fill=(50, 22, 5, 100), width=e)
    return img.resize((w, h), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    board = Image.new("RGB", (1280, 1280))
    knots = {(1, 4), (4, 1), (6, 6), (2, 2), (5, 3)}
    for row in range(8):
        for col in range(8):
            if (row + col) % 2 == 0:
                t = tile(160, 160, (247, 204, 134), (206, 143, 74), (255, 228, 172), 7, (row, col) in knots)
            else:
                t = tile(160, 160, (178, 101, 49), (126, 63, 28), (206, 128, 68), 8, (row, col) in knots)
            board.paste(t, (col * 160, row * 160))
    board.save(os.path.join(OUT, "board.png"), optimize=True)
    tile(900, 900, (74, 39, 22), (45, 21, 10), (104, 58, 33), 90, False, False, 1).save(os.path.join(OUT, "panel.png"), optimize=True)
    tile(900, 160, (168, 94, 46), (112, 55, 24), (205, 128, 68), 22, True, False).save(os.path.join(OUT, "plank.png"), optimize=True)
    tile(900, 160, (250, 210, 140), (210, 148, 78), (255, 232, 180), 20, True, False).save(os.path.join(OUT, "maple.png"), optimize=True)


if __name__ == "__main__":
    main()
