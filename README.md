# Lantern Derby — Harbor Lanterns vs Cinder Rovers

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/xingj1987/soccer-game/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/xingj1987/soccer-game/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

A 7-a-side soccer derby under harbor floodlights. The teal Harbor Lanterns
and the ember-red Cinder Rovers — two invented clubs with named squads —
play a full match on a marked pitch: pass, press, shoot, tire, and mind
the laws. One player against the CPU, or two players on one keyboard.

Open `game/index.html` in desktop Chrome (or run `node serve.ts` and visit
http://localhost:8080). The game is static files with no build step: canvas
art, WebAudio sound, zero network requests, zero image assets.

## How to play

- **Move** with WASD. The mouse aims: the dashed line is your pass and
  shot lane. Player 2 uses the arrow keys and the `, . /` cluster.
- **Pass** with a left click (or J): the ball travels to the teammate your
  aim picks, led into his run. **Through ball** (E or L) plays him into
  space ahead of the defence.
- **Shoot** by holding the right mouse button (or Space) to charge, then
  releasing. Power lifts the ball — too much from close range sails over
  the bar; placed corners beat the keeper.
- **Press and tackle** with the pass button on defence; a sliding lunge
  (F) reaches further but a tackle from behind is a foul — in the box, a
  penalty. Three fouls earn a yellow card, five a red.
- **Sprint** with Shift. Sprinting drains stamina; tired legs run slower
  and shoot weaker. The bar over your player shows what is left.
- **Switch player** with C or Tab. Your controlled player also follows
  the ball automatically — the pass receiver, then the nearest defender.

The laws are all here: kickoffs, throw-ins, corners, goal kicks, free
kicks with a wall's worth of room, penalties, offside judged at the pass,
half time with swapped ends, and — if the derby is drawn at full time — a
five-kick penalty shootout with sudden death. A goal brings confetti, a
crowd roar and a slow-motion replay (any key skips it). The scoreboard
shows the score, the match minute and clock, possession, shots and fouls,
and a commentary line calls the action by name.

Match length (5, 8 or 12 minutes), mode (vs CPU or 2 players) and CPU
difficulty (Casual, Pro, Legend) are set on the title screen, where a
live CPU-vs-CPU derby plays behind the menu.

## Design notes

The football is a fixed-step simulation split by job: `match.js` runs the
clock and the phases, `physics.js` rolls and lifts the ball and judges
the lines, `players.js` owns legs, lungs and tackles, `ai.js` decides —
carriers weigh shot against pass against dribble, the nearest defender
presses while the second contains, team-mates shift as a unit and run
channels, keepers guard the arc and dive a beat late so corners can beat
them. Shaping a move pays: quick pass streaks pull the pressing shape out
of position, and the commentary notices. Sound is synthesized live —
boot on ball, the post's clang, the whistle, and a crowd whose swell
follows how close the ball is to a goal.

## Entry layout

- `game/index.html` — the page; loads the ES modules under `game/src/`.
- `game/src/` — config, random, state, physics, players, rules, ai,
  match, input, audio, render, shots and main: one clear job each.
- `main.ts` — copies `game/` and `screenshots/` to `/output` and writes
  `/output/dossier.json` via `buildDossier` from
  `vendor/makefun-game.ts` (kit library, copied unchanged).
- `screenshots/` — four real renders of the running game in headless
  Chrome (deterministic `?shot=` staging), first by name is the cover.
