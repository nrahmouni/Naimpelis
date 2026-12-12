# RBTV+ live sports signal integration

The provided APK inventory lists technical hosts and paths, not complete video URLs.
The APK's match/stream interfaces use dynamic parameters and protobuf responses.
This implementation does not reconstruct private authentication or turn API roots into fake playback links.

## Configuration

Configure an authorized provider's normalized JSON feed through server environment variables:
- `RBTV_AUTHORIZED_FEED_URL`: HTTPS URL of the authorized feed.
- `RBTV_AUTHORIZED_STREAM_HOSTS`: comma-separated exact HTTPS media hostnames.
- `RBTV_AUTHORIZED_FEED_TOKEN`: optional provider-issued bearer token, stored server-side.

The feed returns `{"signals":[...]}` where each entry has:
- `id`: stable source ID.
- `matchId`: exact RiffanTV match ID, as returned by the football board or sports catalog.
- `kickoffMs` and `expiresAt`: Unix timestamps in milliseconds.
- `streamUrl`: authorized HTTPS HLS manifest.
- Optional `label`, `lang`, `quality`.

The service adds sources only to live events with matching IDs and kickoff times (within 60 seconds). Expired, duplicate, non-HLS and unallowlisted links are discarded. Existing signals remain intact. Playback health is handled by the existing health monitor; receipt of a feed link is not proof of working video. If no feed is configured, no new sources are added. There is no client-facing arbitrary URL submission endpoint.

This normalized JSON contract is an integration interface, not a claim that the original RBTV+ API already exposes that contract. A licensed provider feed or authorized translation adapter is still required. Test with actual authorized media on web, mobile and television before production deployment.
