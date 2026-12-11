"""Reassemble the approved store covers, validating the archive before publishing assets."""
from pathlib import Path, PurePosixPath
from zipfile import ZipFile
from io import BytesIO
import re

root = Path(__file__).resolve().parents[1]
parts = sorted((root / "assets/store-covers").glob("part-*.bin"))
assert [p.name for p in parts] == [f"part-{i:02d}.bin" for i in range(15)], "Pacote de capas incompleto"
archive = b"".join(p.read_bytes() for p in parts)
destination = root / "public/images/store-covers"
with ZipFile(BytesIO(archive)) as z:
    names = z.namelist()
    covers = [n for n in names if n.endswith(".webp")]
    assert len(covers) == len(set(covers)) == 42, "Esperadas 42 capas distintas"
    assert set(names) == set(covers) | {"manifesto.json"}, "Entradas inesperadas"
    assert z.testzip() is None, "CRC inválido"
    for name in covers:
        assert re.fullmatch(r"[a-z0-9-]+/[a-z0-9_-]+\.webp", name), name
        data = z.read(name)
        assert data[:4] == b"RIFF" and data[8:12] == b"WEBP", name
        path = destination / PurePosixPath(name)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
print("42 capas aprovadas extraídas e verificadas")

# Apply only the four new wedding model covers. Preserve the validated 42-cover archive.
from shutil import which
from subprocess import run
from struct import unpack

convert = which("magick") or which("convert")
assert convert, "ImageMagick is required to prepare the store artwork"

def render_image(*args):
    run([convert, *map(str, args)], check=True)

def png_dimensions(file):
    with file.open("rb") as stream:
        header = stream.read(24)
    assert header[:8] == b"\x89PNG\r\n\x1a\n"
    return unpack(">II", header[16:24])

source_dir = root / "assets/store-covers"
wedding = source_dir / "wedding-refresh.png"
width, height = png_dimensions(wedding)
assert width == height and width % 2 == 0, "Expected square 2x2 wedding sheet"
cell = width // 2
for name, x, y in (
    ("premium", 0, 0),
    ("book", cell, 0),
    ("infinite", 0, cell),
    ("interactive_essential", cell, cell),
):
    path = destination / "casamento" / (name + ".webp")
    render_image(wedding, "-crop", f"{cell}x{cell}+{x}+{y}", "+repage",
                 "-strip", "-quality", "90", path)
    data = path.read_bytes()
    assert data[:4] == b"RIFF" and data[8:12] == b"WEBP", name

share = source_dir / "share-refresh.png"
preview = root / "public/images/libri-store-share-v3.png"
assert png_dimensions(share) == (1672, 941), "Unexpected share source"
render_image(share, "-resize", "1200x630^", "-gravity", "North",
             "-extent", "1200x630", "-strip", "PNG24:" + str(preview))
assert png_dimensions(preview) == (1200, 630), "Invalid Open Graph size"
print("4 capas de casamento atualizadas; nova prévia WhatsApp 1200 x 630 gerada")

# Same approved artwork, smaller and with a new URL for link-preview crawlers.
whatsapp = root / "public/images/libri-store-whatsapp-20261210.jpg"
for quality in (88, 82, 76, 70, 64, 58, 52, 46):
    render_image(preview, "-background", "white", "-alpha", "remove", "-alpha", "off",
                 "-strip", "-sampling-factor", "4:4:4", "-quality", str(quality), whatsapp)
    if whatsapp.stat().st_size <= 300 * 1024:
        break
assert 0 < whatsapp.stat().st_size <= 300 * 1024, "Preview exceeds 300 KiB"
assert whatsapp.read_bytes()[:3] == b"\xff\xd8\xff", "Invalid JPEG preview"
