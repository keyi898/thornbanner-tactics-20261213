[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/keyi898/thornbanner-tactics-20261213/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/keyi898/thornbanner-tactics-20261213/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

# Ember Standard — Turn-Based Tactics

A complete, original turn-based tactics game in plain HTML/CSS/JavaScript.
No libraries, no build step, no network requests: serve `game/` with any
static server and open it in desktop Chrome.

```sh
python3 -m http.server --directory game 8080
# then open the local address it prints
```

## The battle

Captain Vhar's warband (8 foes) holds the ford of the Cinder Vale. Your
company of 5 heroes — knight, archer, ember mage, cleric, scout — must rout
them within 12 rounds.

- **Grid & terrain:** 12×9 map split by a river with one ford. Forest gives
  cover (−25% to be hit), hills extend ranged reach (+1 range, +10% hit),
  ruins block movement and shots.
- **Turns:** you command your whole company (each hero moves once and acts
  once, in either order), then the warband answers. The turn-order strip is
  sorted by Speed; greyed portraits have acted.
- **Damage forecast:** hovering a foe in range previews hit %, damage, crit,
  every modifier by name (cover, high ground, flanking), and the
  counterattack — before you commit.
- **Abilities** (3-round cooldowns): Shield Slam stuns, Piercing Shot ignores
  cover, Ember Nova burns a 3×3 area, Mend heals, Shadowstep teleports.
- **Enemy AI:** scores every reachable tile for damage dealt, kills, cover,
  high ground and danger stood in; ranged foes keep their distance.
- **Controls:** mouse (click select / move / attack) and keyboard
  (WASD/arrows cursor, Enter confirm, Esc cancel, Space wait, Tab next hero,
  E end phase, H help). WebAudio synth sound, mutable.

## Layout

- `game/index.html` + `game/css/style.css` — page and panels
- `game/js/board.js` — terrain, movement ranges, line of sight
- `game/js/units.js` — classes and rosters
- `game/js/combat.js` — damage forecast and strike resolution
- `game/js/ai.js` — warband planning
- `game/js/render.js` — canvas painting (terrain, overlays, silhouettes)
- `game/js/input.js` — mouse/keyboard intents
- `game/js/audio.js` — synthesized sound effects
- `game/js/main.js` — state, turn flow, abilities, panels
- `main.ts` — hand-in program (copies `game/` + `screenshots/`, writes dossier)
- `screenshots/` — real browser renders of the game

MIT licensed; see `LICENSE`.
