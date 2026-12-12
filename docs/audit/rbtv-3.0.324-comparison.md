# RBTV+ 3.0.318 → 3.0.324 comparison

Static inspection of the supplied JADX archives, not a network or physical-device playback test.

| Metric | Old | New |
|---|---:|---:|
| versionCode | 318 | 324 |
| Android minSdk | 22 | 21 |
| Android targetSdk | 34 | 34 |
| ZIP entries | 18,516 | 22,599 |
| Java source entries | 8,404 | 10,320 |
| Smali entries | 8,404 | 10,320 |
| Resource entries | 1,706 | 1,957 |
| Java entries under com.rblive | 823 | 820 |
| ExoPlayer Java entries | 998 | 1,005 |
| Unique URL strings in com.rblive Java (same extraction method) | 30 | 30 |
| Complete explicit HLS/DASH/MP4 URLs in those strings | 0 | 0 |

25 of the app Java URL strings remained identical, five were added and five removed. These counts use a narrower scope than the original all-code inventory. The changed CRC counts cannot be interpreted as distinct feature changes because the decompiler and obfuscation can change file names and generated source.

## Observed changes
- Added network helper with health selection and cached checks; DNS manager now includes asynchronous cache refresh.
- PlayerViewModel has revisions, but the same named operations for buffering, retry, stream selection, match status and timer release appear in both versions.
- API model additions relate to sports stream/channel data, sports mapping and event lifecycle. No confirmed movie/episode catalog or complete playback URL was found in the app's own Java classes.
- Additional version-qualified Android TV layouts, lower minimum Android version, and PIP base activity revisions.
- Added advertising SDK classes and layouts; do not copy these.
- JADX reports 49 errors and 152 warnings for the new version, so static reconstruction is not guaranteed equivalent to runtime behavior.

## RiffanTV work
- Existing RiffanTV capabilities include PiP, adaptive HLS, health checks, source selection, episode prefetching and multi-view. Avoid duplicate implementations.
- Added common source health freshness and recovery ranking for VOD/live TV.
- Buffering events cannot keep postponing the same recovery timer; timers clear on source change/unmount and pause; stale callbacks cannot seek a newly loaded media source.
- VOD and live source selectors show measured connection health (not guaranteed video availability), preserve existing signal indexes and coordinate dialog focus.
- Added opt-in diagnostics on native player errors: network state, actual decoded resolution, buffer ahead, media error code and connection check status.
- The RBTV fixture integration is configurable with an authorized normalized feed; the supplied APK archives are not an authorized feed endpoint and the static inventory is not playable media.
- Added unit regression tests. Production and device tests are separate acceptance requirements.
