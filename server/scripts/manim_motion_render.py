#!/usr/bin/env python3
"""
RiffanTV Optional Server-Side Manim Community Motion Graphics Worker (MIT)

Accepts a validated JSON specification file path and output directory to render
broadcast-grade animated title slates or sports xG telemetry clips via Manim CE
when `manim` is installed on the render host.
Never evaluates arbitrary Python expressions or shell commands.
"""

import json
import os
import sys


def main() -> int:
    if len(sys.argv) < 3:
        print(json.dumps({"ok": False, "error": "Usage: manim_motion_render.py <spec.json> <out.mp4>"}))
        return 2

    spec_path = os.path.abspath(sys.argv[1])
    out_path = os.path.abspath(sys.argv[2])
    if not os.path.isfile(spec_path):
        print(json.dumps({"ok": False, "error": "Spec file not found"}))
        return 2

    try:
        import manim  # type: ignore
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"manim_unavailable: {exc}"}))
        return 3

    try:
        with open(spec_path, "r", encoding="utf-8") as fh:
            spec = json.load(fh)
        title = str(spec.get("title", "RIFFANTV"))[:64]
        subtitle = str(spec.get("subtitle", "Broadcast & Cinema OS"))[:96]
        accent_hex = str(spec.get("accentHex", "#9146FF"))
        if not (len(accent_hex) == 7 and accent_hex.startswith("#")):
            accent_hex = "#9146FF"

        manim.config.pixel_width = int(spec.get("width", 1280))
        manim.config.pixel_height = int(spec.get("height", 720))
        manim.config.frame_rate = int(spec.get("fps", 30))
        manim.config.background_color = "#05060B"
        manim.config.output_file = out_path

        class RiffanBroadcastSlate(manim.Scene):
            def construct(self):
                bar = manim.Rectangle(width=0.18, height=1.8, fill_color=accent_hex, fill_opacity=1, stroke_width=0)
                bar.to_edge(manim.LEFT, buff=1.2)
                headline = manim.Text(title, font_size=54, weight=manim.BOLD, color="#F8FAFC")
                sub = manim.Text(subtitle, font_size=26, color="#94A3B8")
                group = manim.VGroup(headline, sub).arrange(manim.DOWN, aligned_edge=manim.LEFT, buff=0.25)
                group.next_to(bar, manim.RIGHT, buff=0.45)
                self.play(manim.GrowFromEdge(bar, manim.BOTTOM), run_time=0.45, rate_func=manim.smooth)
                self.play(manim.FadeIn(headline, shift=manim.RIGHT * 0.35), run_time=0.55)
                self.play(manim.FadeIn(sub, shift=manim.UP * 0.2), run_time=0.45)
                self.wait(1.2)
                self.play(manim.FadeOut(manim.VGroup(bar, group)), run_time=0.45)

        scene = RiffanBroadcastSlate()
        scene.render()
        print(json.dumps({"ok": True, "outputPath": out_path}))
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
