# Floodlight Derby

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/caizhaoqing1028-hash/makefun-floodlight-derby/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/caizhaoqing1028-hash/makefun-floodlight-derby/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A 3D seven-a-side soccer game under the floodlights, for the desktop browser, played with
keyboard and mouse: sixteen original clubs, four formations, friendlies and the sixteen-club
**Harbour Cup**, with its own kits, players, stadium and synthesised sound.

- **Sixteen clubs, five playing styles**: from the Harbour Lanterns and Northgate Kestrels to the
  Marrowgate Phoenix, each with its own kit (hoops, sash, stripes or halves, and a change kit when
  the shirts would clash), terrace colours and banners, squad, rating, usual formation and style:
  all-rounders, counter-attack pace, long shots and power, a relentless high press, or a patient
  side that sits deep. A style sets the computer side's pace, tackling, shooting and the mentality
  it starts in.
- **Four formations**: 2-3-1, 3-2-1, 2-2-2 and 3-1-2. Every club has its usual shape and you can
  pick yours on the title screen, where a tactics board shows where the seven stand; the shape
  sets each player's spot, how far he pushes on and who makes the late runs into the box.
- **The Harbour Cup**: all sixteen clubs drawn into a knockout bracket, from the round of 16 to the
  final. You play your ties; the other ties are settled from the clubs' ratings; a level tie goes
  to a penalty shootout. The bracket fills in round by round, full time shows your cup run, and
  the winner lifts the trophy. Or pick any two clubs for a friendly.
- **A complete match**: kick-off, two halves with stoppage time, ends switched at half time,
  throw-ins, corners, goal kicks, goals and own goals, and a full-time result with the scorers,
  possession, shots, passes, tackles, saves and the player of the match.
- **Shape a move, don't chase the ball**: aim with the mouse and the team-mate you would pass to
  lights up; right-click plays a pass weighted to arrive at their feet, Space drops a lofted
  through ball into the space ahead of a runner. Hold left-click to charge a shot: power adds pace
  and lift, the mouse picks the corner, and tired legs or a marker in your face spread it.
- **Skills and acrobatics**: Q spins a roulette past a challenge (no tackle can catch it), F flicks
  a rainbow over the man in front, Shift on a shot curls a finesse effort round the keeper, and a
  ball dropping out of the air is met first time: a volley, a diving header, or with your back to
  goal a bicycle kick. Computer players do all of it too, and defenders head crosses clear.
- **Stamina**: sprinting drains it and a tired player is slower and less accurate; the arc around
  your player shows what is left.
- **Pressing and mentality**: 1-3 set Deep Block, Balanced or High Press (how high the block sits
  and how many players hunt the ball); right-click without the ball calls an extra presser.
  Tackle with left-click, or commit to a slide with Space.
- **Computer teams that play**: a 2-3-1 that slides with the ball, support runs and late runs
  into the box, goal-side marking, crosses from the byline, and keepers that read the shot off the
  ball's flight and dive (sometimes the wrong way).
- **Four difficulty levels**: Rookie, Amateur, Pro and Legend set the computer side's pace, its
  keeper, how hard it tackles and how eager it is to shoot; your own keeper is always a Pro.
- **Feel**: a ball with real drag, bounce, curl and a shrinking shadow, a streak behind a struck
  shot, posts that ring, a net that bulges, thousands of fans who rise as the ball nears goal and
  erupt with fireworks and LED boards flashing GOAL, cheer squads behind each goal, and footballers
  whose stride lengthens with pace and whose actions blend into one another.

## Controls

| Keys | |
| --- | --- |
| WASD / arrows | move (Shift sprints) |
| Mouse | aim |
| Hold left click / J | charge and release a shot (hold Shift too for a finesse curler); on a ball in the air: volley, header or bicycle kick |
| Right click / K | pass to the highlighted team-mate (without the ball: call a press) |
| Space / L | lofted through ball (without the ball: slide tackle) |
| Left click (no ball) | tackle |
| Q · F | roulette spin · rainbow flick |
| E | switch player |
| 1, 2, 3 | Deep Block, Balanced, High Press |
| C · P · M | camera · pause · mute |

## Run it

```
node serve.ts          # then open http://localhost:8080
```

The game is static files in `game/`; three.js r170 is vendored as `game/vendor/three.module.min.js`
(MIT, from the npm package). Everything else, art and sound included, is drawn or synthesised by
the game's own code.

## Layout

- `game/src/` — the competition: `clubs.js` (the sixteen clubs, kits, change kits and styles),
  `formations.js` (the four shapes), `cup-bracket.js` (the draw, the ties, penalty shootouts); the
  simulation: `match-engine.js` (the fixed-step match), `match-rules.js`
  (kickoffs, set pieces, stoppage time, full time), `team-shape.js`, `pressing.js`,
  `tackling.js`, `stamina.js`, `passing.js`, `shooting.js`, `skill-moves.js`,
  `carrier-decisions.js` (the computer on the ball), `goalkeeper-ai.js`, `human-control.js`,
  `ball-possession.js`, `ball-physics.js`, `player-movement.js`; the 3D view
  (`scene-renderer.js`, `pitch-builder.js`, `stadium-builder.js`, `crowd.js`, `terrace-flags.js`,
  `cheer-squad.js`, `player-model.js`, `ball-model.js`, `field-markers.js`, `pitch-effects.js`,
  `goal-effects.js`, `camera-director.js`, `replay-director.js`, `model-library.js`); and the
  screens (`hud.js`, `commentary.js`, `screens.js`, `sound-effects.js`, `input.js`,
  `shot-scenes.js`).
- `screenshots/` — taken by `node tools/take-shots.mjs` from the game's own `?shot=` scenes.
- `main.ts` — the make.fun hand-in: copies `game/` and `screenshots/` and writes `dossier.json`.
- `tools/sim-check.mjs` — plays whole computer-vs-computer matches in Node to tune the AI;
  `tools/seed-scan.mjs` and `tools/find-moments.mjs` pick the match the screenshots tell.
- `art/build_player_parts.py` — the Blender script that lofts and smooths the footballers'
  and supporters' body parts and writes `game/assets/player-parts.bin`.

MIT licensed.
