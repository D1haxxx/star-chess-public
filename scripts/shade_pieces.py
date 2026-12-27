"""Gives the Celtic line art (Maurizio Monge, MIT) volume and wood: run after scripts/pieces.mjs."""
import numpy as np
from PIL import Image, ImageChops, ImageFilter

OUT = 240
wood = Image.open('src/textures/maple.png').convert('L')


def blur(im, radius):
    return np.asarray(im.filter(ImageFilter.GaussianBlur(radius)), np.float32) / 255


def shade(kind, color):
    art = Image.open(f'artwork/pieces/celtic/flat/{kind}.png').convert('RGBA')
    size = art.width
    alpha = art.getchannel('A')
    solid = alpha.point(lambda v: 255 if v > 128 else 0)
    a = np.asarray(alpha, np.float32) / 255
    # The drawing's dark lines become carved grooves.
    lum = np.asarray(art.convert('L'), np.float32)
    lines = Image.fromarray((np.clip((120 - lum) / 80, 0, 1) * a * 255).astype(np.uint8))
    inner = blur(solid.filter(ImageFilter.MinFilter(9)), 1)
    groove = np.asarray(lines, np.float32) / 255 * inner

    # A rounded height map: wide blurs give the body, narrow ones the edge.
    height = sum(blur(solid, r) * w for r, w in ((5, .25), (12, .35), (28, .40))) * a
    height = height * size * .16 - blur(lines, 2) * inner * size * .016
    gy, gx = np.gradient(height)
    normal = np.dstack([-gx, -gy, np.ones_like(gx)])
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    light = np.array([-.55, -.62, .56])
    light /= np.linalg.norm(light)
    diffuse = np.clip(normal @ light, 0, 1)
    half = light + [0, 0, 1]
    half /= np.linalg.norm(half)
    gloss = np.clip(normal @ half, 0, 1) ** 28

    grain = np.asarray(wood.resize((size, size)).rotate(90), np.float32)
    grain = (grain - grain.mean()) / 255
    if color == 'w':  # pale boxwood
        base, shine, lo, hi = np.array([246, 214, 160]), .34, .50, .62
        edge = np.array([74, 40, 16])
    else:  # dark walnut, with a lighter rim so it reads on dark squares
        base, shine, lo, hi = np.array([92, 50, 27]), .30, .42, .95
        edge = np.array([28, 12, 4])
    rgb = base * (lo + hi * diffuse)[..., None] * (1 + grain * .7)[..., None]
    rgb += gloss[..., None] * shine * np.array([255, 236, 200])
    rgb = rgb * (1 - groove[..., None] * .62) + edge * (groove[..., None] * .62)

    # Outline and a soft contact shadow.
    ring = alpha.filter(ImageFilter.MaxFilter(7))
    ring_a = np.asarray(ring, np.float32) / 255
    body = np.clip(rgb, 0, 255) * a[..., None] + edge * (1 - a[..., None])
    piece = Image.fromarray(np.dstack([body, ring_a * 255]).astype(np.uint8), 'RGBA')
    shadow = Image.new('RGBA', (size, size), (30, 12, 0, 0))
    cast = ImageChops.offset(ring, size // 60, size // 40).filter(ImageFilter.GaussianBlur(size // 80))
    shadow.putalpha(cast.point(lambda v: v * 2 // 5))
    return Image.alpha_composite(shadow, piece).resize((OUT, OUT), Image.LANCZOS)


for color in 'wb':
    for kind in 'KQRBNP':
        shade(kind, color).save(f'src/pieces/celtic/{color}{kind}.png')
