# ClipBox technical inventory

The supplied file `rutas_clipbox.txt` has SHA-256 `e2495d5e90ba8b9dff8e3d31d7129b5b8ca16cee8984136ac0fe0fe0cbf2043b`. There are 570 unique URL lines, 440 host groups, 954 route-pattern lines, and 4 media-reference rows. The 574-row registry contains audit identifiers rather than remote playback links. No source was verified playable. A literal URL or HTTP success is not a licensed media signal.

The prior embedded inventory padded counts using fabricated hosts and patterns; that generator was removed. The ClipBox vault now displays the actual audit registry with filters and pagination. If the private source file is mounted, the server parses its actual metadata and reports the file fingerprint. Raw URLs and decoded tokens are not returned by the public inventory API.

Dokploy: optionally mount the original file read-only at `/app/private/rutas_clipbox.txt` and set `CLIPBOX_INVENTORY_FILE=/app/private/rutas_clipbox.txt`. Set `CLIPBOX_APPROVED_PROBE_HOSTS` only for operator-authorized hosts; by default none are enabled for probing. No new PostgreSQL or Redis service is needed. The existing authorized catalog and playback feeds are separate and unchanged. This is not a deployment verification, and the registry does not import unlicensed streams. Whisper and DLNA are outside this patch.
