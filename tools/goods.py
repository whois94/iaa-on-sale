# /// script
# requires-python = ">=3.10"
# dependencies = ["resvg-py==0.5.0"]
# ///
"""Rebuild all six GLBs and HUD renders: uv run tools/goods.py [milk jam ...].

Requires Blender 5.x on PATH. On macOS the display face is Arial Black.
All wrap art is authored here, including the mascots on the lids.
"""

from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import sys
import resvg_py

# Body, dark, light, accent. Keep in sync with the swatch IDs in goods_blender.py.
PALETTES = {
    "milk": ("#258bf6", "#14359a", "#a6ecff", "#ffc53f"),
    "jam": ("#fb376b", "#a10949", "#ffb7d6", "#69c838"),
    "oats": ("#ffa215", "#b33510", "#ffec87", "#06a777"),
    "cola": ("#f3262c", "#ab0b2c", "#ff9380", "#ffd34a"),
    "chips": ("#8c4cdf", "#481598", "#f2b6ff", "#ffd128"),
    "tea": ("#12b664", "#006147", "#b1f892", "#ffdd37"),
}
WHITE = "#fffdf2"
INK = "#2f233d"


def dot(x, y, r, color):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{color}"/>'


def rect(x, y, w, h, color, radius=0):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{radius}" fill="{color}"/>'


def path(d, color):
    return f'<path d="{d}" fill="{color}"/>'


def text(x, y, size, label, color, stroke="none", sw=0):
    return (
        f'<text font-family="Arial Black, DejaVu Sans, sans-serif" font-size="{size}" '
        f'font-weight="900" x="{x}" y="{y}" fill="{color}" stroke="{stroke}" '
        f'stroke-width="{sw}" stroke-linejoin="round" paint-order="stroke" '
        f'text-anchor="middle">{label}</text>'
    )


def move(x, y, s, content, angle=0):
    return f'<g transform="translate({x} {y}) rotate({angle}) scale({s})">{content}</g>'


def face():
    eyes = "".join(
        dot(x, 0, 7, INK) + dot(x - 2, -2, 2, WHITE) + dot(x * 1.45, 11, 5, "#ffa590") for x in [-21, 21]
    )
    return eyes + path("M-10 6 Q0 11 10 6 Q0 31-10 6", INK)


def mascot(kind):
    if kind == "milk":
        return (
            dot(-45, -29, 18, INK)
            + dot(45, -29, 18, INK)
            + rect(-34, -59, 12, 24, "#ffac38", 5)
            + rect(22, -59, 12, 24, "#ffac38", 5)
            + rect(-54, -45, 108, 91, WHITE, 39)
            + path("M-44 -33 Q-20 -52 5 -44 Q8 -15 -21 -16 Q-32 -12 -44 -33", INK)
            + dot(17, 0, 7, INK)
            + dot(-17, 0, 7, INK)
            + rect(-33, 11, 66, 38, "#ffa8a6", 18)
            + dot(-12, 27, 4, INK)
            + dot(12, 27, 4, INK)
        )
    if kind == "jam":
        return (
            path("M0-38 C-118-80-41 63 0 63 C42 63 118-80 0-38", "#ff234e")
            + path("M0-29 L-42-40 L-17-49 L-21-63 L0-55 L23-66 L18-46 L44-40 L5-28 L0-15Z", "#209755")
            + "".join(
                dot(x, y, 3, "#fff2ad")
                for x, y in [(-42, -9), (42, -9), (-33, 25), (33, 25), (-9, 40), (9, 40)]
            )
            + face()
        )
    if kind == "oats":
        return (
            dot(0, 0, 57, "#ae5a15")
            + dot(0, -5, 56, "#ffdc69")
            + "".join(
                move(x, y, 0.7, rect(-6, -14, 12, 28, "#d98b27", 5), a)
                for x, y, a in [
                    (-17, -31, 54),
                    (20, -33, 130),
                    (1, -44, 52),
                    (-23, 31, -50),
                    (18, 32, 55),
                ]
            )
            + face()
        )
    if kind == "chips":
        return (
            move(-32, -3, 0.82, rect(-36, -55, 73, 110, "#ffa116", 35), -31)
            + move(27, -5, 0.93, rect(-36, -55, 73, 110, "#ffb41f", 35), 32)
            + rect(-50, -39, 100, 97, "#ffdb44", 46)
            + face()
        )
    if kind == "tea":
        return (
            path("M-25 42 Q-98-36-1-63Q73-14 25 42Z", "#16ac55")
            + path("M-26 38 Q-42-31-1-63Q-70-41-26 38", "#5dda64")
            + path("M-47 26 Q-2 60 48 23Q-9 87-47 26", "#007845")
            + face()
        )
    return (
        path("M16-65L-46 4H-9L-30 65L50-11H10Z", "#ffdc56")
        + dot(-41, -39, 6, WHITE)
        + dot(43, 32, 7, WHITE)
    )


def art(kind):
    main, dark, light, accent = PALETTES[kind]
    # Both front and back use the same 300 x 320 panel.
    logo = mascot(kind)
    word = kind.upper()
    size = {"chips": 75, "tea": 96, "jam": 88}.get(kind, 81)
    patch = light if kind in ["milk", "oats", "cola"] else WHITE
    star = path("M0-17Q1-1 14 0Q1 0 0 17Q-2 0-14 0Q-1 0 0-17", WHITE)
    mid = dot(150, 181, 78, dark) + dot(150, 175, 78, patch) + move(150, 175, 1.05, logo)
    if kind == "cola":
        mid = (
            path("M-10 144C76 181 186 200 319 92L319 143C204 234 103 220 -10 176", WHITE)
            + dot(150, 182, 71, dark)
            + move(150, 182, 1, logo, -5)
        )
    title = (
        text(0, 6, size, word, dark, dark, 13)
        + text(0, 0, size, word, WHITE, dark, 10)
        + text(0, 0, size, word, WHITE)
    )
    front = (
        rect(-8, -8, 316, 336, main)
        + path("M-5 25Q127 2 305 23V-5H-5Z", light)
        + path("M-6 218Q101 314 306 194V324H-6Z", dark)
        + path("M-8 225Q102 302 306 204V219Q131 304 -8 245Z", light)
        + mid
        + move(150, 88, 0.95, title, -5)
        + move(38, 139, 0.8, star)
        + move(254, 185, 1, star)
        + move(67, 226, 0.62, star)
        + dot(234, 123, 8, accent)
        + dot(44, 197, 8, accent)
        + text(150, 296, 22, "FRESH  •  MART", WHITE)
    )
    side = (
        rect(312, 0, 200, 332, dark)
        + move(410, 92, 0.98, logo)
        + rect(347, 186, 124, 34, WHITE, 17)
        + text(409, 211, 21, word, dark)
        + "".join(rect(x, 248, 3 + (x % 6), 39, light) for x in range(357, 470, 9))
    )
    # Top surfaces remain identifiable in overhead view.
    if kind == "cola":
        top = (
            rect(0, 332, 158, 144, "#a4b3c9")
            + dot(80, 405, 65, "#dce6ef")
            + dot(80, 374, 25, "#5b6e92")
            + rect(58, 389, 44, 62, "#94a7bf", 21)
            + rect(61, 384, 38, 64, WHITE, 19)
            + dot(80, 426, 13, "#8197af")
            + dot(80, 398, 7, "#8197af")
        )
    else:
        top = rect(0, 332, 160, 145, main) + dot(80, 404, 64, patch) + move(80, 405, 0.9, logo)
    # The carton's upper panel leaves room for a 3D cap at the right.
    band = (
        rect(161, 332, 351, 145, dark)
        + move(248, 407, 0.78, logo)
        + move(317, 424, 0.95, star)
        + move(338, 369, 0.7, star)
    )
    colors = [main, dark, light, accent, WHITE, INK, "#eef6ff", "#96adc5", "#334865", "#ffbf4e"]
    samples = "".join(rect(x * 48, 480, 48, 32, c) for x, c in enumerate(colors))
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">'
        + rect(0, 0, 512, 512, main)
        + move(6, 5, 1, front)
        + side
        + top
        + band
        + samples
        + "</svg>"
    )


if __name__ == "__main__":
    kinds = sys.argv[1:] or list(PALETTES)
    root = Path(__file__).resolve().parents[1]
    with TemporaryDirectory() as temp:
        for k in kinds:
            tex = resvg_py.svg_to_bytes(svg_string=art(k))
            (Path(temp) / (k + ".png")).write_bytes(tex)
        run(
            [
                "blender",
                "--background",
                "--factory-startup",
                "--python-exit-code",
                "1",
                "--python",
                str(root / "tools/goods_blender.py"),
                "--",
                temp,
                *kinds,
            ],
            check=True,
            cwd=root,
        )
