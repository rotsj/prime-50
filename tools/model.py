"""Generate Prime50's original skinned instructor. Requires Python, NumPy & SciPy.
Run from the repository root with python tools/model.py.
The sculpt coordinates and curve control points below are in millimeters.
"""

import json
import struct
import sys
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.spatial import cKDTree

pi = np.pi
cos, sin, exp = np.cos, np.sin, np.exp
v = np.array
out = Path(sys.argv[1] if len(sys.argv) > 1 else "public/instructor.glb")

# All local axes are world aligned in the bind pose. +Z is forwards.
bones = {}


def bone(name, parent, x, y, z):
    bones[name] = (parent, v([x, y, z]) / 1000)


bone("Hips", None, 0, 940, 0)
bone("Spine", "Hips", 0, 1065, 0)
bone("Chest", "Spine", 0, 1235, 0)
bone("Neck", "Chest", 0, 1406, 0)
bone("Head", "Neck", 0, 1460, 0)
bone("Ponytail", "Head", 0, 1650, -70)
sides = [(-1, "Right"), (1, "Left")]
for sign, side in sides:
    bone(side + "UpperArm", "Chest", 172 * sign, 1368, 0)
    bone(side + "LowerArm", side + "UpperArm", 465 * sign, 1368, 0)
    bone(side + "Hand", side + "LowerArm", 718 * sign, 1368, 0)
    bone(side + "UpperLeg", "Hips", 95 * sign, 940, 0)
    bone(side + "LowerLeg", side + "UpperLeg", 95 * sign, 505, 0)
    bone(side + "Foot", side + "LowerLeg", 95 * sign, 85, 0)
    bone(side + "Toes", side + "Foot", 95 * sign, 42, 132)

materials = {
    "Skin": ("ffbf95", 0.65),
    "Top": ("ff7029", 0.64),
    "Accent": ("ff7029", 0.7),
    "Leggings": ("40404d", 0.73),
    "Trim": ("282631", 0.63),
    "Shoes": ("ff7029", 0.64),
    "Sole": ("fff4e8", 0.59),
    "Hair": ("734634", 0.51),
    "Eyes": ("79412a", 0.41),
    "Lashes": ("1c0c10", 0.65),
    "Lips": ("c35e52", 0.49),
}
shapes = {key: [] for key in materials}


def srgb(s):
    a = v([int(s[i : i + 2], 16) / 255 for i in [0, 2, 4]])
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def normal(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-10)


def export():
    glb = {
        "asset": {"version": "2.0", "generator": "Prime50"},
        "scene": 0,
        "scenes": [{"nodes": [0, len(bones)]}],
        "nodes": [],
        "meshes": [{"primitives": []}],
        "skins": [{"joints": list(range(len(bones))), "skeleton": 0, "inverseBindMatrices": 0}],
        "materials": [],
        "accessors": [],
        "bufferViews": [],
    }
    data = bytearray()

    def attr(arr, kind, dtype="f", normalize=False):
        a = np.asarray(arr, dtype=dtype)
        while len(data) % 4:
            data.append(0)
        idx = len(glb["bufferViews"])
        glb["bufferViews"].append({"buffer": 0, "byteOffset": len(data), "byteLength": a.nbytes})
        data.extend(a.tobytes())
        info = {
            "bufferView": idx,
            "count": len(a),
            "type": kind,
            "componentType": {"f": 5126, "B": 5121, "H": 5123, "I": 5125}[dtype],
        }
        if normalize:
            info["normalized"] = True
        if kind == "VEC3":
            info["min"] = a.min(0).tolist()
            info["max"] = a.max(0).tolist()
        glb["accessors"].append(info)
        return idx

    matrices = []
    for name, (parent, pos) in bones.items():
        node = {"name": name, "translation": (pos - (bones[parent][1] if parent else 0)).tolist()}
        kids = [i for i, (p, _) in enumerate(bones.values()) if p == name]
        if kids:
            node["children"] = kids
        glb["nodes"].append(node)
        matrix = np.eye(4)
        matrix[3, :3] = -pos
        matrices.append(matrix)
    attr(matrices, "MAT4")
    glb["nodes"].append({"name": "Instructor", "skin": 0, "mesh": 0})
    for mat, batch in shapes.items():
        if not batch:
            continue
        rgb, rough = materials[mat]
        mid = len(glb["materials"])
        glb["materials"].append(
            {
                "name": mat,
                "pbrMetallicRoughness": {
                    "baseColorFactor": [*srgb(rgb), 1],
                    "metallicFactor": 0,
                    "roughnessFactor": rough,
                },
            }
        )
        positions, normals, joints, weights, colors, indices = zip(*batch)
        offsets = np.cumsum([0] + [len(p) for p in positions[:-1]])
        index = np.concatenate([f + o for f, o in zip(indices, offsets)]).ravel()
        p = np.concatenate(positions)
        attrib = {
            "POSITION": attr(p / 1000, "VEC3"),
            "NORMAL": attr(np.concatenate(normals), "VEC3"),
            "JOINTS_0": attr(np.concatenate(joints), "VEC4", "B"),
            "WEIGHTS_0": attr(np.concatenate(weights), "VEC4", "B", True),
            "COLOR_0": attr(np.concatenate(colors), "VEC4", "B", True),
        }
        glb["meshes"][0]["primitives"].append(
            {
                "material": mid,
                "indices": attr(index, "SCALAR", "H" if len(p) < 65536 else "I"),
                "attributes": attrib,
            }
        )
        print(mat, len(p), "vertices", len(index) // 3, "triangles")
    while len(data) % 4:
        data.append(0)
    glb["buffers"] = [{"byteLength": len(data)}]
    js = json.dumps(glb, separators=(",", ":")).encode("utf-8")
    js += b" " * (-len(js) % 4)
    out.write_bytes(
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(js) + len(data), len(js), b"JSON")
        + js
        + struct.pack("<I4s", len(data), b"BIN\0")
        + data
    )


def mix(a, b, x):
    return (1 - x) * a + x * b


def ease(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def gauss(x, c, r):
    return exp(-(((x - c) / r) ** 2))


def paint(value):
    return srgb(value) if isinstance(value, str) else value


def grid(mat, bind, points, color=1.0, flip=False, wrap=True):
    # Ordered radial rows give watertight rings with area weighted vertex normals.
    m, n = points.shape[:2]
    p = points.reshape(-1, 3)
    idx = np.arange(len(p)).reshape(m, n)
    i, j = idx[:-1].ravel(), np.roll(idx[:-1], -1, axis=1).ravel()
    f = np.concatenate([np.stack([i, j, i + n], 1), np.stack([i + n, j, j + n], 1)])
    if not wrap:
        f = f.reshape(-1, n, 3)[:, :-1].reshape(-1, 3)
    if flip:
        f = f[:, ::-1]
    normal_faces = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    f = f[np.linalg.norm(normal_faces, axis=1) > 1.0e-4]
    normal_faces = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    normals = np.zeros_like(p, dtype=float)
    for k in range(3):
        np.add.at(normals, f[:, k], normal_faces)
    if mat == "Leggings":
        # The two centerline rings are coincident. Average their normals
        # analytically by cancelling their opposing lateral components.
        normals[abs(p[:, 0]) < 0.01, 0] = 0
    normals = normal(normals)
    if isinstance(bind, str):
        bind = {bind: 1}
    if callable(bind):
        bind = bind(*p.T)
    w = np.stack([np.broadcast_to(weight, len(p)) for weight in bind.values()], axis=-1)
    joints = np.broadcast_to([list(bones).index(key) for key in bind], w.shape)
    pad = [[0, 0], [0, max(0, 4 - w.shape[1])]]
    top = np.argsort(-w, axis=-1)[:, :4]
    w = np.pad(np.take_along_axis(w, top, axis=-1), pad)
    joints = np.pad(np.take_along_axis(joints, top, axis=-1), pad)
    w = np.rint(w / w.sum(1, keepdims=True) * 255).astype(int)
    w[:, 0] += 255 - w.sum(1)
    c = np.ones((len(p), 4))
    if callable(color):
        color = color(*p.T)
    c[:, :3] = np.reshape(paint(color), (-1, 3)) if np.ndim(paint(color)) > 0 else color
    c = np.rint(np.clip(c, 0, 1) * 255)
    used, reindexed = np.unique(f.ravel(), return_inverse=True)
    shapes[mat].append((p[used], normals[used], joints[used], w[used], c[used], reindexed.reshape(-1, 3)))


def sequence(controls, k=2):
    a = v(controls, dtype=float)
    t = np.arange(len(a))
    return CubicSpline(t, a, bc_type="natural")(np.linspace(0, len(a) - 1, (len(a) - 1) * k + 1))


def mesh(x, y, z):
    return np.stack(np.broadcast_arrays(x, y, z), axis=-1)


def circle(n):
    return np.arange(n) * 2 * pi / n


def oval(mat, bind, pos, r, color=1.0, n=18, m=12, rot=0):
    a = circle(n)
    b = np.linspace(-pi / 2 + 0.001, pi / 2 - 0.001, m)[:, None]
    x, y, z = mesh(sin(a) * cos(b), sin(b), cos(a) * cos(b)).transpose(2, 0, 1)
    x, y, z = x * r[0], y * r[1], z * r[2]
    grid(mat, bind, mesh(x * cos(rot) - y * sin(rot), y * cos(rot) + x * sin(rot), z) + v(pos), color)


def strand(mat, bind, knots, color=1.0, n=10, k=2, axis=(0, 0, 1)):
    row = sequence(knots, k)
    path = row[:, :3]
    tangent = normal(np.gradient(path, axis=0))
    u = normal(np.cross(tangent, v(axis)))
    z = normal(np.cross(u, tangent))
    a = circle(n)[:, None]
    r = row[:, 3, None, None]
    s = row[:, 4, None, None] if row.shape[1] > 4 else r
    p = path[:, None] + u[:, None] * sin(a) * r + z[:, None] * cos(a) * s
    if mat == "Hair":
        # Faint warm streaks follow the direction of each sculpted lock.
        shade = 0.94 + 0.055 * cos(5 * a) + 0.035 * cos(7 * a)
        color = np.broadcast_to(shade * color * v([1, 0.98, 0.955]), p.shape)
    grid(mat, bind, p, color)


def profile(controls, n=32, k=2):
    y, w, d, z = sequence(controls, k).T[:, :, None]
    a = circle(n)
    return mesh(sin(a) * w, y, cos(a) * d + z)


def torso(x, y, z):
    hip = ease(y, 975, 1130)
    rib = ease(y, 1120, 1260)
    neck = ease(y, 1370, 1440)
    head = ease(y, 1430, 1490)
    return {
        "Hips": 1 - hip,
        "Spine": hip * (1 - rib),
        "Chest": rib * (1 - neck),
        "Neck": neck * (1 - head),
        "Head": head,
    }


# A continuous abdominal curve under the bra and waistband.
grid(
    "Skin",
    torso,
    profile(
        [
            (1020, 132, 88, 0),
            (1069, 121, 79, 1),
            (1104, 116, 76, 2),
            (1147, 122, 80, 2),
            (1200, 133, 91, 2),
            (1221, 117, 78, 0),
        ]
    ),
    lambda x, y, z: (
        (0.75 + 0.25 * gauss(y, 1108, 43) - 0.28 * gauss(y, 1096, 5) * gauss(x, 0, 4) * ease(z, 40, 65))[:, None]
        * v([1, 0.96, 0.96])
    ),
)
# Neck leading continuously into shoulders
grid(
    "Skin",
    torso,
    profile(
        [
            (1230, 140, 82, 3),
            (1300, 153, 89, 6),
            (1340, 169, 72, 5),
            (1376, 181, 64, 0),
            (1397, 163, 57, -4),
            (1405, 122, 53, -5),
            (1418, 77, 49, -6),
            (1430, 57, 45, -8),
            (1455, 48, 44, -6),
            (1499, 49, 47, 0),
        ]
    ),
    lambda x, y, z: (1 - 0.4 * gauss(y, 1460, 41) - 0.14 * gauss(y, 1340, 34))[:, None] * v([1, 0.97, 0.94]),
)


# Technical racerback crop top. The neckline and side cut-outs follow the
# circumference, narrowing into straps over each shoulder.
def tank():
    a = circle(64)
    x = sin(a)
    for rows, mat in [
        (
            [(1164, 133, 90, 3), (1166, 135, 92, 3), (1173, 136, 92, 4), (1192, 140, 95, 5), (1198, 141, 96, 6)],
            "Trim",
        ),
        (
            [
                (1195, 140, 95, 6),
                (1203, 143, 98, 8),
                (1219, 149, 104, 11),
                (1244, 155, 111, 14),
                (1264, 157, 112, 14),
                (1290, 156, 107, 14),
                (1304, 154, 103, 12),
            ],
            "Top",
        ),
    ]:
        p = profile(rows, 64, 2)
        y = p[:, :, 1]
        z = p[:, :, 2]
        p[:, :, 2] += gauss(y, 1254, 51) * gauss(abs(x), 0.41, 0.4) * ease(z, 10, 75) * 13
        p[:, :, 1] -= gauss(y, 1304, 21) * 8
        p[:, :, 1] -= ease(y, 1284, 1296) * 4 * abs(x) ** 2
        grid(mat, torso, p, lambda x, y, z: (0.72 + 0.28 * gauss(y, 1260, 47))[:, None] * v([1, 1, 1]))
        if mat == "Top":
            # Drape edge over shoulders, inset neck and armhole seams.
            last = p[-1]
            for s in (-1, 1):
                edge = last[(np.arange(33) * s) % 64]
                upper = [
                    [
                        (0, 1303, 111),
                        (57, 1303, 109),
                        (110, 1303, 85),
                        (142, 1301, 50),
                        (155, 1299, 8),
                        (142, 1301, -32),
                        (110, 1303, -61),
                        (59, 1303, -82),
                        (0, 1303, -90),
                    ],
                    [
                        (44, 1312, 107),
                        (76, 1315, 99),
                        (116, 1318, 84),
                        (143, 1315, 53),
                        (154, 1305, 8),
                        (140, 1317, -39),
                        (115, 1320, -61),
                        (81, 1321, -76),
                        (45, 1322, -83),
                    ],
                    [
                        (72, 1348, 76),
                        (86, 1350, 76),
                        (106, 1350, 72),
                        (121, 1345, 64),
                        (146, 1314, 7),
                        (123, 1345, -53),
                        (109, 1350, -66),
                        (85, 1352, -70),
                        (65, 1352, -75),
                    ],
                    [
                        (77, 1382, 58),
                        (90, 1382, 59),
                        (106, 1382, 57),
                        (118, 1381, 53),
                        (129, 1365, 1),
                        (118, 1381, -57),
                        (104, 1383, -62),
                        (89, 1384, -65),
                        (76, 1385, -68),
                    ],
                    [
                        (78, 1405, 38),
                        (91, 1404, 37),
                        (105, 1403, 36),
                        (118, 1400, 36),
                        (127, 1396, 0),
                        (118, 1400, -44),
                        (104, 1404, -45),
                        (91, 1405, -45),
                        (78, 1407, -45),
                    ],
                    [
                        (78, 1417, 17),
                        (91, 1414, 16),
                        (105, 1411, 15),
                        (119, 1409, 12),
                        (123, 1408, -3),
                        (119, 1409, -20),
                        (105, 1411, -23),
                        (91, 1414, -25),
                        (78, 1417, -26),
                    ],
                    [
                        (78, 1419, -5),
                        (91, 1416, -5),
                        (105, 1414, -5),
                        (119, 1411, -5),
                        (123, 1410, -5),
                        (119, 1411, -5),
                        (105, 1414, -5),
                        (91, 1416, -5),
                        (78, 1419, -5),
                    ],
                ]
                loft = [edge] + [sequence(row, 4) * v([s, 1, 1]) for row in upper]
                surface = sequence(loft, 2)
                # The underarm contracts into the body; topological closure
                # of the shell is concealed below the skin.
                grid("Top", torso, surface, flip=s < 0, wrap=False)
                for j in (0, -1):
                    inside = surface[:, j].copy()
                    inside[:, 2] *= 0.48
                    inside[:, 1] -= 11
                    grid(
                        "Top",
                        torso,
                        v([surface[:, j], inside]).transpose(1, 0, 2),
                        flip=(s < 0) ^ (j == 0),
                        wrap=False,
                    )
                    strand("Top", torso, [(*point, 2.1) for point in surface[:, j]], 0.9, n=7, k=1, axis=(1, 0, 0))


tank()
# Broad waistband with a thin contrasting piping
grid(
    "Trim",
    torso,
    profile(
        [
            (996, 158, 109, -4),
            (999, 160, 110, -4),
            (1023, 149, 100, -3),
            (1052, 134, 88, -1),
            (1056, 133, 87, -1),
            (1056, 126, 83, 0),
        ]
    ),
)
grid("Accent", torso, profile([(1004, 158, 109, -4), (1008, 157, 108, -4)], k=1))


def lower_body():
    # Make the seat and thighs one surface by splitting the bottom hip ring
    # at the inseam. The two halves share identical centerline coordinates.
    for sign, side in sides:
        upper, lower, foot = [side + part for part in ("UpperLeg", "LowerLeg", "Foot")]

        def legs(x, y, z, upper=upper, lower=lower, foot=foot):
            pelvis = ease(y, 764 + abs(x) * 0.63, 865 + np.minimum(abs(x) * 2.1, 150))
            knee = ease(y, 430 + z * 0.4, 580 - z * 0.4)
            ankle = ease(y, 38, 151)
            return {"Hips": pelvis, upper: (1 - pelvis) * knee, lower: (1 - knee) * ankle, foot: 1 - ankle}

        # y, center, width, depth, sagittal offset
        path = [
            (83, 95, 28, 33, 1),
            (107, 95, 30, 36, -4),
            (139, 95, 31, 34, -8),
            (171, 95, 30, 34, -10),
            (231, 94, 34, 41, -14),
            (300, 93, 45, 57, -18),
            (361, 91, 51, 63, -17),
            (391, 90, 51, 62, -13),
            (432, 90, 45, 52, -6),
            (462, 89, 45, 50, 1),
            (489, 89, 48, 52, 4),
            (514, 89, 48, 54, 4),
            (546, 89, 50, 55, 2),
            (583, 90, 55, 61, 1),
            (648, 91, 62, 70, 0),
            (711, 92, 69, 82, -1),
            (772, 92, 77, 91, -6),
            (827, 90, 83, 98, -10),
            (866, 88, 87, 104, -13),
            (894, 88, 88, 110, -15),
            (928, 87, 87, 116, -14),
            (956, 85, 85, 116, -13),
            (981, 82, 82, 111, -8),
            (1009, 75, 75, 101, -4),
            (1030, 70, 70, 94, -3),
        ]
        y, c, w, d, z = sequence(path, 2).T[:, :, None]
        a = np.r_[circle(32)[:24], 1.5 * pi - 1e-8, circle(32)[24:]]
        p = mesh(sign * (c + w * sin(a)), y, z + d * cos(a))
        # Open up medial facets from crotch upward into half an ellipse.
        t = ease(y, 864, 951)
        b = np.where(a < 1.5 * pi, (a + pi * 0.5) / 2, (a - 1.5 * pi) / 2)
        target = mesh(sign * (w + c) * sin(b), y, z + d * cos(b))
        p = mix(p, target, t[:, :, None])
        p[:, :, 2] -= gauss(y, 915, 73) * gauss(abs(p[:, :, 0]), 79, 57) * ease(p[:, :, 2], -62, -113) * 12
        # Blend the centerline skinning into Hips above the split.
        p[:, 24] = mix(p[:, 25], p[:, 24], t)
        p[:, :, [0, 2]] *= 1.005
        grid(
            "Leggings",
            legs,
            p,
            lambda x, y, z: (
                (
                    0.92
                    - 0.24 * gauss(y, 457, 22) * ease(z, 0, -40)
                    - 0.18 * gauss(x, 0, 50)
                    + 0.08 * gauss(y, 741, 171)
                )[:, None]
                * v([1, 1, 1])
            ),
            flip=sign < 0,
        )
        # Angled color blocking on outer thigh
        for mat, base, span, top in [("Accent", 0.68, 1.31, 1002), ("Trim", 0.54, 0.08, 994)]:
            alpha = np.linspace(0, 1, 16 if mat == "Accent" else 3)
            patch = []
            for row, yy in zip(p, y[:, 0]):
                if yy < 687 or yy > top:
                    continue
                cut = ease(yy, 694, 963) ** 0.6
                start = 1.86 + (base - 1.86) * cut
                arc = start + span * cut * alpha
                arc = arc * 32 / (2 * pi)
                i = arc.astype(int)
                q = mix(row[i], row[i + 1], (arc - i)[:, None])
                q[:, 0] += sign * 1.55
                q[:, 2] += cos(arc * pi / 16) * 1.1
                patch.append(q)
            grid(mat, legs, v(patch), wrap=False, flip=sign < 0)


lower_body()


def arms():
    for s, side in sides:
        upper, lower, hand = [side + part for part in ("UpperArm", "LowerArm", "Hand")]

        def weights(x, y, z, upper=upper, lower=lower, hand=hand):
            shoulder = ease(abs(x), 112, 232)
            elbow = ease(abs(x), 403 + z * 0.28, 530 - z * 0.28)
            wrist = ease(abs(x), 683, 749)
            return {"Chest": 1 - shoulder, upper: shoulder * (1 - elbow), lower: elbow * (1 - wrist), hand: wrist}

        # Long smooth taper from deltoid through the forearm to palm
        outline = [
            (108, 43, 41, 0),
            (139, 46, 52, -3),
            (167, 49, 56, -4),
            (189, 48, 54, -3),
            (213, 45, 48, -2),
            (249, 37, 42, -5),
            (299, 36, 41, -5),
            (339, 37, 40, -4),
            (386, 35, 36, -4),
            (426, 30, 31, -1),
            (447, 30, 31, 0),
            (464, 30, 31, -2),
            (478, 29, 30, -2),
            (513, 31, 34, 0),
            (539, 31, 34, 1),
            (583, 28, 30, 1),
            (633, 22, 25, 0),
            (680, 17, 24, 0),
            (712, 16, 24, 0),
            (733, 17, 28, 0),
            (754, 18, 33, 0),
            (777, 16, 37, 0),
            (801, 13, 35, 0),
            (819, 11, 30, -1),
            (824, 4, 22, 0),
        ]
        a = circle(24)
        x, h, d, dy = sequence(outline).T[:, :, None]
        p = mesh(x * s, 1368 + dy - h * sin(a), d * cos(a))
        grid(
            "Skin",
            weights,
            p,
            lambda x, y, z: (
                (1 - 0.23 * gauss(abs(x), 138, 43) - 0.12 * gauss(abs(x), 454, 24) * ease(z, 0, 27))[:, None]
                * v([1, 0.98, 0.98])
            ),
            flip=s < 0,
        )
        for i, length in enumerate([61, 79, 84, 78]):
            z = -27 + i * 17.9
            r = [7.6, 8.5, 9, 9.3][i]
            joints = [
                (797 * s, 1366, z, r, r),
                (822 * s, 1364, z, r + 1, r),
                ((798 + length * 0.66) * s, 1362, z * 1.04, r, r * 0.94),
                ((800 + length) * s, 1358, z * 1.06, r * 0.8, r * 0.8),
                ((806 + length) * s, 1358, z * 1.06, 0.4, 0.4),
            ]
            strand("Skin", hand, joints, n=10)
        strand(
            "Skin",
            hand,
            [
                (s * 735, 1364, 15, 8),
                (s * 762, 1363, 24, 17),
                (s * 779, 1362, 36, 13),
                (s * 797, 1361, 48, 10),
                (s * 809, 1359, 53, 8),
                (s * 814, 1359, 54, 0.4),
            ],
            n=12,
        )
        # Thin sweatbands
        for mat, outline in [
            ("Trim", [(653, 22.3, 27), (655, 23.1, 28), (688, 21.5, 27), (692, 19.5, 26.8), (693, 17, 23)]),
            ("Accent", [(665, 23.4, 28.8), (673, 23, 28.5)]),
        ]:
            x, h, d = sequence(outline).T[:, :, None]
            grid(mat, lower, mesh(x * s, 1368 - h * sin(a), d * cos(a)), flip=s < 0)


arms()


def shoes():
    for s, side in sides:
        foot = side + "Foot"
        toes = side + "Toes"

        def shoe_weight(x, y, z, foot=foot, toes=toes):
            t = ease(z, 93, 164)
            return {foot: 1 - t, toes: t}

        # Rows across heel to toe. Outsole edge rolls upward at the tip.
        profile = [
            (-84, 0.12, 29, 30, 31),
            (-79, 25, 3, 33, 93),
            (-57, 39, 0, 32, 115),
            (-24, 43, 0, 31, 105),
            (8, 42, 1, 28, 98),
            (38, 41, 4, 26, 113),
            (64, 44, 4, 24, 96),
            (92, 49, 1, 24, 76),
            (122, 54, 0, 22, 64),
            (153, 52, 0, 21, 59),
            (177, 43, 2, 22, 52),
            (193, 28, 8, 25, 44),
            (199, 0.12, 28, 29, 30),
        ]
        z, w, lo, mid, hi = sequence(profile).T[:, :, None]
        lo = np.maximum(lo, 0)
        for mat, shape in [
            ("Trim", [(0, 1), (0.91, 1), (1, 0.82), (1, 0.57), (0.92, 0.44), (0, 0.44)]),
            ("Sole", [(0, 0.8), (0.96, 0.8), (1.025, 0.69), (1.04, 0.28), (1.01, 0.04), (0.95, -0.05), (0, -0.05)]),
            ("Shoes", [(0, 0), (0.96, 0), (1, 0.2), (0.90, 0.48), (0.68, 0.81), (0.35, 0.967), (0, 1)]),
        ]:
            shape = shape + [(-x, y) for x, y in reversed(shape[1:-1])]
            a, b = v(shape).T
            yy = mix(mid, hi, b) if mat == "Shoes" else mix(mid, lo, b)
            xx = s * (95 + w * a)
            grid(mat, shoe_weight, mesh(xx, yy, z), flip=s < 0)
        # Collar, tongue and laces
        oval("Shoes", foot, (95 * s, 91, -8), (44, 32, 60), n=20, m=9)
        strand(
            "Shoes",
            shoe_weight,
            [(s * 95, 62, 132, 22, 4), (s * 95, 87, 87, 26, 6), (s * 95, 116, 43, 27, 6), (s * 95, 124, 39, 18, 5)],
            n=12,
        )
        a = circle(24)
        b = np.linspace(0, 2 * pi, 7)[:, None]
        grid(
            "Trim",
            foot,
            mesh(s * (95 + sin(a) * (34 + 6 * cos(b))), 112 + 5 * sin(b), -6 + cos(a) * (42 + 6 * cos(b))),
            flip=s < 0,
        )
        for z, y, width in [(54, 116, 23), (71, 105, 24), (88, 93, 25), (105, 83, 27)]:
            strand(
                "Sole",
                shoe_weight,
                [
                    (s * (95 - width - 3), y - 17, z, 2.4),
                    (s * (95 - width), y - 4, z, 3),
                    (s * 95, y, z, 3),
                    (s * (95 + width), y - 4, z, 3),
                    (s * (95 + width + 3), y - 17, z, 2.4),
                ],
                n=7,
            )
        for h in [-1, 1]:
            strand(
                "Sole",
                shoe_weight,
                [
                    (s * (95 + h * 41), 46, 4, 1),
                    (s * (95 + h * 41), 45, 17, 5),
                    (s * (95 + h * 43), 54, 56, 4),
                    (s * (95 + h * 46), 61, 75, 0.1),
                ],
                n=7,
            )


shoes()

# Face. Sculpt the cheekbones, orbits, nose, muzzle, chin and philtrum as
# displacements from a common surface. Follow it with the mobile features.
skull = v(
    [
        (1444, 1, 1, 71),
        (1449, 26, 23, 70),
        (1459, 46, 46, 57),
        (1478, 70, 72, 35),
        (1500, 86, 90, 17),
        (1520, 96, 103, 7),
        (1544, 103, 109, 0),
        (1571, 106, 111, -2),
        (1603, 109, 116, -3),
        (1630, 108, 116, -6),
        (1664, 98, 106, -10),
        (1690, 80, 89, -10),
        (1710, 49, 60, -11),
        (1718, 1, 1, -10),
    ]
)
face_profile = PchipInterpolator(skull[:, 0], skull[:, 1:])
head = "Head"


def face_sculpt(x, y):
    radius = abs(x)
    return (
        5 * gauss(radius, 0, 47) * gauss(y, 1484, 24)
        + 4 * gauss(radius, 0, 30) * gauss(y, 1458, 11)
        + 6 * gauss(radius, 56, 28) * gauss(y, 1523, 20)
        - 6 * gauss(radius, 43, 33) * gauss(y, 1561, 21)
        + 3 * gauss(radius, 41, 38) * gauss(y, 1586, 15)
        + 9 * gauss(radius, 0, 12) * gauss(y, 1540, 31)
        + 17 * gauss(radius, 0, 14) * gauss(y, 1521, 11)
        + 6 * gauss(radius, 12, 8) * gauss(y, 1517, 8)
        - 1.5 * gauss(radius, 0, 5) * gauss(y, 1501, 7)
    )


def face_depth(x, y):
    w, d, off = np.moveaxis(face_profile(y), -1, 0)
    return d * np.sqrt(np.maximum(0.001, 1 - (x / w) ** 2)) + off + face_sculpt(x, y)


def skin_shade(x, y, z):
    a = abs(x)
    front = ease(z, 15, 67)
    cheek = gauss(a, 58, 27) * gauss(y, 1522, 17) * front
    orbital = gauss(a, 43, 25) * gauss(y, 1574, 12) * front
    nose = gauss(a, 9, 7) * gauss(y, 1512, 4) * front
    lip = gauss(a, 0, 23) * gauss(y, 1477, 4) * front
    ao = 1 - 0.26 * ease(y, 1603, 1663) - 0.12 * ease(a, 77, 102) - 0.16 * ease(y, 1472, 1443)
    return ao[:, None] * (
        1
        - cheek[:, None] * v([0, 0.33, 0.23])
        - orbital[:, None] * v([0.26, 0.39, 0.33])
        - nose[:, None] * v([0.24, 0.45, 0.43])
        - lip[:, None] * v([0.14, 0.28, 0.23])
    )


def sculpt_head():
    a = np.concatenate(
        [
            np.linspace(-pi, -0.80, 13, endpoint=False),
            np.linspace(-0.80, 0.80, 40, endpoint=False),
            np.linspace(0.80, pi, 13, endpoint=False),
        ]
    )
    y = np.r_[
        1444,
        1447,
        1450,
        1454,
        1458,
        np.arange(1463, 1591, 3),
        1596,
        1603,
        1614,
        1625,
        1640,
        1652,
        1663,
        1675,
        1684,
        1693,
        1700,
        1708,
        1712,
        1716,
        1718,
    ][:, None]
    w, d, off = np.moveaxis(face_profile(y), -1, 0)
    x = w * sin(a)
    z = off + d * cos(a) + face_sculpt(x, y) * ease(cos(a), 0, 0.45)
    grid("Skin", head, mesh(x, y, z), skin_shade)
    for s, _ in sides:
        oval("Skin", head, (s * 102, 1534, -4), (14, 24, 17), [0.95, 0.85, 0.82], n=14, m=10, rot=-s * 0.18)
        oval("Skin", head, (s * 109, 1536, 2), (8, 15, 11), [0.78, 0.53, 0.49], n=10, m=8)
        oval("Sole", head, (s * 109, 1518, 5), (4, 4, 4), n=10, m=7)
        x, y = s * 10, 1513
        oval(
            "Skin",
            head,
            (x, y, face_depth(x, y) - 0.25),
            (4.1, 1.8, 1),
            [0.43, 0.21, 0.23],
            n=10,
            m=6,
            rot=0.18 * s,
        )


sculpt_head()


def face_details():
    for s, _ in sides:
        # Almond-shaped whites under a swept lash line
        def eye(x, y):
            q = ((x - 43) / 26) ** 2 + ((y - 1555) / 22) ** 2
            return face_depth(x, y) + 1.1 + 8 * np.clip(1 - q, 0, 1.1)

        u = np.linspace(-1, 1, 29)
        x = 43 + 26 * u
        h = np.sqrt(1 - u * u)
        top = 1555 + 14.25 * h + 3.2 * u
        low = 1555 - 12.1 * h + 3.2 * u
        y = mix(low, top, np.linspace(0, 1, 12)[:, None])
        grid(
            "Sole",
            head,
            mesh(s * x, y, eye(x, y)),
            lambda x, y, z: (1 - 0.24 * ease(y, 1557, 1570))[:, None] * v([1, 1, 1]),
            flip=s < 0,
            wrap=False,
        )
        # Warm brown iris, dark limbal rim
        a = circle(24)
        for mat, size, depth, col in [
            ("Lashes", 13.15, 0.7, 1),
            ("Eyes", 12.35, 1.1, 1),
            ("Lashes", 8.6, 1.5, 0.15),
        ]:
            r = np.linspace(0.05, size, 5)[:, None]
            xx = 40.5 + sin(a) * r
            yy = 1556.85 + cos(a) * r
            grid(mat, head, mesh(s * xx, yy, eye(xx, yy) + depth), col, flip=s < 0)
        for xx, yy, r in [(41 + s * 4, 1562, 3.8), (41 - s * 3, 1551, 1.55)]:
            oval("Sole", head, (s * xx, yy, eye(xx, yy) + 1.5), (r, r, 1), n=10, m=6)
        lash = [(s * xx, yy, eye(xx, yy) + 0.85, rr) for xx, yy, rr in zip(x, top, 1.8 + h * 0.45 + u * 0.85)]
        lash += [(s * 73, 1563, face_depth(73, 1563) + 3, 1.3), (s * 77, 1567, face_depth(77, 1567) + 3, 0.1)]
        strand("Lashes", head, lash, n=7, k=1)
        strand(
            "Lashes", head, [(s * xx, yy, eye(xx, yy), 0.7 + 0.25 * uu) for xx, yy, uu in zip(x, low, u)], n=6, k=1
        )
        strand(
            "Hair",
            head,
            [
                (s * x, y, face_depth(x, y) + 1, width, 2)
                for x, y, width in [
                    (17, 1588, 0.8),
                    (22, 1591, 3.3),
                    (39, 1596, 4.4),
                    (55, 1597, 3.5),
                    (68, 1593, 1.9),
                    (73, 1590, 0.2),
                ]
            ],
            0.67,
            n=10,
            k=3,
        )
    # Soft subtle smile
    x = np.linspace(-29, 29, 25)
    y = 1487 + 6.6 * (x / 29) ** 2
    for side in (-1, 1):
        radius = 6.9 * (1 - (abs(x) / 29) ** 1.5)
        if side > 0:
            radius = radius * 0.89 - 2 * gauss(x, 0, 4)
        t = np.linspace(0, 1, 5)[:, None]
        yy = y + side * radius * t
        z = face_depth(x, yy) + radius * (0.54 * sin(t * pi) + 0.31 * (1 - t))
        grid("Lips", head, mesh(x, yy, z), 1 if side < 0 else 0.8, flip=side < 0, wrap=False)
    strand(
        "Lashes",
        head,
        [(xx, yy, face_depth(xx, yy) + 0.5 + 2 * (1 - (abs(xx) / 29) ** 1.5), 0.9) for xx, yy in zip(x, y)],
        n=7,
        k=1,
    )


face_details()


def hairstyle():
    # Sleek chestnut base, asymmetrical fringe, temple strands and high pony
    a = circle(48)
    b = mix(-1.05 + 1.80 * ease(cos(a), -0.56, 0.89), pi / 2 - 0.001, np.linspace(0, 1, 18)[:, None])
    grid("Hair", head, mesh(126 * cos(b) * sin(a), 1587 + 154 * sin(b), -14 + 141 * cos(b) * cos(a)))
    for s, _ in sides:
        strand(
            "Hair",
            head,
            [
                (s * 95, 1517, 30, 1),
                (s * 102, 1546, 25, 11),
                (s * 88, 1601, 51, 25),
                (s * 70, 1650, 65, 41),
                (s * 29, 1698, 58, 43),
                (-s * 11, 1695, 55, 1),
            ],
            n=16,
            k=3,
        )
    # Side part and layered sweep
    strand(
        "Hair",
        head,
        [
            (-42, 1684, 69, 3),
            (-16, 1680, 88, 27),
            (44, 1664, 82, 37),
            (89, 1641, 51, 33),
            (104, 1611, 5, 21),
            (100, 1601, -51, 12),
            (90, 1599, -67, 1),
        ],
        n=20,
        k=4,
    )
    strand(
        "Hair",
        head,
        [(-38, 1692, 63, 5), (-57, 1673, 81, 21), (-84, 1640, 68, 31), (-103, 1605, 27, 17), (-100, 1568, -9, 4)],
        n=18,
        k=4,
    )
    strand(
        "Hair",
        head,
        [(-24, 1693, 81, 3), (-52, 1675, 97, 11), (-75, 1646, 92, 16), (-94, 1618, 64, 13), (-103, 1586, 36, 3)],
        0.84,
        n=14,
        k=4,
    )
    strand(
        "Hair",
        head,
        [(-17, 1671, 98, 1), (3, 1657, 111, 12), (50, 1639, 101, 17), (91, 1620, 67, 13), (104, 1604, 28, 2)],
        0.86,
        n=14,
        k=4,
    )
    for s, _ in sides:
        strand(
            "Hair",
            head,
            [
                (s * 93, 1619, 47, 9),
                (s * 102, 1574, 36, 12),
                (s * 100, 1544, 37, 8),
                (s * 102, 1522, 43, 5),
                (s * 96, 1497, 42, 0.35),
            ],
            n=11,
            k=4,
        )
    # Dark curved part lines swept toward the hairband
    for s, _ in sides:
        for dy in (0, 15):
            strand(
                "Hair",
                head,
                [
                    (s * 96, 1594 + dy, 39, 0.2),
                    (s * 117, 1596 + dy, 18, 1.3),
                    (s * 126, 1600 + dy, -18, 1.2),
                    (s * 119, 1612 + dy, -62, 1.1),
                    (s * 104, 1621 + dy, -90, 0.8),
                    (s * 78, 1630 + dy, -115, 0.1),
                ],
                0.65,
                n=6,
                k=3,
                axis=(0, 1, 0),
            )
    tail = "Ponytail"

    strand(
        "Trim",
        tail,
        [(0, 1639, -75, 29), (0, 1647, -105, 54), (0, 1650, -139, 55), (0, 1654, -151, 45)],
        axis=(0, 1, 0),
        n=24,
    )
    strand(
        "Hair",
        tail,
        [
            (0, 1654, -131, 35),
            (0, 1661, -175, 59),
            (0, 1646, -204, 71),
            (0, 1607, -225, 74),
            (0, 1543, -222, 64),
            (0, 1475, -213, 61),
            (-7, 1418, -223, 50),
            (-18, 1373, -246, 38),
            (-38, 1338, -286, 19),
            (-51, 1329, -319, 0.35),
        ],
        axis=(1, 0, 0),
        n=26,
        k=3,
    )
    for s, _ in sides:
        strand(
            "Hair",
            tail,
            [
                (s * 29, 1650, -162, 4),
                (s * 56, 1612, -205, 24),
                (s * 53, 1545, -211, 25),
                (s * 32, 1469, -221, 26),
                (s * 29 - 9, 1401, -254, 18),
                (s * 24 - 24, 1353, -287, 7),
                (s * 20 - 46, 1340, -328, 0.1),
            ],
            0.85,
            axis=(1, 0, 0),
            n=12,
            k=3,
        )


hairstyle()


def ambient_occlusion():
    """Approximate short-range ambient occlusion by gathering the projected
    area of nearby triangles into each vertex's outward hemisphere. Smooth
    once along the mesh to soften the gradient around seams and small details.
    """
    centers, areas, axes = [], [], []
    for batch in shapes.values():
        for p, _, _, _, _, faces in batch:
            a, b, c = p[faces].transpose(1, 0, 2)
            cross = np.cross(b - a, c - a)
            centers.append((a + b + c) / 3)
            areas.append(0.5 * np.linalg.norm(cross, axis=1))
            axes.append(normal(cross))
    centers, areas, axes = map(np.concatenate, (centers, areas, axes))
    tree = cKDTree(centers)
    for mat, batch in shapes.items():
        if mat in ["Eyes", "Lashes", "Lips"]:
            continue
        for positions, normals, _, _, colors, faces in batch:
            amount = np.empty(len(positions))
            for start in range(0, len(positions), 512):
                subset = slice(start, start + 512)
                p, n = positions[subset], normals[subset]
                distance, index = tree.query(p, 128)
                direction = normal(centers[index] - p[:, None])
                projected = np.maximum(0, (direction * n[:, None]).sum(2))
                facing = np.maximum(0, -(direction * axes[index]).sum(2))
                area = areas[index] / (pi * distance**2 + areas[index])
                amount[subset] = (area * projected * facing * ease(distance, 80, 2)).sum(1)
            amount = 1 - np.exp(-2 * amount)
            src, dst = faces.ravel(), np.roll(faces, 1, axis=1).ravel()
            avg = np.bincount(src, amount[dst]) / np.bincount(src)
            shade = (amount + avg) * 0.5
            opacity = 0.61 if mat == "Skin" else 0.51
            colors[:, :3] = np.rint(colors[:, :3] * (1 - opacity * shade[:, None] * v([0.82, 0.97, 1.0])))


if __name__ == "__main__":
    ambient_occlusion()
    # Optional fitted tank below the chest band. The abdomen underneath
    # already casts its shadow. Keep the extra layer clear of the waist seam.
    materials["Tank"] = ("ff7029", .71)
    shapes["Tank"] = []
    grid("Tank", torso, profile([
        (1021, 142, 97, 0), (1030, 144, 98, 1),
        (1040, 141, 96, 1), (1070, 134, 90, 1),
        (1106, 126, 84, 2), (1147, 130, 87, 2),
        (1164, 134, 91, 3), (1175, 132, 89, 3),
    ]), lambda x,y,z: (.63 + .28 * gauss(y,1100,58))[:,None] * v([1,1,1]))
    # Bake small color variations into vertex colors. Six skinned batches
    # keep both color and shadow passes within the mobile draw-call budget.
    for target, sources in [
        ("Skin", ["Sole", "Lips"]), ("Top", ["Accent"]),
        ("Leggings", ["Trim"]), ("Eyes", ["Lashes"]),
    ]:
        rgb, rough = materials[target]
        if target == "Skin":
            materials[target] = ("ffffff", rough)
            for _, _, _, _, colors, _ in shapes[target]:
                colors[:, :3] = np.rint(colors[:, :3] * srgb(rgb))
        for source in sources:
            ratio = srgb(materials[source][0]) / srgb(materials[target][0])
            for _, _, _, _, colors, _ in shapes[source]:
                colors[:, :3] = np.rint(np.minimum(colors[:, :3] * ratio, 255))
            shapes[target].extend(shapes.pop(source))
    export()
