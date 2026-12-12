#!/usr/bin/env python3
"""
RiffanTV Server-Side Librosa Audio Analysis Worker (ISC-compatible)

Reads a single validated local audio/video file path passed via argv[1],
runs librosa beat tracking + onset strength + RMS energy extraction,
and prints deterministic JSON to stdout.
Never uses shell execution or network calls.
"""

import json
import os
import sys


def main() -> int:
    if len(sys.argv) < 2:
        print(json.dumps({"ok": False, "error": "Missing media path"}))
        return 2

    media_path = os.path.abspath(sys.argv[1])
    if not os.path.isfile(media_path):
        print(json.dumps({"ok": False, "error": "Media file not found"}))
        return 2

    try:
        import librosa  # type: ignore
        import numpy as np  # type: ignore
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"librosa_unavailable: {exc}"}))
        return 3

    try:
        sr = 22050
        y, sr = librosa.load(media_path, sr=sr, mono=True, duration=180.0)
        duration_sec = float(librosa.get_duration(y=y, sr=sr))
        if duration_sec < 0.4 or y.size < 1024:
            print(json.dumps({"ok": False, "error": "Audio too short"}))
            return 4

        hop_length = 512
        onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop_length)
        tempo, beat_frames = librosa.beat.beat_track(
            onset_envelope=onset_env, sr=sr, hop_length=hop_length
        )
        bpm_val = float(tempo[0]) if hasattr(tempo, "__len__") else float(tempo)
        if not np.isfinite(bpm_val) or bpm_val <= 30.0:
            bpm_val = 120.0

        beat_times = librosa.frames_to_time(beat_frames, sr=sr, hop_length=hop_length)
        onset_frames = librosa.onset.onset_detect(
            onset_envelope=onset_env, sr=sr, hop_length=hop_length, backtrack=False
        )
        onset_times = librosa.frames_to_time(onset_frames, sr=sr, hop_length=hop_length)

        rms = librosa.feature.rms(y=y, hop_length=hop_length)[0]
        rms_max = float(np.max(rms)) if rms.size > 0 else 1.0
        onset_max = float(np.max(onset_env)) if onset_env.size > 0 else 1.0
        rms_norm = rms / max(rms_max, 1e-6)
        onset_norm = onset_env / max(onset_max, 1e-6)

        frame_count = min(int(rms_norm.size), int(onset_norm.size))
        stride = max(1, frame_count // 120)
        energy_curve = []
        for idx in range(0, frame_count, stride):
            t_sec = float(librosa.frames_to_time(idx, sr=sr, hop_length=hop_length))
            end = min(frame_count, idx + stride)
            energy_curve.append({
                "timeSec": round(t_sec, 3),
                "rms": round(float(np.max(rms_norm[idx:end])), 3),
                "onset": round(float(np.max(onset_norm[idx:end])), 3),
            })

        beats_list = [round(float(t), 3) for t in beat_times]
        downbeats_list = [beats_list[i] for i in range(0, len(beats_list), 4)]
        onsets_list = [round(float(t), 3) for t in onset_times]

        result = {
            "ok": True,
            "engine": "librosa_python",
            "durationSec": round(duration_sec, 3),
            "sampleRate": int(sr),
            "bpm": round(bpm_val, 1),
            "beatIntervalSec": round(60.0 / max(45.0, bpm_val), 3),
            "confidence": 0.92 if len(beats_list) >= 4 else 0.45,
            "beatsSec": beats_list,
            "downbeatsSec": downbeats_list,
            "onsetPeaksSec": onsets_list,
            "energyCurve": energy_curve,
        }
        print(json.dumps(result))
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
