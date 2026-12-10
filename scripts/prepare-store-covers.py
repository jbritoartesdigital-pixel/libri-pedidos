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
