"""Prepare Astro-3D's asteroid meshes. Requires NumPy and Pillow."""

import argparse
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image


def padded(data, fill=b"\0"):
    return data + fill * (-len(data) % 4)


def write_glb(path, model, views):
    binary = bytearray()
    for view, data in zip(model["bufferViews"], views, strict=True):
        view["buffer"] = 0
        view["byteOffset"] = len(binary)
        view["byteLength"] = len(data)
        binary.extend(padded(data))
    model["buffers"] = [{"byteLength": len(binary)}]
    metadata = padded(json.dumps(model, separators=(",", ":")).encode(), b" ")
    path.write_bytes(
        struct.pack("<4sII", b"glTF", 2, 28 + len(metadata) + len(binary))
        + struct.pack("<I4s", len(metadata), b"JSON")
        + metadata
        + struct.pack("<I4s", len(binary), b"BIN\0")
        + binary
    )


def diffuse_jpeg(image):
    buffer = io.BytesIO()
    image.save(buffer, "JPEG", quality=88, optimize=True)
    return buffer.getvalue()


def nasa_model(source, output):
    content = source.read_bytes()
    json_size = struct.unpack_from("<I", content, 12)[0]
    model = json.loads(content[20 : 20 + json_size])
    binary = content[28 + json_size :]
    views = [
        binary[
            view.get("byteOffset", 0) : view.get("byteOffset", 0) + view["byteLength"]
        ]
        for view in model["bufferViews"]
    ]
    (primitive,) = model["meshes"][0]["primitives"]
    position = model["accessors"][primitive["attributes"]["POSITION"]]
    view_id = position["bufferView"]
    assert position["componentType"] == 5126 and position.get("byteOffset", 0) == 0
    points = np.frombuffer(views[view_id], dtype="<f4").reshape((-1, 3)).copy()
    assert len(points) == position["count"]
    points -= (points.max(axis=0) + points.min(axis=0)) / 2
    points /= np.linalg.norm(points, axis=1).max()
    views[view_id] = points.tobytes()
    position["min"] = points.min(axis=0).tolist()
    position["max"] = points.max(axis=0).tolist()

    diffuse_index = model["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"][
        "index"
    ]
    diffuse_image = model["textures"][diffuse_index]["source"]
    for index, image_info in enumerate(model["images"]):
        view_id = image_info["bufferView"]
        with Image.open(io.BytesIO(views[view_id])) as image:
            image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
            if index == diffuse_image:
                views[view_id] = diffuse_jpeg(image.convert("RGB"))
                image_info["mimeType"] = "image/jpeg"
            else:
                buffer = io.BytesIO()
                image.convert("RGB").save(buffer, "PNG", optimize=True)
                views[view_id] = buffer.getvalue()
    for material in model["materials"]:
        material["pbrMetallicRoughness"]["metallicFactor"] = 0
    write_glb(output, model, views)


def grid(height, width, *, mesh=False):
    if mesh:
        theta = np.linspace(0, np.pi, height)
        phi = np.linspace(0, 2 * np.pi, width)
    else:
        theta = (np.arange(height) + 0.5) * np.pi / height
        phi = (np.arange(width) + 0.5) * 2 * np.pi / width
    theta, phi = np.meshgrid(theta, phi, indexing="ij")
    return np.stack(
        (np.sin(theta) * np.cos(phi), np.cos(theta), np.sin(theta) * np.sin(phi)),
        axis=-1,
    )


def relief_model(name):
    pallas = name == "Pallas"
    rng = np.random.default_rng(25271 if pallas else 15839)
    axes = np.array([1.0, 0.79, 0.91] if pallas else [1.0, 0.78, 0.86])
    color = np.array([118, 119, 121] if pallas else [140, 128, 112])
    crater_axes = rng.normal(size=(94 if pallas else 49, 3))
    crater_axes /= np.linalg.norm(crater_axes, axis=1, keepdims=True)
    crater_sizes = rng.uniform(0.032, 0.19 if pallas else 0.15, len(crater_axes))
    crater_axes[0] = np.array([0.78, 0.39, 0.48])
    crater_axes[0] /= np.linalg.norm(crater_axes[0])
    crater_sizes[0] = 0.32 if pallas else 0.37
    waves = rng.normal(size=(8, 3))
    phases = rng.uniform(-np.pi, np.pi, len(waves))

    def sample(directions):
        texture = np.zeros(directions.shape[:-1])
        for wave, phase in zip(waves, phases, strict=True):
            texture += np.sin(directions @ wave * 12 + phase) / len(waves)
        relief = (0.015 if pallas else 0.040) * (
            np.sin(3.5 * directions[..., 0] - 1) * np.cos(3 * directions[..., 2] + 2)
        ) + texture * 0.024
        tone = 1 + texture * 0.18
        for axis, radius in zip(crater_axes, crater_sizes, strict=True):
            distance = np.arccos(np.clip(directions @ axis, -1, 1)) / radius
            bowl = np.maximum(0, 1 - distance**2) ** 1.6
            rim = np.exp(-(((distance - 1) / 0.12) ** 2))
            depth = 0.23 * radius
            relief += depth * (0.20 * rim - bowl)
            tone += 0.016 * rim - 0.044 * bowl
        return relief, tone

    height, width = 57, 105
    directions = grid(height, width, mesh=True)
    relief, _ = sample(directions)
    surface = directions * (1 + relief[..., None]) * axes
    surface /= np.linalg.norm(surface, axis=-1).max()

    across = np.empty_like(surface)
    across[:, 1:-1] = surface[:, 2:] - surface[:, :-2]
    across[:, 0] = across[:, -1] = surface[:, 1] - surface[:, -2]
    normals = np.cross(across, np.gradient(surface, axis=0))
    normals[0], normals[-1] = [0, 1, 0], [0, -1, 0]
    normals /= np.linalg.norm(normals, axis=-1, keepdims=True)

    uv = np.stack(
        np.meshgrid(np.linspace(0, 1, width), np.linspace(0, 1, height)), axis=-1
    )
    row, column = np.indices((height - 1, width - 1))
    i = row * width + column
    triangles = np.stack(
        (i, i + 1, i + width, i + 1, i + width + 1, i + width), axis=-1
    )
    _, tone = sample(grid(512, 1024))
    tone += rng.normal(0, 0.018, tone.shape)
    image = Image.fromarray(np.clip(tone[..., None] * color, 0, 255).astype(np.uint8))
    return surface, normals, uv, triangles, diffuse_jpeg(image)


def original_model(name, output):
    surface, normals, uv, triangles, texture = relief_model(name)
    vertices = surface.reshape(-1, 3)
    sizes = [len(vertices), len(vertices), len(vertices), triangles.size]
    model = {
        "asset": {"version": "2.0", "generator": "Astro-3D asteroid artwork"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": name, "mesh": 0}],
        "meshes": [
            {
                "primitives": [
                    {
                        "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                        "indices": 3,
                        "material": 0,
                    }
                ]
            }
        ],
        "materials": [
            {
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "metallicFactor": 0,
                    "roughnessFactor": 0.97,
                }
            }
        ],
        "textures": [{"source": 0}],
        "images": [{"bufferView": 4, "mimeType": "image/jpeg"}],
        "bufferViews": [{"target": 34962} for _ in range(3)] + [{"target": 34963}, {}],
        "accessors": [
            {
                "bufferView": index,
                "componentType": component,
                "count": count,
                "type": kind,
            }
            for index, (component, count, kind) in enumerate(
                zip(
                    [5126, 5126, 5126, 5123],
                    sizes,
                    ["VEC3", "VEC3", "VEC2", "SCALAR"],
                    strict=True,
                )
            )
        ],
    }
    model["accessors"][0].update(
        min=vertices.min(axis=0).tolist(), max=vertices.max(axis=0).tolist()
    )
    views = [array.astype("<f4").tobytes() for array in (surface, normals, uv)]
    views.extend([triangles.astype("<u2").tobytes(), texture])
    write_glb(output, model, views)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--ceres", required=True, type=Path, help="NASA VTAD source GLB"
    )
    parser.add_argument(
        "--vesta", required=True, type=Path, help="NASA VTAD source GLB"
    )
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    nasa_model(args.ceres, args.output / "ceres.glb")
    nasa_model(args.vesta, args.output / "vesta.glb")
    for name in ("Pallas", "Juno"):
        original_model(name, args.output / f"{name.lower()}.glb")


if __name__ == "__main__":
    main()
