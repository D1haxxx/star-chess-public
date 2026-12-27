"""Renders the chunky interface icons (gold star, clock, pawn badge, trophy, flag)."""
import math
import os

import bpy

import render_set as r
import render_toon as t
from render_set import arc, lathe, sphere


def material(name, color, rough=0.25, metal=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = r.srgb(color)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Coat Weight"].default_value = 0.6
    return mat


def prism(points, depth, mat, y=0.0, bevel=0.1, segments=5):
    """Extrudes an (x, z) outline towards the viewer and rounds its edges."""
    n = len(points)
    verts = [(x, y - depth / 2, z) for x, z in points] + [(x, y + depth / 2, z) for x, z in points]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    faces += [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    obj = r.add_object("prism", verts, faces, mat)
    mod = obj.modifiers.new("bevel", "BEVEL")
    mod.width, mod.segments, mod.limit_method = bevel, segments, "ANGLE"
    return obj


def star_points(outer, inner, cz):
    return [((outer if i % 2 == 0 else inner) * math.cos(math.pi / 2 + i * math.pi / 5),
             cz + (outer if i % 2 == 0 else inner) * math.sin(math.pi / 2 + i * math.pi / 5)) for i in range(10)]


def star():
    gold = material("gold", "ffb224", 0.2, 0.85)
    face = material("face", "ffd75a", 0.16, 0.6)
    prism(star_points(1.45, 0.72, 1.4), 0.5, gold, bevel=0.17, segments=8)
    prism(star_points(0.98, 0.5, 1.4), 0.2, face, y=-0.27, bevel=0.1)
    white = material("glint", "fffbe8", 0.1)
    sphere(0.1, (-0.3, -0.46, 1.78), white, 1.5)
    sphere(0.05, (-0.45, -0.44, 1.52), white)


def circle(rad, cz, n=64):
    return [(rad * math.cos(i / n * math.tau), cz + rad * math.sin(i / n * math.tau)) for i in range(n)]


def clock():
    prism(circle(1.35, 1.4), 0.55, material("rim", "e8a62c", 0.22, 0.85), bevel=0.16)
    prism(circle(1.05, 1.4), 0.1, material("dial", "fff3d8", 0.35), y=-0.29, bevel=0.03)
    ink = material("ink", "3a1a0a", 0.3)
    prism([(-0.09, 1.34), (0.09, 1.34), (0.07, 2.2), (-0.07, 2.2)], 0.1, ink, y=-0.37, bevel=0.04)
    prism([(-0.02, 1.3), (0.68, 1.3), (0.66, 1.46), (-0.02, 1.5)], 0.1, ink, y=-0.37, bevel=0.04)
    sphere(0.15, (0, -0.42, 1.4), ink)


def profile():
    ivory = material("ivory", "fff0cf", 0.2)
    lathe([(0, 0.1), (1.2, 0.1)] + arc(1.2, 0.1, 0.45, 1.45, 0.25) + [(0, 1.45)], material("coat", "3f7fd6", 0.22))
    sphere(0.72, (0, 0, 2.02), ivory)


def trophy():
    gold = material("gold", "ffbb2e", 0.2, 0.9)
    lathe([(0, 0.0), (0.82, 0.0)] + arc(0.82, 0.0, 0.7, 0.35, 0.08) + [(0.2, 0.45), (0.16, 0.9)]
          + arc(0.2, 0.95, 0.95, 2.0, 0.22) + [(1.0, 2.55), (1.07, 2.62), (0.98, 2.72), (0.86, 2.6), (0.8, 2.1), (0, 1.7)], gold)
    for side in (-1, 1):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.5, minor_radius=0.12, location=(side * 1.02, 0, 2.05), rotation=(math.pi / 2, 0, 0))
        bpy.context.active_object.data.materials.append(gold)
        bpy.ops.object.shade_smooth()


def flag():
    pole = material("pole", "b86a2c", 0.3)
    lathe([(0, 0), (0.13, 0)] + [(0.13, 2.75), (0, 2.8)], pole).location.x = -0.95
    sphere(0.22, (-0.95, 0, 2.86), material("knob", "ffc23a", 0.2, 0.9))
    cloth = [(-0.9, 2.65), (-0.35, 2.82), (0.3, 2.55), (1.25, 2.7), (1.1, 1.95), (1.22, 1.25), (0.3, 1.1), (-0.35, 1.38), (-0.9, 1.2)]
    prism(cloth, 0.22, material("cloth", "e8503a", 0.3), bevel=0.08)


ICONS = {"star": star, "clock": clock, "profile": profile, "trophy": trophy, "flag": flag}


def render(name):
    scene = r.reset(512, 512, 48)
    ICONS[name]()
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1.0, 0.86, 0.7, 1)
    bg.inputs["Strength"].default_value = 0.75
    scene.world = world
    scene.render.film_transparent = True
    r.area("key", (-4.0, -5.0, 5.0), 2.2, 420, (1.0, 0.95, 0.85))
    r.area("rim", (3.5, 2.0, 3.5), 1.2, 300, (1.0, 0.82, 0.55))
    tilt = math.radians(10)
    cam = bpy.data.cameras.new("cam")
    cam.type, cam.ortho_scale = "ORTHO", 3.4
    obj = bpy.data.objects.new("cam", cam)
    scene.collection.objects.link(obj)
    obj.location = (0, -12 * math.cos(tilt), 1.45 + 12 * math.sin(tilt))
    obj.rotation_euler = (math.pi / 2 - tilt, 0, 0)
    scene.camera = obj
    path = os.path.join(r.OUT, "icons", f"{name}.png")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    t.OUT_SIZE = 160
    t.outline(path, (58, 26, 10))


if __name__ == "__main__":
    for name in ICONS:
        render(name)
