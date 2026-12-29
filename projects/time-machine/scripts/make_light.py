#!/usr/bin/env python3
"""Smaller copies of the site's pictures for phones and weak machines.

Reads web/public/{textures,models,sky} and writes web/public/light/, which mirrors the paths, with files.json listing what is there. web/src/engine/files.ts picks a copy
when the site starts at its lowest picture quality. Every picture is halved both ways, so it takes a quarter of the memory. Pictures packed as squares in one sheet stay
aligned, because each new pixel is the average of a square of four old ones.

    python scripts/make_light.py            needs Pillow, numpy and opencv-python
"""
import io, json, struct
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

PUBLIC = Path(__file__).resolve().parent.parent / "web/public"
LIGHT = PUBLIC / "light"


def webp(src: Path, out: Path):
    im = Image.open(src)
    im.reduce(2).save(out, "WEBP", quality=82, method=6, exact=True)


def sky(src: Path, out: Path):
    px = cv2.imread(str(src), cv2.IMREAD_UNCHANGED)
    h, w = px.shape[:2]
    if not cv2.imwrite(str(out), cv2.resize(px, (w // 2, h // 2), interpolation=cv2.INTER_AREA)):
        raise RuntimeError(f"could not write {out}")


def figure(src: Path, out: Path):
    """The same figure with its pictures halved. Everything else is copied byte for byte."""
    raw = src.read_bytes()
    n = struct.unpack_from("<I", raw, 12)[0]
    head, body = json.loads(raw[20:20 + n]), raw[28 + n:]
    pictures = {im["bufferView"]: im for im in head.get("images", [])}
    parts, at = [], 0
    for i, v in enumerate(head["bufferViews"]):
        o = v.get("byteOffset", 0)
        data = body[o:o + v["byteLength"]]
        if i in pictures:
            im, buf = Image.open(io.BytesIO(data)), io.BytesIO()
            im.reduce(2).save(buf, "JPEG", quality=85, optimize=True)
            data = buf.getvalue()
        v["byteOffset"], v["byteLength"] = at, len(data)
        data += b"\0" * (-len(data) % 4)
        parts.append(data)
        at += len(data)
    head["buffers"][0]["byteLength"] = at
    text = json.dumps(head, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    out.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + at) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", at, b"BIN\0") + b"".join(parts))


def one(job):
    make, name = job
    out = LIGHT / name
    out.parent.mkdir(parents=True, exist_ok=True)
    {"webp": webp, "sky": sky, "figure": figure}[make](PUBLIC / name, out)
    return name, (PUBLIC / name).stat().st_size, out.stat().st_size


def main():
    name = lambda p: p.relative_to(PUBLIC).as_posix()
    jobs = [("webp", name(p)) for d in ("textures", "models") for p in sorted((PUBLIC / d).rglob("*.webp"))]
    jobs += [("sky", name(p)) for p in sorted((PUBLIC / "sky").glob("*.hdr"))] + [("figure", name(p)) for p in sorted((PUBLIC / "models/people").glob("*.glb"))]
    with ProcessPoolExecutor() as pool:
        done = list(pool.map(one, jobs))
    # A copy that came out no smaller is not worth a second file.
    keep = [n for n, a, b in done if b < a * 0.9]
    for n, _, _ in done:
        if n not in keep:
            (LIGHT / n).unlink()
    (LIGHT / "files.json").write_text(json.dumps(sorted(keep), separators=(",", ":")))
    was, now = sum(a for n, a, _ in done if n in keep), sum(b for n, _, b in done if n in keep)
    print(f"{len(keep)} of {len(done)} pictures and figures: {was / 1e6:.1f} MB -> {now / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
