# Movie V3.0.0 — static audit and VOD integration

Input: base.apk_Decompiler.com.zip. Package com.esmoviecine.movie_es, versionCode 30000, versionName V3.0.0, minimum Android 24, target 33. 35,053 ZIP entries, 614 Java source files under com/mgs, three unique literal HTTP(S) URL strings in that subtree, zero explicit complete HLS/DASH/MP4 URLs in those strings. JADX reports 86 errors and 1,655 warnings. Static reconstruction is not runtime verification.

The application has movie/series detail views, season and episode selection, recommendation lists, audio/subtitle selection, search history, watch history, collection and download persistence. RiffanTV already has many of these capabilities. Do not copy third-party advertising libraries, private authentication or protected playback mechanisms. Per user instruction, do not implement episode credits, payment gates or credit-skipping automation.

## New integration

Set server environment variables:
- AUTHORIZED_VOD_FEED_URL: HTTPS endpoint supplied by an authorized content provider.
- AUTHORIZED_VOD_MEDIA_HOSTS: comma-separated exact authorized media hosts.
- AUTHORIZED_VOD_FEED_TOKEN: optional provider-issued bearer token, server side only.

The configured endpoint receives mediaType (movie or tv), tmdbId, and for TV, season and episode. Response identity must match exactly. Response fields: mediaType, tmdbId, season/episode (TV only), expiresAt in Unix milliseconds, sources (array with url, lang, optional label/quality), subtitles (array with url, lang, optional label). Only authorized HTTPS HLS/MP4 and SRT/VTT hosts are accepted. Responses must remain valid for at least 120 seconds; cached extraction results cannot outlive the accepted feed expiration. Audio language codes are normalized and retained in the VOD source filter; additional languages are not automatically treated as Spanish.

Existing sources are retained. The provider request is bounded and fails open to existing catalog resolution. The feed contract is not an assertion that Movie V3.0.0 already serves this JSON. No actual title availability, licensing, or playback can be verified from this archive alone. Configure a licensed provider and test playback across devices before production.

## ClipBox-informed catalog and Dokploy deployment
The ClipBox archive contains 23,577 entries and the supplied textual inventory reports 574 literal URLs, 440 hosts and 954 path patterns. Java/provider/extractor code is a useful architectural reference, but this inventory alone does not establish a licensed video feed. Existing ClipBox, TMDB and subtitle integrations remain available. No decryption endpoints, private credentials, advertising SDKs or credit skipping were added.

Optional AUTHORIZED_VOD_CATALOG_URL is a separately configured authorized metadata API. Request query fields: mediaType, query, category, sort, page, language. Response: {mediaType,page,hasMore,items:[{mediaType,tmdbId,title,originalTitle,year,rating,overview,poster,backdrop,languages,adult}]}. Use only titles that the provider is authorized to deliver. Existing movie/series and ClipBox discovery paths merge by exact TMDB identity. No playback URL is stored in this catalog cache. Metadata uses the existing distributed store (Redis first, PostgreSQL/local fallback), bounded TTL and in-process coalescing. Existing extracted signed media URLs are not written to durable storage by the new authorized feed path. Set provider variables using Dokploy's server environment; don't commit credentials. No additional database or Redis container is required.

Progressive subtitle timing correction is available in the shared player settings alongside the existing fixed offset. It is manual, not Whisper-based AI synchronization; no introduction/credits feature was added. Physical Samsung/Tizen and deployment acceptance tests are still required.
