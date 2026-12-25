# lumenfall-open-world

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/adan803/lumenfall-open-world/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/adan803/lumenfall-open-world/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

**Lumenfall — Keeper of the Drowned Stars** is a complete 3D open-world game
that runs offline in a desktop browser from the static files in `game/`.

Twelve stars fell into the valley last night and the lighthouse went dark.
You are the keeper: cross meadows, forest, lake shore and mountain on foot
or on your horse Chestnut, help the village, gather the fallen stars,
banish the shadow wisps and relight the beacon.

## The world

- One continuous valley: village with market and lamps, a lake with dock and
  boat, a striped lighthouse, a turning windmill, a ruined castle, a glowing
  stone circle, pine forest, dirt roads and signposts between them all.
- A full day/night cycle with sunrise and sunset colours, stars, fireflies,
  drifting clouds, and rain that sweeps in and passes.
- Six villagers who stroll, talk and point you onward; shadow wisps that
  hunt you in the wild places; a five-stage main quest with a golden marker,
  minimap, full map, compass and distance-free route roads.
- Sprinting with stamina, jumping and cloak-gliding from high places,
  sword combat, health, horseback riding and galloping, and progress saved
  in the browser between visits.
- All music and sound is synthesised live with WebAudio — a generative
  music-box score, birdsong, crickets, footsteps, gallops and star chimes.
  No audio, image or font files; the only vendored library is three.js.

## Controls

| Input | Action |
|---|---|
| WASD / arrows | Move |
| Mouse drag / wheel | Orbit camera / zoom |
| Shift | Sprint or gallop |
| Space | Jump, hold in the air to glide |
| F or click | Sword swing |
| E | Talk, mount/dismount, light the beacon |
| M | Valley map |
| T / R / N | Advance time / toggle rain / mute |

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve `game/` with any static HTTP server. It makes no network requests.

## Hand-in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the kit's vendored `vendor/makefun-game.ts`.

## Layout

- `game/index.html` — page, HUD and title screen
- `game/src/world.js` — terrain, lake, landmarks, forest, sky
- `game/src/actors.js` — hero, horse, villagers, wisps, stars, particles
- `game/src/audio.js` — generative WebAudio score and effects
- `game/src/main.js` — quests, movement, camera, combat, day cycle, HUD
- `game/vendor/three.min.js` — three.js (MIT), vendored minified

MIT licensed; see `LICENSE`.
