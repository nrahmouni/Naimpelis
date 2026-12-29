"""CPU-only CineStudio analysis. stdout is reserved for the JSON result."""
import json
import sys
from pathlib import Path


def normalize_cuts(values):
    """Sorted, deduplicated interior cut times (min 250 ms apart)."""
    cuts = []
    for value in sorted({max(0, int(round(float(value)))) for value in values}):
        if value <= 0:
            continue
        if cuts and value - cuts[-1] < 250:
            continue
        cuts.append(value)
    return cuts


def analyze(video, language, model_path):
    import cv2
    from scenedetect import AdaptiveDetector, SceneManager, open_video

    cv2.setNumThreads(1)
    stream = open_video(video)
    manager = SceneManager()
    manager.add_detector(AdaptiveDetector(min_scene_len=max(1, round(0.8 * stream.frame_rate))))
    manager.detect_scenes(video=stream, show_progress=False)
    cuts = normalize_cuts(
        round(start.get_seconds() * 1000)
        for start, _ in manager.get_scene_list()
        if start.get_frames() > 0
    )
    cues = []
    if model_path:
        from faster_whisper import WhisperModel

        if not Path(model_path).is_dir():
            raise ValueError("A local Whisper model directory is required")
        model = WhisperModel(model_path, device="cpu", compute_type="int8",
                             cpu_threads=2, num_workers=1, local_files_only=True)
        segments, _ = model.transcribe(video, language=language, beam_size=3,
                                       vad_filter=True, word_timestamps=True)
        for seg in segments:
            words = seg.words or []
            for n in range(0, len(words), 5):
                group = words[n:n+5]
                text = "".join(w.word for w in group).strip()
                if text and group[-1].end > group[0].start:
                    cues.append({"startMs": round(group[0].start*1000),
                                 "endMs": round(group[-1].end*1000), "text": text})
    return {"cuts": cuts, "cues": cues}


if __name__ == "__main__":
    if len(sys.argv) < 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("usage: sourceAnalyzer.py <video> [language] [whisper_model_dir]")
    language = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] else "es"
    model_path = sys.argv[3] if len(sys.argv) > 3 else ""
    result = analyze(sys.argv[1], language, model_path)
    cuts = normalize_cuts(result.get("cuts") or [])
    cues = [
        cue
        for cue in (result.get("cues") or [])
        if isinstance(cue, dict)
        and 0 <= cue.get("startMs", -1) < cue.get("endMs", -1)
        and str(cue.get("text", "")).strip()
    ]
    print(json.dumps({"cuts": cuts, "cues": cues}, ensure_ascii=False))
