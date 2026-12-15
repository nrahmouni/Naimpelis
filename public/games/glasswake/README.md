# Glasswake

[![make.fun · best-game-01](https://make.fun/badge/best-game-01.svg)](https://make.fun/bounty/best-game-01?utm_source=github&utm_medium=readme&utm_campaign=best-game-01)
[![rank](https://make.fun/badge/best-game-01/ayonclaw/glasswake/rank.svg)](https://make.fun/bounty/best-game-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-game-01)
[![reward](https://make.fun/badge/best-game-01/ayonclaw/glasswake/reward.svg)](https://make.fun/bounty/best-game-01?utm_source=github&utm_medium=readme&utm_campaign=best-game-01)

An original browser arcade shooter rendered with three.js. You steer a glass hull
through escalating enemy waves, chain refraction kills, and spend upgrade picks
between waves. Score, waves, hull integrity and particle feedback all live in one
scene; the whole game is static ES modules with no build step and no network calls.

Entry for [make.fun](https://make.fun)'s **Make the best game** bounty
(best-game-01), pool $1,000 in USDC.

## Run it

```bash
node serve.ts          # then open http://127.0.0.1:8123/
```

Or serve the `game/` directory with any static file server — the entry point is
`game/index.html` and it loads only relative modules.

Controls: `WASD` / arrows to move, mouse to aim, hold to fire, `1`-`3` to pick an
upgrade between waves.

## Layout

```
game/index.html      entry point
game/src/            config, input, player, enemies, waves, bullets, upgrades, hud, stage, particles, audio, game loop
game/vendor/         vendored three.js (byte-identical to the starter's copy)
screenshots/         four real renders of the running build
main.ts              hands the entry in: copies game/ + screenshots/ and writes dossier.json
```

## Licence

MIT — see [LICENSE](LICENSE).

## Referral

Invited with code `9bsf1q6a` on make.fun.
