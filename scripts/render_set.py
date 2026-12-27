"""Path-traces the wooden Staunton set and board in Blender.

    pip install bpy pillow
    python scripts/render_set.py [pieces] [board] [panel]
"""
import math
import os
import sys

import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "src")
TILT = math.radians(22)


def reset(width, height, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    return scene


def srgb(hexcode):
    c = [int(hexcode[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return [(v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c] + [1]


def wood(name, colors, scale, offset=(0, 0, 0), emit=False, rough=0.3, coat=0.5, warp=2.2, angle=0.0):
    """Grain is noise stretched along one axis, layered into fine lines and broad figure."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    coord = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = scale
    mapping.inputs["Location"].default_value = offset
    mapping.inputs["Rotation"].default_value = (0, 0, angle)
    links.new(coord.outputs["Object"], mapping.inputs["Vector"])

    def noise(s, detail, distortion):
        n = nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = s
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = 0.6
        n.inputs["Distortion"].default_value = distortion
        links.new(mapping.outputs["Vector"], n.inputs["Vector"])
        return n.outputs["Fac"]

    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "FLOAT"
    mix.inputs["Factor"].default_value = 0.45
    links.new(noise(1.0, 6, warp), mix.inputs["A"])
    links.new(noise(3.4, 9, 0.4), mix.inputs["B"])
    ramp = nodes.new("ShaderNodeValToRGB")
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0.36, srgb(colors[0])
    els[1].position, els[1].color = 0.64, srgb(colors[2])
    els.new(0.5).color = srgb(colors[1])
    links.new(mix.outputs["Result"], ramp.inputs["Fac"])

    out = nodes.new("ShaderNodeOutputMaterial")
    if emit:
        shader = nodes.new("ShaderNodeEmission")
        links.new(ramp.outputs["Color"], shader.inputs["Color"])
    else:
        shader = nodes.new("ShaderNodeBsdfPrincipled")
        links.new(ramp.outputs["Color"], shader.inputs["Base Color"])
        shader.inputs["Roughness"].default_value = rough
        shader.inputs["Coat Weight"].default_value = coat
        shader.inputs["Coat Roughness"].default_value = 0.12
    links.new(shader.outputs[0], out.inputs["Surface"])
    return mat


def add_object(name, verts, faces, mat, smooth_angle=38):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.set_sharp_from_angle(angle=math.radians(smooth_angle))
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def lathe(profile, mat, steps=128):
    """Revolves (radius, height) points around the vertical axis."""
    verts, faces = [], []
    for r, z in profile:
        for i in range(steps):
            a = i / steps * math.tau
            verts.append((r * math.cos(a), r * math.sin(a), z))
    for j in range(len(profile) - 1):
        for i in range(steps):
            a, b = j * steps + i, j * steps + (i + 1) % steps
            faces.append((a, b, b + steps, a + steps))
    return add_object("turned", verts, faces, mat)


def arc(r0, z0, r1, z1, bulge=0.0, n=18):
    return [(r0 + (r1 - r0) * i / n + math.sin(math.pi * i / n) * bulge, z0 + (z1 - z0) * i / n) for i in range(n + 1)]


def disc(z, r, h, mat, bulge=None):
    """A rounded collar ring."""
    b = h * 0.45 if bulge is None else bulge
    lathe([(0, z)] + arc(r - b, z, r - b, z + h, b) + [(0, z + h)], mat)


def sphere(r, loc, mat, sz=1.0):
    lathe([(max(0.0, r * math.sin(math.pi * i / 32)), -r * sz * math.cos(math.pi * i / 32)) for i in range(33)], mat, 64).location = loc


def foot(r, mat):
    lathe(
        [(0, 0.0), (r - 0.035, 0.0), (r - 0.008, 0.012), (r, 0.04)]
        + arc(r, 0.04, r, 0.13, 0.008)
        + [(r - 0.02, 0.15), (r - 0.06, 0.155)]
        + arc(r - 0.06, 0.155, r - 0.06, 0.25, 0.048)
        + [(r - 0.11, 0.262)]
        + arc(r - 0.11, 0.262, r - 0.14, 0.34, 0.022)
        + [(0, 0.34)],
        mat,
    )


def stem(r0, z0, r1, z1, mat, waist=-0.085):
    lathe([(0, z0)] + arc(r0, z0, r1, z1, waist, 40) + [(0, z1)], mat)


def box(size, loc, mat, rot=(0, 0, 0), bevel=0.02):
    x, y, z = (s / 2 for s in size)
    verts = [(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    obj = add_object("box", verts, faces, mat)
    obj.location, obj.rotation_euler = loc, rot
    mod = obj.modifiers.new("bevel", "BEVEL")
    mod.width, mod.segments = bevel, 4
    return obj


def pawn(m):
    foot(0.64, m)
    stem(0.47, 0.33, 0.2, 1.05, m)
    disc(1.02, 0.39, 0.095, m)
    disc(1.11, 0.27, 0.05, m)
    sphere(0.335, (0, 0, 1.45), m)


def rook(m):
    foot(0.73, m)
    stem(0.57, 0.33, 0.41, 1.22, m, -0.06)
    disc(1.2, 0.52, 0.09, m)
    lathe([(0, 1.29), (0.41, 1.29)] + arc(0.41, 1.29, 0.55, 1.45, -0.02) + [(0.565, 1.47), (0.565, 1.6), (0.545, 1.62), (0, 1.62)], m)
    for i in range(6):
        a0 = i / 6 * math.tau + 0.17
        a1 = (i + 1) / 6 * math.tau - 0.17
        n = 14
        ring = [(a0 + (a1 - a0) * k / n) for k in range(n + 1)]
        verts = [(r * math.cos(a), r * math.sin(a), z) for a in ring for r, z in ((0.37, 1.61), (0.562, 1.61), (0.562, 1.86), (0.37, 1.86))]
        faces = [(k * 4 + j, k * 4 + (j + 1) % 4, k * 4 + 4 + (j + 1) % 4, k * 4 + 4 + j) for k in range(n) for j in range(4)]
        faces += [(3, 2, 1, 0), tuple(n * 4 + j for j in range(4))]
        obj = add_object("merlon", verts, faces, m)
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width, mod.segments, mod.limit_method = 0.018, 3, "ANGLE"


def bishop(m):
    foot(0.69, m)
    stem(0.52, 0.33, 0.19, 1.34, m)
    disc(1.31, 0.44, 0.09, m)
    disc(1.4, 0.31, 0.06, m)
    disc(1.46, 0.23, 0.05, m)
    mitre = [(0, 1.5), (0.19, 1.51), (0.3, 1.6), (0.365, 1.74), (0.365, 1.87), (0.32, 2.01), (0.23, 2.15), (0.12, 2.26), (0.05, 2.3), (0, 2.31)]
    body = lathe(mitre, m)
    cutter = box((0.07, 0.9, 0.62), (0.17, -0.16, 2.04), m, (0, math.radians(38), 0), 0.0)
    cutter.hide_render = True
    mod = body.modifiers.new("slit", "BOOLEAN")
    mod.object, mod.operation = cutter, "DIFFERENCE"
    disc(2.28, 0.07, 0.04, m)
    sphere(0.095, (0, 0, 2.39), m)


def queen(m):
    foot(0.76, m)
    stem(0.58, 0.33, 0.22, 1.72, m)
    disc(1.69, 0.51, 0.095, m)
    disc(1.785, 0.36, 0.065, m)
    disc(1.85, 0.28, 0.05, m)
    lathe([(0, 1.9)] + arc(0.23, 1.9, 0.47, 2.38, -0.065, 30) + [(0.45, 2.4), (0.34, 2.39)] + arc(0.33, 2.39, 0.0, 2.55, 0.06), m)
    for i in range(10):
        a = i / 10 * math.tau + math.pi / 2
        sphere(0.082, (math.cos(a) * 0.415, math.sin(a) * 0.415, 2.43), m)
    disc(2.53, 0.1, 0.05, m)
    sphere(0.125, (0, 0, 2.66), m)


def king(m):
    foot(0.78, m)
    stem(0.6, 0.33, 0.24, 1.82, m)
    disc(1.79, 0.53, 0.095, m)
    disc(1.885, 0.38, 0.065, m)
    disc(1.95, 0.3, 0.05, m)
    lathe([(0, 2.0)] + arc(0.25, 2.0, 0.45, 2.44, -0.05, 30) + [(0.475, 2.47), (0.475, 2.52), (0.45, 2.54)] + arc(0.45, 2.54, 0.12, 2.68, 0.035) + [(0, 2.68)], m)
    disc(2.66, 0.14, 0.07, m)
    box((0.135, 0.12, 0.52), (0, 0, 2.96), m, bevel=0.028)
    box((0.42, 0.119, 0.135), (0, 0, 3.01), m, bevel=0.028)


# Side profile of the horse's head: cubic segments (x, height).
HEAD = [
    ((-0.38, 0.36), [((-0.38, 0.68), (-0.22, 0.88), (-0.02, 1.08)), ((0.04, 1.16), (0.02, 1.24), (-0.07, 1.25)),
     ((-0.2, 1.23), (-0.3, 1.1), (-0.44, 1.04)), ((-0.57, 1.0), (-0.71, 1.08), (-0.72, 1.2)),
     ((-0.73, 1.33), (-0.63, 1.4), (-0.58, 1.46)), ((-0.45, 1.63), (-0.32, 1.77), (-0.24, 1.94)),
     ((-0.21, 2.02), (-0.15, 2.06), (-0.1, 2.09)), ((-0.1, 2.18), (-0.09, 2.28), (-0.07, 2.4)),
     ((0.04, 2.33), (0.11, 2.25), (0.14, 2.14)), ((0.48, 2.07), (0.67, 1.72), (0.66, 1.3)),
     ((0.65, 0.98), (0.43, 0.8), (0.39, 0.64)), ((0.37, 0.52), (0.4, 0.44), (0.42, 0.36))])
]


def knight(m):
    foot(0.71, m)
    disc(0.31, 0.53, 0.1, m)
    start, segments = HEAD[0]
    outline, p0 = [], np.array(start)
    for c1, c2, p1 in segments:
        for t in np.linspace(0, 1, 60, endpoint=False):
            outline.append((1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * np.array(c1) + 3 * (1 - t) * t**2 * np.array(c2) + t**3 * np.array(p1))
        p0 = np.array(p1)
    outline.append(p0)
    pts = np.array(outline)
    a, b = pts, np.roll(pts, -1, axis=0)

    step = 0.008
    xs = np.arange(-0.78, 0.72, step)
    zs = np.arange(0.32, 2.45, step)
    gx, gz = np.meshgrid(xs, zs)
    grid = np.stack([gx.ravel(), gz.ravel()], axis=1)
    dist = np.empty(len(grid))
    inside = np.zeros(len(grid), bool)
    near = np.empty_like(grid)
    for s in range(0, len(grid), 4000):
        p = grid[s : s + 4000][:, None, :]
        ab = b - a
        t = np.clip(((p - a) * ab).sum(-1) / np.maximum((ab**2).sum(-1), 1e-12), 0, 1)
        q = a + t[..., None] * ab
        d = np.linalg.norm(p - q, axis=-1)
        i = d.argmin(1)
        dist[s : s + 4000] = d[np.arange(len(i)), i]
        near[s : s + 4000] = q[np.arange(len(i)), i]
        py, px = p[..., 1], p[..., 0]
        crosses = ((a[:, 1] > py) != (b[:, 1] > py)) & (px < (b[:, 0] - a[:, 0]) * (py - a[:, 1]) / np.where(b[:, 1] == a[:, 1], 1e-12, b[:, 1] - a[:, 1]) + a[:, 0])
        inside[s : s + 4000] = crosses.sum(1) % 2 == 1

    def seg(x0, z0, x1, z1):
        p0_, v = np.array((x0, z0)), np.array((x1 - x0, z1 - z0))
        t = np.clip(((grid - p0_) * v).sum(1) / (v**2).sum(), 0, 1)
        return np.linalg.norm(grid - p0_ - t[:, None] * v, axis=1)

    def bump(d, width, amount):
        return amount * np.exp(-((d / width) ** 2))

    edge = 0.24
    depth = 0.265 * np.sqrt(np.clip(1 - (1 - np.minimum(dist, edge) / edge) ** 2, 0, 1))
    depth *= np.clip(0.76 + (grid[:, 0] + 0.45) * 0.8, 0.76, 1.0)  # slimmer muzzle
    eye = np.linalg.norm(grid - (-0.19, 1.79), axis=1)
    depth += bump(seg(-0.25, 1.46, 0.0, 1.27), 0.14, 0.045)  # cheek
    depth += bump(seg(-0.3, 1.88, -0.07, 1.86), 0.035, 0.035)  # brow
    depth -= bump(eye, 0.062, 0.085)
    depth += bump(eye, 0.033, 0.07)
    depth -= bump(np.linalg.norm(grid - (-0.6, 1.25), axis=1), 0.04, 0.075)  # nostril
    depth -= bump(seg(-0.73, 1.14, -0.44, 1.17), 0.018, 0.06)  # mouth
    depth -= bump(seg(-0.045, 2.3, 0.02, 2.13), 0.028, 0.055)  # ear hollow
    for stroke in [(0.19, 2.0, 0.55, 1.83), (0.23, 1.79, 0.62, 1.57), (0.25, 1.56, 0.62, 1.31), (0.24, 1.33, 0.56, 1.08), (0.2, 1.11, 0.45, 0.88)]:
        depth -= bump(seg(*stroke), 0.02, 0.07)  # mane locks
    depth -= bump(np.minimum(seg(0.13, 2.08, 0.22, 1.6), seg(0.22, 1.6, 0.17, 0.92)), 0.022, 0.05)
    depth = np.maximum(depth, 0) * np.clip(dist / 0.014, 0, 1)

    nx, nz = len(xs), len(zs)
    where = np.where(inside[:, None], grid, near)
    depth = np.where(inside, depth, 0)
    cells = inside.reshape(nz, nx)
    keep = cells[:-1, :-1] | cells[1:, :-1] | cells[:-1, 1:] | cells[1:, 1:]
    verts, faces = [], []
    for side in (1, -1):
        base = len(verts)
        verts += [(x, -side * d, z) for (x, z), d in zip(where, depth)]
        for j, i in zip(*np.nonzero(keep)):
            q = base + j * nx + i
            quad = (q, q + 1, q + nx + 1, q + nx)
            faces.append(quad if side == 1 else quad[::-1])
    head = add_object("knight", verts, faces, m, 60)
    bpy.context.view_layer.objects.active = head
    head.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.0005)
    bpy.ops.object.mode_set(mode="OBJECT")
    for poly in head.data.polygons:
        poly.use_smooth = True
    smooth = head.modifiers.new("smooth", "SMOOTH")
    smooth.factor, smooth.iterations = 0.5, 6
    head.scale.y = 1.08
    head.rotation_euler.z = math.radians(16)


def area(name, loc, size, energy, color=(1, 1, 1)):
    light = bpy.data.lights.new(name, "AREA")
    light.size, light.energy, light.color = size, energy, color
    obj = bpy.data.objects.new(name, light)
    obj.location = loc
    direction = np.array((0, 0, 1.3)) - np.array(loc)
    obj.rotation_euler = (math.acos(direction[2] / -np.linalg.norm(direction)), 0, math.atan2(direction[0], -direction[1]))
    bpy.context.scene.collection.objects.link(obj)


BUILD = {"K": king, "Q": queen, "R": rook, "B": bishop, "N": knight, "P": pawn}
# Small pieces are enlarged a little so they read well on a phone.
SCALE = {"K": 1.0, "Q": 1.01, "R": 1.08, "B": 1.04, "N": 1.1, "P": 1.13}


def render_piece(color, kind):
    scene = reset(384, 384, 96)
    if color == "w":
        mat = wood("boxwood", ("dcbb84", "efd9ae", "f8ebcb"), (5.5, 5.5, 0.55), rough=0.3, coat=0.6)
    else:
        mat = wood("ebony", ("0b0605", "1c100b", "352013"), (5.5, 5.5, 0.55), rough=0.22, coat=1.0)
    BUILD[kind](mat)
    s = SCALE[kind]
    root = bpy.data.objects.new("root", None)
    scene.collection.objects.link(root)
    for obj in list(scene.collection.objects):
        if obj != root:
            obj.parent = root
    root.scale = (s, s, s)

    bpy.ops.mesh.primitive_plane_add(size=12)
    bpy.context.active_object.is_shadow_catcher = True

    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.8, 0.75, 0.68, 1)
    bg.inputs["Strength"].default_value = 0.42
    scene.world = world
    scene.render.film_transparent = True
    area("key", (-4.5, -3.5, 7.0), 3.0, 420, (1.0, 0.95, 0.86))
    area("fill", (5.0, -4.0, 2.0), 4.0, 60, (0.88, 0.92, 1.0))
    area("rim", (3.5, 3.5, 4.0), 1.5, 260 if color == "b" else 110, (1.0, 0.9, 0.75))
    area("edge", (-4.0, 2.5, 2.5), 1.0, 130 if color == "b" else 30)

    frame = 3.3
    cam = bpy.data.cameras.new("cam")
    cam.type, cam.ortho_scale = "ORTHO", frame
    obj = bpy.data.objects.new("cam", cam)
    scene.collection.objects.link(obj)
    # Aim so every base sits at the same height near the bottom of the square.
    centre_z = (frame / 2 - 0.34) / math.cos(TILT)
    obj.location = (0, -12 * math.cos(TILT), centre_z + 12 * math.sin(TILT))
    obj.rotation_euler = (math.pi / 2 - TILT, 0, 0)
    scene.camera = obj
    scene.render.filepath = os.path.join(OUT, "pieces", f"{color}{kind}.png")
    bpy.ops.render.render(write_still=True)


def flat_camera(scene, size):
    cam = bpy.data.cameras.new("cam")
    cam.type, cam.ortho_scale = "ORTHO", size
    obj = bpy.data.objects.new("cam", cam)
    obj.location = (0, 0, 10)
    scene.collection.objects.link(obj)
    scene.camera = obj


def plank(x, y, w, h, mat):
    obj = add_object("plank", [(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [(0, 1, 2, 3)], mat)
    obj.location = (x, y, 0)


def render_board():
    scene = reset(1600, 1600, 8)
    scene.cycles.use_denoising = False
    rng = np.random.default_rng(11)
    for row in range(8):
        for col in range(8):
            light = (row + col) % 2 == 1
            offset = tuple(rng.uniform(-40, 40, 3))
            angle = rng.uniform(-0.08, 0.08)
            if light:  # maple
                mat = wood("m", ("c39a63", "d3ae77", "dfbe8a"), (0.9, 9.0, 1), offset, emit=True, warp=1.3, angle=angle)
            else:  # walnut
                mat = wood("w", ("6a4129", "845435", "9a6842"), (0.8, 7.5, 1), offset, emit=True, warp=2.6, angle=angle)
            plank(col - 3.5, row - 3.5, 0.994, 0.994, mat)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = srgb("4a2f1d")
    scene.world = world
    flat_camera(scene, 8)
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = os.path.join(OUT, "textures", "board.png")
    bpy.ops.render.render(write_still=True)


def render_panel():
    scene = reset(1024, 1024, 8)
    scene.cycles.use_denoising = False
    plank(0, 0, 8, 8, wood("p", ("140c08", "1d120c", "291a11"), (3.2, 0.22, 1), emit=True, warp=2.0))
    flat_camera(scene, 8)
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = os.path.join(OUT, "textures", "panel.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    wanted = sys.argv[1:] or ["pieces", "board", "panel"]
    os.makedirs(os.path.join(OUT, "textures"), exist_ok=True)
    if "board" in wanted:
        render_board()
    if "panel" in wanted:
        render_panel()
    if "pieces" in wanted:
        only = os.environ.get("PIECES")
        for color in "wb":
            for kind in "KQRBNP":
                if not only or color + kind in only.split(","):
                    render_piece(color, kind)
