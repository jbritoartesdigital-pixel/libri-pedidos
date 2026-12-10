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
