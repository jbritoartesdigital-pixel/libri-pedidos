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

# New WhatsApp/Open Graph card: use the original wordmark and the three approved
# collection artworks, so the shared visual accurately represents the storefront.
# PNG is rendered deterministically at build time, independently of JavaScript.
from shutil import which
from subprocess import run
from tempfile import TemporaryDirectory

convert = which("magick") or which("convert")
if not convert:
    raise RuntimeError("ImageMagick is required to prepare the store share preview.")
images = root / "public/images"
font_serif = "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf"
font_sans = images.parent / "fonts/manrope-variable.ttf"
if not font_sans.is_file():
    font_sans = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

def render_image(*args):
    run([convert, *map(str, args)], check=True)

with TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    logo = tmp / "logo.png"
    render_image(images / "1c109090-7567-4c22-8cf3-bacf95b8521e.png",
                 "-trim", "+repage", "-resize", "285x94", logo)
    covers = []
    for name in ("convites", "identidade", "retrospectiva"):
        source = images / ("libri-colecao-" + name + ".webp")
        out = tmp / (name + ".png")
        render_image(source, "-resize", "348x232", "-gravity", "center",
                     "-background", "#fffcf9", "-extent", "348x232", out)
        covers.append(out)
    # Typography is inside the safe center for small link thumbnails. The three
    # large art panels below are real collection images, not invented products.
    args = ["-size", "1200x630", "xc:#f5eae5", "-fill", "#fffcf9",
            "-stroke", "#e6d5cd", "-strokewidth", "1",
            "-draw", "roundrectangle 22,22 1178,608 18,18",
            "-stroke", "none", str(logo), "-gravity", "North",
            "-geometry", "+0+49", "-composite", "-gravity", "North",
            "-font", font_serif, "-pointsize", "47", "-fill", "#493237",
            "-annotate", "+0+159", "Toda celebração começa",
            "-annotate", "+0+215", "com uma história.",
            "-gravity", "NorthWest"]
    for x, cover in zip((60, 426, 792), covers):
        args += ["-fill", "#eadbd5", "-draw",
                 f"roundrectangle {x-5},315 {x+353},557 8,8",
                 str(cover), "-geometry", f"+{x}+320", "-composite"]
    args += ["-gravity", "North", "-font", font_sans, "-pointsize", "23",
             "-fill", "#695357", "-annotate", "+0+570",
             "Convites digitais  •  Identidade visual  •  Retrospectivas",
             "-strip", "PNG24:" + str(images / "libri-store-share-v3.png")]
    render_image(*args)
print("Prévia WhatsApp da loja gerada: 1200 × 630 PNG")
