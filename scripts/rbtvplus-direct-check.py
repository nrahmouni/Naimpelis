#!/usr/bin/env python3
"""Read-only diagnosis of RiffanTV's existing RBTV native playback path.
No APK modifications, new extraction, or token logging.
Use --test-authorized only for content you are permitted to reproduce.
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://riffantv.duckdns.org"
MAX_RESPONSE = 8 * 1024 * 1024

def request_json(path, params=None):
    url = BASE + path
    if params:
        url += "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read(MAX_RESPONSE + 1)
        if len(data) > MAX_RESPONSE:
            raise ValueError("Respuesta demasiado grande")
        result = json.loads(data)
    if not isinstance(result, dict) or result.get("success") is not True:
        raise ValueError("Respuesta de API no válida")
    return result

def valid_http_url(value):
    if not isinstance(value, str) or len(value) > 16000:
        return False
    try:
        u = urllib.parse.urlsplit(value)
        return u.scheme == "https" and bool(u.hostname) and not u.username and not u.password
    except ValueError:
        return False

def probe_native(url, referer):
    if not shutil.which("ffmpeg"):
        print("FFmpeg no está instalado; no se ha probado la decodificación.")
        return False
    if not valid_http_url(url):
        print("Formato de URL no admitido por esta prueba.")
        return False
    # Reuse the same proxy route as the site's native RBTV board.
    query = {"url": url}
    if valid_http_url(referer):
        query["referer"] = referer
    proxy = BASE + "/api/hls-proxy/stream.m3u8?" + urllib.parse.urlencode(query)
    return decode_sample(proxy)

def decode_sample(url):
    try:
        result = subprocess.run(
            ["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error",
             "-rw_timeout", "8000000", "-i", url, "-t", "5",
             "-map", "0:v:0", "-map", "0:a:0?", "-progress", "pipe:1", "-f", "null", "-"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            text=True, timeout=45, check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        print("Tiempo agotado o FFmpeg no disponible.")
        return False
    frames = max((int(x) for x in re.findall(r"^frame=\s*(\d+)", result.stdout, re.M)), default=0)
    print(f"Fotogramas decodificados: {frames}; FFmpeg: {result.returncode}")
    return result.returncode == 0 and frames > 0

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--test-authorized", action="store_true", help="Probar una emisión autorizada desde el catálogo existente")
    parser.add_argument("--match-id", type=int, help="ID de la emisión autorizada que quieres probar")
    args = parser.parse_args()
    print("=== RBTV+ DIRECTO (SIN APKSIM) ===")
    print("Interfaz:", BASE + "/deportes/rbtv")
    try:
        data = request_json("/api/rbtv/live-matches", {"sportType": 0, "lang": "es"})
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, ValueError, OSError) as exc:
        print("Catálogo no disponible:", f"HTTP {exc.code}" if isinstance(exc, urllib.error.HTTPError) else type(exc).__name__)
        return 2
    matches = [m for m in data.get("matches", []) if isinstance(m, dict)]
    live = [m for m in matches if m.get("phase") == "live" and m.get("hasStream") and isinstance(m.get("matchId"), int)]
    print(f"Eventos: {len(matches)}; en directo con señal anunciada: {len(live)}")
    if not args.test_authorized:
        print("Diagnóstico de catálogo únicamente. No se ha abierto ninguna emisión.")
        return 0
    selected = next((m for m in live if m["matchId"] == args.match_id), None) if args.match_id is not None else (live[0] if live else None)
    if selected is None:
        print("No hay una emisión en directo elegible.")
        return 3
    print("Comprobación de emisión:", selected["matchId"])
    try:
        streams = request_json("/api/rbtv/match-streams", {"matchId": selected["matchId"], "sportType": selected.get("sportType", 0), "lang": "es"})
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, ValueError, OSError) as exc:
        print("Resolución fallida:", f"HTTP {exc.code}" if isinstance(exc, urllib.error.HTTPError) else type(exc).__name__)
        return 4
    channels = [ch for ch in streams.get("channels", []) if isinstance(ch, dict) and valid_http_url(ch.get("signedPrimaryUrl"))]
    print(f"Señales HTTPS anunciadas por RiffanTV: {len(channels)}")
    if not channels:
        print("No hay señal directa compatible en la respuesta.")
        return 5
    for i, channel in enumerate(channels[:2], 1):
        print(f"Prueba de señal {i}/" + str(min(len(channels), 2)))
        if probe_native(channel["signedPrimaryUrl"], channel.get("referer", "")):
            print("DECODIFICACIÓN DIRECTA CORRECTA. Comprueba visualmente que sea la emisión esperada, no una pantalla de error.")
            return 0
    print("No se ha podido confirmar la reproducción directa.")
    return 6

if __name__ == "__main__":
    sys.exit(main())
