"""Prepare ONLY the reviewed short Muse clips (never the original invitations).

Usage: python3 scripts/prepare-store-gallery.py /path/to/reviewed-clips
Requires ffmpeg/ffprobe. Input must contain the 21 reviewed .mp4 files,
with the exact names recorded in the Muse gallery index. Review all media
visually for personal details before committing the generated assets.
"""
import argparse
import json
import pathlib
import subprocess
import tempfile
import shutil
import re
import hashlib

root = pathlib.Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("source", nargs="?", type=pathlib.Path, default=root / "assets/store-gallery")
parser.add_argument("--allow-partial", action="store_true", help="Homologation only; never for production.")
args = parser.parse_args()
source = args.source
registry_text = (root / "public/js/client-v3-shop-muse.js").read_text()
registry = json.loads(re.search(r"Object.freeze\((\[.*?\])\.map\(Object.freeze\)\)", registry_text, re.S).group(1))
ids = [row["id"] for row in registry]
assert len(ids) == len(set(ids)) == 21
# Reassemble large reviewed clips transferred in byte-exact parts.
# Verify full-file SHA-256 before ffmpeg sees the media.
split_clips = {
    "03-sophya-15-anos-borboletas-abertura": (2, "39d26a73f1c07166922d63d44db3e8fbbcd3f48fb8ab070c24ff317a2e9e3caf"),
    "13-julia-15-anos-fundo-do-mar-abertura": (2, "4082fc9226a1afe1c1da1beab5f06ee0465da9d52494bf6bd887559db8bc0fcb"),
    "14-alice-emilly-vicky-abertura": (3, "8a214aad0e3f4f1d39ce410768889ae3a84ad11d9ce2726bbb3384d2235d5478"),
}
for name, (count, digest) in split_clips.items():
    path = source / (name + ".mp4")
    parts = [source / (name + f".mp4.part-{i:02d}") for i in range(count)]
    if path.is_file():
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise SystemExit(f"Reviewed clip checksum mismatch: {name}")
        continue
    if not any(part.exists() for part in parts):
        continue
    if not all(part.is_file() for part in parts):
        raise SystemExit(f"Incomplete split reviewed clip: {name}")
    data = b"".join(part.read_bytes() for part in parts)
    if hashlib.sha256(data).hexdigest() != digest:
        raise SystemExit(f"Reassembled clip checksum mismatch: {name}")
    path.write_bytes(data)
missing = [name for name in ids if not (source / (name + ".mp4")).is_file()]
if missing:
    print("Missing reviewed clips: " + ", ".join(missing))
    if not args.allow_partial:
        raise SystemExit("Production gallery must contain all 21 reviewed clips.")
ids = [name for name in ids if name not in missing]
if not ids:
    raise SystemExit("No reviewed clips available.")
target = root / "public/images/store-gallery"
if target.exists():
    raise SystemExit("Destination already exists; review and remove it before regeneration.")
with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
    staging = pathlib.Path(tmp) / "store-gallery"
    staging.mkdir()
    for name in ids:
        path = source / (name + ".mp4")
        info = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(path)]))
        duration = float(info["format"]["duration"])
        assert 0 < duration <= 11, f"Clip exceeds reviewed duration: {name}"
        assert any(s["codec_type"] == "video" for s in info["streams"]), name
        assert path.stat().st_size <= 12 * 1024 * 1024, f"Clip too heavy: {name}"
        out = staging / (name + ".mp4")
        # Copy only the reviewed clip, with metadata stripped.
        subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-map", "0:v:0", "-map", "0:a:0?", "-map_metadata", "-1", "-map_chapters", "-1", "-c", "copy", "-movflags", "+faststart", str(out)], check=True)
        subprocess.run(["ffmpeg", "-v", "error", "-ss", str(min(1, duration / 2)), "-i", str(out), "-frames:v", "1", "-vf", "scale=640:-2", "-quality", "82", str(staging / (name + ".webp"))], check=True)
    (staging / "manifest.json").write_text(json.dumps({"ids": ids}, ensure_ascii=False, indent=2))
    shutil.move(str(staging), str(target))
print(f"{len(ids)}/21 clips and matching real thumbnails prepared; visual approval remains mandatory.")
