# assets/music — Música de fondo CineStudio V4

## Archivos presentes
- `dark_thriller.mp3`, `emotional_drama.mp3`, `epic_tension.mp3`: pistas curadas del proyecto (28.032 s cada una).
- `*-long.mp3`: extensiones generadas localmente de ≥120 s para evitar el bucle seco de 28 s.

## Cómo se generaron las pistas largas (`*-long.mp3`)
No es audio sintético: se encadenan **5 copias de la pista curada existente** con un **crossfade de 3 s (triangular) entre repeticiones**, y se aplica **fade-in de 1 s al inicio y fade-out de 1 s al final** para que los límites del archivo sean suaves. Cada salida dura ~128 s y puede repetirse con `-stream_loop -1` sin chasquido audible entre repeticiones.

Procedimiento (bash + ffmpeg), ejecutado una vez por pista `<mood>`:

```bash
src="assets/music/<mood>.mp3"
ffmpeg -y -i "$src" /tmp/cur.wav
for i in 2 3 4 5; do
  ffmpeg -y -i /tmp/cur.wav -i "$src" \
    -filter_complex "[0:a][1:a]acrossfade=duration=3:c1=tri:c2=tri" \
    -t 200 /tmp/next.wav
  cp /tmp/next.wav /tmp/cur.wav
done
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 /tmp/cur.wav)
sof=$(awk -v d="$dur" 'BEGIN{printf "%.3f", d-1}')
ffmpeg -y -i /tmp/cur.wav \
  -af "afade=t=in:st=0:d=1,afade=t=out:st=$sof:d=1" \
  -codec:a libmp3lame -qscale:a 2 "assets/music/<mood>-long.mp3"
ffprobe -v error -show_entries format=duration -of csv=p=0 "assets/music/<mood>-long.mp3"
```

Duración verificada con `ffprobe`: 128.040 s para los tres moods.

## Licencia
Las pistas base son assets del proyecto (sin licencia externa atribuida en este repositorio). Los archivos `*-long.mp3` son extensiones derivadas generadas por CineStudio con ffmpeg a partir de esas pistas base; no incorporan material con licencia externa.

## Uso en el servicio
- `resolveMusicAssetPath(mood)` sigue devolviendo `assets/music/<mood>.mp3` (compatibilidad con tests existentes).
- `resolveMusicPlaylist(mood)` (exportado desde `server/services/cineStudioV4/research.ts`) devuelve `<mood>-long.mp3` si existe, o `<mood>.mp3` si no, para que `render.ts` lo use con `-stream_loop -1` (o repita el corto con crossfade).
