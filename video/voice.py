"""Voice-over for the HARBR demo video: one MP3 per script segment (edge-tts, en-US-AndrewMultilingualNeural, -4%),
plus public/vo/timing.json with each segment's duration and word timings, which the Remotion composition syncs to.
Run: python voice.py"""
import asyncio, json, pathlib, subprocess

import edge_tts

VOICE = "en-US-AndrewMultilingualNeural"
RATE = "-4%"
ROOT = pathlib.Path(__file__).parent
OUT = ROOT / "public" / "vo"


def duration(path: pathlib.Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                       capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


async def one(seg: dict) -> dict:
    # The service sometimes answers with no audio; retry a few times before giving up.
    for attempt in range(8):
        try:
            return await once(seg)
        except Exception as e:  # NoAudioReceived, socket timeouts: the service is intermittent
            print(f"  {seg['id']}: {type(e).__name__}, retry {attempt + 1}")
            await asyncio.sleep(3 + attempt * 2)
    raise RuntimeError(f"no audio for {seg['id']}")


async def once(seg: dict) -> dict:
    path = OUT / f"{seg['id']}.mp3"
    stamp = OUT / f"{seg['id']}.txt"  # the text this mp3 was made from: unchanged text is not regenerated
    if path.exists() and stamp.exists() and stamp.read_text(encoding="utf-8") == seg["text"] and path.stat().st_size > 0:
        return {"id": seg["id"], "file": f"vo/{path.name}", "dur": duration(path), "words": []}
    words = []
    com = edge_tts.Communicate(seg["text"], VOICE, rate=RATE)
    with open(path, "wb") as f:
        async for chunk in com.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                words.append({"t": chunk["offset"] / 1e7, "w": chunk["text"]})
    if path.stat().st_size == 0:
        raise edge_tts.exceptions.NoAudioReceived("empty file")
    stamp.write_text(seg["text"], encoding="utf-8")
    return {"id": seg["id"], "file": f"vo/{path.name}", "dur": duration(path), "words": words}


async def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    script = json.loads((ROOT / "script.json").read_text(encoding="utf-8"))
    res = [await one(s) for s in script]
    (OUT / "timing.json").write_text(json.dumps(res, indent=1), encoding="utf-8")
    total = sum(r["dur"] for r in res)
    for r in res:
        print(f"{r['id']:10s} {r['dur']:6.2f}s")
    print(f"total voice {total:.1f}s")


asyncio.run(main())
