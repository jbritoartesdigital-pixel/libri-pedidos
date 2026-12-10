"""Prepare reviewed Muse clips with optional validated high-quality optimization.
Preserve media offsets while removing MP4 container metadata, and verify
duration, track types, size and split-file checksums before publishing.
"""
import argparse
import hashlib
import json
import pathlib
import re
import shutil
import struct
import subprocess
import tempfile

root = pathlib.Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("source", nargs="?", type=pathlib.Path, default=root / "assets/store-gallery")
parser.add_argument("--allow-partial", action="store_true", help="Homologation only")
parser.add_argument("--optimize", action="store_true", help="Re-encode only large clips, keep smaller verified result")
args = parser.parse_args()
source = args.source
registry = json.loads(re.search(r"Object.freeze\((\[.*?\])\.map\(Object.freeze\)\)", (root / "public/js/client-v3-shop-muse.js").read_text(), re.S).group(1))
ids = [row["id"] for row in registry]
assert len(ids) == len(set(ids)) == 21
split_clips = {
    "03-sophya-15-anos-borboletas-abertura": (2, "39d26a73f1c07166922d63d44db3e8fbbcd3f48fb8ab070c24ff317a2e9e3caf"),
    "13-julia-15-anos-fundo-do-mar-abertura": (2, "4082fc9226a1afe1c1da1beab5f06ee0465da9d52494bf6bd887559db8bc0fcb"),
    "14-alice-emilly-vicky-abertura": (3, "8a214aad0e3f4f1d39ce410768889ae3a84ad11d9ce2726bbb3384d2235d5478"),
}

def reviewed_bytes(name):
    path = source / (name + ".mp4")
    if name in split_clips:
        count, digest = split_clips[name]
        parts = [source / (name + f".mp4.part-{i:02d}") for i in range(count)]
        if path.is_file():
            data = path.read_bytes()
        elif all(p.is_file() for p in parts):
            data = b"".join(p.read_bytes() for p in parts)
        elif any(p.exists() for p in parts):
            raise ValueError("Incomplete split clip: " + name)
        else:
            return None
        assert hashlib.sha256(data).hexdigest() == digest, "Split clip checksum mismatch: " + name
        return data
    return path.read_bytes() if path.is_file() else None

def boxes(data, start, end):
    pos = start
    while pos < end:
        if end - pos < 8:
            raise ValueError("Truncated MP4 box")
        size, kind = struct.unpack_from(">I4s", data, pos)
        header = 8
        if size == 1:
            if end - pos < 16:
                raise ValueError("Truncated extended box")
            size = struct.unpack_from(">Q", data, pos + 8)[0]
            header = 16
        elif size == 0:
            size = end - pos
        if size < header or pos + size > end:
            raise ValueError("Invalid MP4 box size")
        yield pos, kind, pos + header, pos + size
        pos += size

def sanitize(raw, name):
    assert 0 < len(raw) <= 12 * 1024 * 1024, "Clip size: " + name
    data = bytearray(raw)
    top = list(boxes(data, 0, len(data)))
    assert any(k == b"ftyp" for _,k,_,_ in top) and any(k == b"mdat" for _,k,_,_ in top), "Not MP4: " + name
    movies = [(a,b) for _,k,a,b in top if k == b"moov"]
    assert len(movies) == 1, "Missing movie header: " + name
    moov_start, moov_end = movies[0]
    children = list(boxes(data, moov_start, moov_end))
    mvhd = [(a,b) for _,k,a,b in children if k == b"mvhd"]
    assert len(mvhd) == 1, "Missing duration: " + name
    a,b = mvhd[0]
    version = data[a]
    assert version in (0,1) and b-a >= (32 if version else 20)
    scale = struct.unpack_from(">I", data, a + (20 if version else 12))[0]
    duration = struct.unpack_from(">Q" if version else ">I", data, a + (24 if version else 16))[0]
    assert scale and 0 < duration/scale <= 11, "Clip duration: " + name
    tracks = []
    dimensions = None
    for _,kind,ta,tb in children:
        if kind != b"trak":
            continue
        handlers = []
        for _,k,ma,mb in boxes(data,ta,tb):
            if k == b"mdia":
                for _,h,ha,hb in boxes(data,ma,mb):
                    if h == b"hdlr" and hb-ha >= 12:
                        handlers.append(bytes(data[ha+8:ha+12]))
        assert len(handlers) == 1 and handlers[0] in (b"vide",b"soun"), "Unexpected track: " + name
        tracks.extend(handlers)
        if handlers[0] == b"vide" and dimensions is None:
            headers = [(a,b) for _,k,a,b in boxes(data,ta,tb) if k == b"tkhd"]
            assert len(headers) == 1, "Missing track dimensions: " + name
            a,b = headers[0]
            assert b-a >= 44, "Invalid track header: " + name
            w,h = (round(v/65536) for v in struct.unpack_from(">II",data,b-8))
            m = struct.unpack_from(">9i",data,b-44)
            if abs(m[1]) > abs(m[0]) and abs(m[3]) > abs(m[4]):
                w,h = h,w
            assert 0 < w <= 8192 and 0 < h <= 8192, "Invalid video dimensions: " + name
            dimensions = {"width":w,"height":h}
    assert b"vide" in tracks and dimensions, "No video track: " + name
    # Replace metadata with equal-length free boxes: chunk offsets stay intact.
    def clean(start,end):
        for pos,kind,a,b in list(boxes(data,start,end)):
            if kind in (b"udta", b"meta", b"uuid", b"free", b"skip"):
                data[pos+4:pos+8] = b"free"
                data[a:b] = bytes(b-a)
            elif kind in (b"moov", b"trak", b"mdia", b"minf", b"stbl", b"edts", b"dinf"):
                clean(a,b)
            elif kind in (b"mvhd", b"tkhd", b"mdhd") and b-a >= 20:
                length = 16 if data[a] == 1 else 8
                data[a+4:a+4+length] = bytes(length)
    clean(0,len(data))
    return data, dimensions

def optimize_video(raw, name, dimensions, scratch):
    # Leave already-light files intact. Keep original if a smaller valid result is unavailable.
    if not args.optimize or len(raw) < 900_000:
        return raw, dimensions
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise RuntimeError("FFmpeg and ffprobe required for optimized gallery")
    src, out = scratch / (name + "-source.mp4"), scratch / (name + "-optimized.mp4")
    src.write_bytes(raw)
    def probe(path):
        info = json.loads(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration:stream=codec_type","-of","json",str(path)], timeout=20))
        return float(info["format"]["duration"]), sorted(x["codec_type"] for x in info["streams"])
    try:
        before = probe(src)
        subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-i",str(src),
          "-map","0:v:0","-map","0:a?","-map_metadata","-1","-map_chapters","-1",
          "-vf","scale=w='min(iw,1080)':h='min(ih,1080)':force_original_aspect_ratio=decrease:force_divisible_by=2",
          "-c:v","libx264","-preset","fast","-crf","20","-pix_fmt","yuv420p","-threads","2",
          "-c:a","aac","-b:a","96k","-movflags","+faststart",str(out)],check=True,timeout=90)
        candidate, shape = sanitize(out.read_bytes(),name)
        after = probe(out)
        if len(candidate) < len(raw)*.90 and abs(before[0]-after[0])<=.15 and before[1]==after[1] and abs(shape["width"]/shape["height"]-dimensions["width"]/dimensions["height"])<=.02:
            print(f"{name}: {len(raw)} -> {len(candidate)} bytes")
            return candidate, shape
    except (subprocess.SubprocessError, OSError, ValueError, AssertionError, KeyError) as error:
        print(f"{name}: keeping reviewed original ({type(error).__name__})")
    finally:
        src.unlink(missing_ok=True)
        out.unlink(missing_ok=True)
    return raw, dimensions

target = root / "public/images/store-gallery"
assert not target.exists(), "Destination already exists"
with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
    staging = pathlib.Path(tmp) / "store-gallery"
    staging.mkdir()
    approved = []
    dimensions = {}
    original_bytes = 0
    output_bytes = 0
    for name in ids:
        raw = reviewed_bytes(name)
        if raw is None:
            if args.allow_partial:
                continue
            raise ValueError("Missing reviewed clip: " + name)
        video, dimensions[name] = sanitize(raw,name)
        original_bytes += len(video)
        video, dimensions[name] = optimize_video(video, name, dimensions[name], pathlib.Path(tmp))
        output_bytes += len(video)
        (staging / (name + ".mp4")).write_bytes(video)
        approved.append(name)
    assert approved, "No reviewed clips"
    assert args.allow_partial or approved == ids, "Incomplete gallery"
    (staging / "manifest.json").write_text(json.dumps({"ids":approved,"dimensions":dimensions,"originalBytes":original_bytes,"outputBytes":output_bytes},ensure_ascii=False,indent=2))
    shutil.move(str(staging),str(target))
print(f"{len(approved)}/21 reviewed MP4 clips validated and prepared. Original: {original_bytes} bytes; published assets: {output_bytes} bytes.")
