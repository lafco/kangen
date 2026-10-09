#!/usr/bin/env python3
"""Gera ícones PNG placeholder do app Tauri (sem dependências externas).

Uso: python3 scripts/make-tauri-icons.py
Substitua os arquivos gerados por um ícone de verdade quando quiser.
"""

import os
import struct
import zlib

OUT = "frontend/src-tauri/icons"
SIZES = {
    "32x32.png": 32,
    "128x128.png": 128,
    "128x128@2x.png": 256,
    "icon.png": 512,
}

TOP = (0x4F, 0x8C, 0xFF)
BOTTOM = (0x2B, 0x5F, 0xD9)


def chunk(kind: bytes, data: bytes) -> bytes:
    body = struct.pack(">I", len(data)) + kind + data
    return body + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)


def make_png(size: int) -> bytes:
    raw = bytearray()
    for y in range(size):
        raw.append(0)  # filtro: none
        t = y / max(size - 1, 1)
        r = round(TOP[0] + (BOTTOM[0] - TOP[0]) * t)
        g = round(TOP[1] + (BOTTOM[1] - TOP[1]) * t)
        b = round(TOP[2] + (BOTTOM[2] - TOP[2]) * t)
        raw += bytes((r, g, b, 255)) * size

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    return png


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    for name, size in SIZES.items():
        path = os.path.join(OUT, name)
        data = make_png(size)
        with open(path, "wb") as handle:
            written = handle.write(data)
        print(f"escrito {path} ({size}x{size}, {written} bytes)")


if __name__ == "__main__":
    main()
