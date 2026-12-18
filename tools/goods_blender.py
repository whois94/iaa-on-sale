"""Blender portion of the offline asset compiler, run by goods.py."""

import bpy
from math import sin, cos, pi
from mathutils import Vector
from pathlib import Path
import sys

# Atlas rectangles, in pixels, with downward Y.
FRONT = (6, 5, 306, 325)
TOP = (11, 335, 149, 473)
BAND = (169, 341, 503, 468)
SIDE = (318, 5, 506, 325)
MAIN, DARK, LIGHT, ACCENT, CREAM, INK, SILVER, METAL, DEEP, HONEY = range(10)
OUT = Path("public/goods").resolve()
OUT.mkdir(exist_ok=True, parents=True)


def uv(tile, u=0, v=0):
    if isinstance(tile, int):
        return ((24 + tile * 48) / 512, 16 / 512)
    a, b, c, d = tile
    return ((a + (c - a) * u) / 512, 1 - (d + (b - d) * v) / 512)


class Package:
    def __init__(self):
        self.points = []
        self.faces = []
        self.uvs = []
        self.smooth = []

    def add(self, point):
        self.points.append(point)
        return len(self.points) - 1

    def face(self, face, coords, smooth=False):
        self.faces.append(face)
        self.uvs.extend(coords if isinstance(coords, list) else [uv(coords)] * len(face))
        self.smooth.append(smooth)

    def quad(self, a, b, c, d, tile):
        self.face((a, b, c, d), [uv(tile, 0, 0), uv(tile, 1, 0), uv(tile, 1, 1), uv(tile, 0, 1)])

    def lathe(self, profile, top=TOP, n=24, x0=0, y0=0):
        """A separate UV for each hemisphere keeps the logo undistorted front-on."""
        angles = [(i / n - 0.25) * 2 * pi for i in range(n)]
        prev = []
        for z, r, tile in profile:
            row = [self.add((x0 + r * sin(a), y0 - r * cos(a), z)) for a in angles]
            if prev:
                for i in range(n):
                    j = (i + 1) % n
                    if tile == FRONT:
                        sign = 1 if i < n / 2 else -1
                        s = 0.5 + sign * 0.5 * sin(angles[i])
                        t = 0.5 + sign * 0.5 * sin(angles[j])
                        coords = [uv(tile, s, 0), uv(tile, t, 0), uv(tile, t, 1), uv(tile, s, 1)]
                    else:
                        coords = tile
                    self.face((prev[i], prev[j], row[j], row[i]), coords, True)
            else:
                self.face(tuple(reversed(row)), MAIN)
            prev = row
        self.face(tuple(prev), [uv(top, 0.5 + sin(a) * 0.5, 0.5 - cos(a) * 0.5) for a in angles])

    def carton(self, profile, top, cut=0.022):
        """Planar panels with chamfered edges, including the milk carton's gable."""
        prev = []
        for z, hw, hd, tile in profile:
            b = min(hd * 0.6, cut)
            points = [
                (-hw + b, -hd),
                (hw - b, -hd),
                (hw, -hd + b),
                (hw, hd - b),
                (hw - b, hd),
                (-hw + b, hd),
                (-hw, hd - b),
                (-hw, -hd + b),
            ]
            row = [self.add((x, y, z)) for x, y in points]
            if prev:
                for i in range(8):
                    j = (i + 1) % 8
                    panel = tile
                    if not isinstance(tile, int):
                        panel = (tile, MAIN, SIDE if tile == FRONT else MAIN, MAIN)[i % 4]
                    self.quad(prev[i], prev[j], row[j], row[i], panel)
            else:
                self.face(tuple(reversed(row)), DARK)
            prev = row
        self.face(tuple(prev), [uv(top, 0.5 + x / (2 * hw), 0.5 + y / (2 * hd)) for x, y in points])

    def chips(self):
        # A pillow pouch with tapering ends, folded seams and a rippled crimp.
        cuts = 16
        edges = []
        for sign in [-1, 1]:
            prev = []
            for z, w, depth, v, tile in [
                (0, 0.33, 0.012, 0, DARK),
                (0.048, 0.33, 0.012, 0, DARK),
                (0.10, 0.314, 0.076, 0, MAIN),
                (0.256, 0.306, 0.20, 0.205, FRONT),
                (0.46, 0.315, 0.23, 0.47, FRONT),
                (0.678, 0.307, 0.20, 0.76, FRONT),
                (0.84, 0.316, 0.074, 1, FRONT),
                (0.902, 0.33, 0.012, 1, MAIN),
                (0.95, 0.33, 0.012, 1, DARK),
            ]:
                row = []
                for i in range(cuts + 1):
                    u = i / cuts
                    x = -sign * w * (2 * u - 1)
                    if depth < 0.02:
                        y = 0 if i in (0, cuts) else sign * depth * (1 + i % 2)
                    else:
                        y = sign * depth * (sin(pi * u) ** 0.58) * (1 + 0.035 * sin(i * 2 + z * 6))
                    row.append(self.add((x, y, z)))
                if prev:
                    for i in range(cuts):
                        panel = LIGHT if tile == DARK and i % 2 else tile
                        u0, u1 = i / cuts, (i + 1) / cuts
                        self.face(
                            (prev[i], prev[i + 1], row[i + 1], row[i]),
                            [uv(panel, u0, v0), uv(panel, u1, v0), uv(panel, u1, v), uv(panel, u0, v)],
                            depth > 0.02,
                        )
                else:
                    edges.append(row)
                prev, v0 = row, v
            edges.append(row)
        for a, b in [(edges[1], edges[3]), (edges[2], edges[0])]:
            for i in range(cuts):
                self.face((a[i], a[i + 1], b[cuts - i - 1], b[cuts - i]), DARK)

    def model(self, kind, png):
        origin = Vector(tuple((min(col) + max(col)) * 0.5 for col in zip(*self.points)))
        mesh = bpy.data.meshes.new(kind)
        mesh.from_pydata([Vector(p) - origin for p in self.points], [], self.faces)
        layer = mesh.uv_layers.new(name="Label")
        for loop, coord in zip(layer.data, self.uvs, strict=True):
            loop.uv = coord
        for face, smooth in zip(mesh.polygons, self.smooth, strict=True):
            face.use_smooth = smooth
        mesh.update()
        obj = bpy.data.objects.new(kind, mesh)
        bpy.context.collection.objects.link(obj)
        mat = bpy.data.materials.new(kind)
        mat.use_nodes = True
        mat.use_backface_culling = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Roughness"].default_value = 0.52
        texture = mat.node_tree.nodes.new("ShaderNodeTexImage")
        texture.image = bpy.data.images.load(str(png))
        mat.node_tree.links.new(texture.outputs["Color"], bsdf.inputs["Base Color"])
        obj.data.materials.append(mat)
        return obj


def build(kind):
    m = Package()
    if kind == "milk":
        m.carton(
            [
                (0, 0.273, 0.225, 0),
                (0.02, 0.29, 0.245, DARK),
                (0.699, 0.29, 0.245, FRONT),
                (0.73, 0.29, 0.245, CREAM),
                (0.907, 0.29, 0.02, BAND),
                (0.98, 0.29, 0.02, LIGHT),
            ],
            MAIN,
        )
        start = len(m.points)
        m.lathe(
            [(0, 0.069, 0), (0.054, 0.069, LIGHT), (0.06, 0.063, CREAM)], MAIN, n=16, x0=0.119, y0=-0.093
        )
        # Tilt the cap onto the sloping panel.
        for i in range(start, len(m.points)):
            x, y, z = m.points[i]
            m.points[i] = (
                x,
                -0.125 + (y + 0.093) * 0.785 - z * 0.62,
                0.816 + (y + 0.093) * 0.62 + z * 0.785,
            )
    elif kind == "oats":
        m.carton(
            [
                (0, 0.29, 0.21, 0),
                (0.018, 0.32, 0.235, DARK),
                (0.86, 0.32, 0.235, FRONT),
                (0.89, 0.32, 0.235, LIGHT),
                (0.905, 0.302, 0.22, MAIN),
            ],
            TOP,
        )
    elif kind == "chips":
        m.chips()
    elif kind == "jam":
        m.lathe(
            [
                (0, 0.244, 0),
                (0.029, 0.28, DARK),
                (0.064, 0.289, MAIN),
                (0.09, 0.29, LIGHT),
                (0.57, 0.29, FRONT),
                (0.598, 0.29, LIGHT),
                (0.64, 0.25, DARK),
                (0.665, 0.25, CREAM),
                (0.678, 0.30, LIGHT),
                (0.732, 0.30, MAIN),
                (0.76, 0.282, LIGHT),
            ]
        )
    elif kind == "tea":
        m.lathe(
            [
                (0, 0.216, 0),
                (0.035, 0.26, DARK),
                (0.089, 0.264, MAIN),
                (0.114, 0.25, LIGHT),
                (0.132, 0.268, MAIN),
                (0.165, 0.268, LIGHT),
                (0.173, 0.259, MAIN),
                (0.195, 0.275, DARK),
                (0.665, 0.275, FRONT),
                (0.69, 0.26, LIGHT),
                (0.705, 0.27, DARK),
                (0.742, 0.265, MAIN),
                (0.846, 0.165, LIGHT),
                (0.864, 0.133, MAIN),
                (0.91, 0.133, DARK),
                (0.915, 0.15, CREAM),
                (0.99, 0.15, ACCENT),
                (1.019, 0.14, CREAM),
            ]
        )
    elif kind == "cola":
        m.lathe(
            [
                (0, 0.213, 0),
                (0.025, 0.24, METAL),
                (0.039, 0.238, SILVER),
                (0.065, 0.269, DARK),
                (0.09, 0.28, MAIN),
                (0.72, 0.28, FRONT),
                (0.752, 0.269, MAIN),
                (0.79, 0.232, DARK),
                (0.798, 0.244, METAL),
                (0.821, 0.244, SILVER),
                (0.824, 0.223, SILVER),
                (0.815, 0.215, METAL),
            ]
        )
    else:
        raise ValueError(kind)
    return m


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 1
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = 256
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0.6
    scene.world = bpy.data.worlds.new("Softbox")
    scene.world.color = (0.53, 0.53, 0.53)
    bpy.ops.object.camera_add(location=(1.5, -4.5, 1.55))
    cam = scene.camera = bpy.context.object
    cam.data.type = "ORTHO"
    cam.rotation_euler = (-cam.location).to_track_quat("-Z", "Y").to_euler()
    for loc, power, size in [((-2, -3.8, 2.7), 218, 4), ((2, 1.6, 2.7), 95, 3)]:
        bpy.ops.object.light_add(type="AREA", location=loc)
        light = bpy.context.object
        light.data.energy = power
        light.data.size = size
        light.rotation_euler = (-light.location).to_track_quat("-Z", "Y").to_euler()
    return scene


temp, *kinds = sys.argv[sys.argv.index("--") + 1 :]
scene = setup()
for k in kinds:
    obj = build(k).model(k, Path(temp) / (k + ".png"))
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / (k + ".glb")),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    to_camera = scene.camera.matrix_world.inverted()
    extents = [max(abs((to_camera @ v.co)[i]) for v in obj.data.vertices) for i in (0, 1)]
    scene.camera.data.ortho_scale = max(extents) * 2.10
    scene.render.filepath = str(OUT / (k + ".png"))
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(obj, do_unlink=True)
