"""Renders the cartoon wooden-toy piece set (chunky shapes, glossy lacquer, ink outline).

    pip install bpy pillow
    python scripts/render_toon.py
"""
import math
import os

import bpy
import numpy as np
from PIL import Image, ImageFilter

import render_set as r
from render_set import arc, box, disc, lathe, sphere, wood

SIZE = 640
OUT_SIZE = 320
TILT = math.radians(20)


def foot(rad, m):
    lathe([(0, 0), (rad - 0.08, 0)] + arc(rad - 0.08, 0, rad - 0.08, 0.3, 0.1) + [(rad - 0.17, 0.33), (0, 0.33)], m)


def body(r0, r1, top, m):
    lathe([(0, 0.3)] + arc(r0, 0.3, r1, top, -0.07, 36) + [(0, top)], m)


def pawn(m):
    foot(0.8, m)
    body(0.55, 0.27, 0.93, m)
    disc(0.88, 0.52, 0.17, m)
    sphere(0.5, (0, 0, 1.45), m)


def rook(m):
    foot(0.9, m)
    body(0.66, 0.53, 1.18, m)
    disc(1.1, 0.68, 0.17, m)
    lathe([(0, 1.24), (0.52, 1.24)] + arc(0.52, 1.24, 0.74, 1.5, -0.03) + [(0.76, 1.53), (0.76, 1.66), (0.72, 1.7), (0, 1.7)], m)
    for i in range(4):
        a0, a1 = i / 4 * math.tau - math.pi / 2 + 0.27, (i + 1) / 4 * math.tau - math.pi / 2 - 0.27
        n = 18
        angles = [a0 + (a1 - a0) * k / n for k in range(n + 1)]
        verts = [(rr * math.cos(a), rr * math.sin(a), z) for a in angles for rr, z in ((0.44, 1.68), (0.755, 1.68), (0.755, 2.04), (0.44, 2.04))]
        faces = [(k * 4 + j, k * 4 + (j + 1) % 4, k * 4 + 4 + (j + 1) % 4, k * 4 + 4 + j) for k in range(n) for j in range(4)]
        faces += [(3, 2, 1, 0), tuple(n * 4 + j for j in range(4))]
        obj = r.add_object("merlon", verts, faces, m)
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width, mod.segments, mod.limit_method = 0.075, 5, "ANGLE"


def bishop(m):
    foot(0.84, m)
    body(0.58, 0.27, 1.14, m)
    disc(1.08, 0.53, 0.17, m)
    hat = lathe([(0, 1.2), (0.3, 1.22), (0.47, 1.38), (0.54, 1.58), (0.51, 1.8), (0.4, 2.02), (0.22, 2.22), (0.08, 2.31), (0, 2.33)], m)
    cutter = box((0.13, 1.4, 0.8), (0.25, -0.3, 2.0), m, (0, math.radians(38), 0), 0.0)
    cutter.hide_render = True
    mod = hat.modifiers.new("slit", "BOOLEAN")
    mod.object, mod.operation = cutter, "DIFFERENCE"
    sphere(0.17, (0, 0, 2.43), TRIM or m)


def queen(m):
    foot(0.9, m)
    body(0.62, 0.3, 1.42, m)
    disc(1.36, 0.6, 0.17, m)
    lathe([(0, 1.5)] + arc(0.33, 1.5, 0.68, 2.14, -0.1, 30) + [(0.63, 2.18), (0.45, 2.14)] + arc(0.44, 2.14, 0, 2.36, 0.09), m)
    for i in range(7):
        a = i / 7 * math.tau - math.pi / 2
        sphere(0.15, (math.cos(a) * 0.6, math.sin(a) * 0.6, 2.23), TRIM or m)
    sphere(0.22, (0, 0, 2.47), TRIM or m)


def king(m):
    foot(0.93, m)
    body(0.65, 0.33, 1.5, m)
    disc(1.44, 0.64, 0.18, m)
    lathe([(0, 1.6)] + arc(0.36, 1.6, 0.62, 2.14, -0.08, 30) + [(0.66, 2.2), (0.62, 2.28)] + arc(0.62, 2.28, 0, 2.5, 0.07), m)
    box((0.25, 0.22, 0.68), (0, 0, 2.78), m, bevel=0.09)
    box((0.66, 0.219, 0.25), (0, 0, 2.84), m, bevel=0.09)


def knight(m):
    foot(0.86, m)
    disc(0.3, 0.66, 0.16, m)
    r_foot, r_disc = r.foot, r.disc
    r.foot = lambda *a: None
    r.disc = lambda *a, **k: None
    before = set(bpy.context.scene.collection.objects)
    r.knight(m)
    r.foot, r.disc = r_foot, r_disc
    head = (set(bpy.context.scene.collection.objects) - before).pop()
    head.scale = (1.2, 1.75, 1.06)
    head.rotation_euler.z = math.radians(24)
    head.location.z = 0.0
    bpy.context.view_layer.update()
    # A big friendly eye: white, pupil and glint.
    def put(rad, local, color, rough, sz=1.0):
        mat = bpy.data.materials.new("eye")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = r.srgb(color)
        bsdf.inputs["Roughness"].default_value = rough
        sphere(rad, (0, 0, 0), mat, sz)
        obj = bpy.context.scene.collection.objects[-1]
        obj.location = head.matrix_world @ __import__("mathutils").Vector(local)

    put(0.13, (-0.2, -0.17, 1.76), "fffaf0", 0.25, 1.15)
    put(0.078, (-0.235, -0.245, 1.75), "1a0d08", 0.15, 1.2)
    put(0.027, (-0.26, -0.3, 1.8), "ffffff", 0.1)


def eyes(x, y, z, size):
    """A pair of friendly eyes on the front of a piece."""
    def put(rad, loc, color, rough, sz=1.0):
        mat = bpy.data.materials.new("eye")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = r.srgb(color)
        bsdf.inputs["Roughness"].default_value = rough
        sphere(rad, loc, mat, sz)

    for side in (-1, 1):
        put(size, (side * x, y, z), "fffdf6", 0.25, 1.2)
        put(size * 0.6, (side * x * 0.95, y - size * 0.62, z - size * 0.05), "1a0d08", 0.12, 1.2)
        put(size * 0.2, (side * x * 0.95 - size * 0.2, y - size * 1.13, z + size * 0.3), "ffffff", 0.1)


FACES = {"P": (0.17, -0.45, 1.5, 0.12), "R": (0.22, -0.7, 1.43, 0.13), "B": (0.18, -0.5, 1.68, 0.115), "Q": (0.2, -0.53, 1.9, 0.12), "K": (0.2, -0.53, 1.93, 0.125)}


def gold_material():
    mat = bpy.data.materials.new("gold")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = r.srgb("ffc247")
    bsdf.inputs["Metallic"].default_value = 1.0
    bsdf.inputs["Roughness"].default_value = 0.22
    return mat


TRIM = None
_disc, _sphere, _box = disc, sphere, box


def disc(z, rad, h, m, bulge=None):
    _disc(z, rad, h, TRIM or m, bulge)


def box(size, loc, m, rot=(0, 0, 0), bevel=0.02):
    return _box(size, loc, TRIM or m, rot, bevel)


BUILD = {"K": king, "Q": queen, "R": rook, "B": bishop, "N": knight, "P": pawn}
# Small pieces are enlarged and everything is widened so the pieces fill their squares.
SCALE = {"K": 1.0, "Q": 1.06, "R": 1.2, "B": 1.1, "N": 1.14, "P": 1.24}
WIDTH = 1.17
SETS = ("lacquer", "royal", "friends")


def outline(path, color):
    """Bold ink line around the silhouette, then downscale."""
    img = Image.open(path).convert("RGBA")
    alpha = img.getchannel("A")
    solid = alpha.point(lambda v: 255 if v > 110 else 0)
    ring = solid.filter(ImageFilter.MaxFilter(13)).filter(ImageFilter.GaussianBlur(0.8))
    ink = Image.new("RGBA", img.size, color + (0,))
    ink.putalpha(ring)
    shadow = Image.new("RGBA", img.size, (25, 10, 0, 0))
    base = ring.transform(img.size, Image.AFFINE, (1, 0, -10, 0, 1, -12))
    shadow.putalpha(base.filter(ImageFilter.GaussianBlur(8)).point(lambda v: int(v * 0.38)))
    shadow.alpha_composite(ink)
    shadow.alpha_composite(img)
    shadow.resize((OUT_SIZE, OUT_SIZE), Image.LANCZOS).save(path, optimize=True)


def render(color, kind, style):
    global TRIM
    scene = r.reset(SIZE, SIZE, 48)
    TRIM = gold_material() if style == "royal" else None
    # Bright ivory against blue-black keeps both sides clear of the brown board.
    if color == "w":
        mat = wood("ivory", ("fff0d2", "fff7e6", "fffdf6"), (3.0, 3.0, 0.45), rough=0.2, coat=1.0, warp=1.2)
    else:
        mat = wood("ebony", ("15131d", "1f1b29", "2c2638"), (3.0, 3.0, 0.45), rough=0.18, coat=1.0, warp=1.2)
    BUILD[kind](mat)
    if style == "friends" and kind in FACES:
        eyes(*FACES[kind])
    root = bpy.data.objects.new("root", None)
    scene.collection.objects.link(root)
    for obj in list(scene.collection.objects):
        if obj != root and obj.parent is None:
            obj.parent = root
    root.scale = (SCALE[kind] * WIDTH, SCALE[kind] * WIDTH, SCALE[kind])

    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1.0, 0.86, 0.7, 1)
    bg.inputs["Strength"].default_value = 0.8 if color == "w" else 0.55
    scene.world = world
    scene.render.film_transparent = True
    r.area("key", (-4.0, -4.5, 5.5), 2.2, 430, (1.0, 0.95, 0.85))
    r.area("fill", (5.0, -4.0, 1.5), 4.0, 50, (0.8, 0.88, 1.0))
    r.area("rim", (3.5, 2.5, 3.5), 1.2, 320 if color == "w" else 620, (1.0, 0.82, 0.55))
    r.area("edge", (-4.0, 2.0, 2.5), 1.0, 40 if color == "w" else 330, (0.6, 0.75, 1.0))

    frame = 3.42
    cam = bpy.data.cameras.new("cam")
    cam.type, cam.ortho_scale = "ORTHO", frame
    obj = bpy.data.objects.new("cam", cam)
    scene.collection.objects.link(obj)
    centre_z = (frame / 2 - 0.45) / math.cos(TILT)
    obj.location = (0, -12 * math.cos(TILT), centre_z + 12 * math.sin(TILT))
    obj.rotation_euler = (math.pi / 2 - TILT, 0, 0)
    scene.camera = obj
    path = os.path.join(r.OUT, "pieces", style, f"{color}{kind}.png")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    outline(path, (58, 26, 10) if color == "w" else (20, 6, 2))


if __name__ == "__main__":
    only = os.environ.get("PIECES")
    for style in os.environ.get("SETS", ",".join(SETS)).split(","):
        for c in "wb":
            for k in "KQRBNP":
                if not only or c + k in only.split(","):
                    render(c, k, style)
