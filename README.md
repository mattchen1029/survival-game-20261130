# survival-game-20261130

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/mattchen1029/survival-game-20261130/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/mattchen1029/survival-game-20261130/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

**Ember Isle** — a top-down survival game. You wash up on a wild island and have to
last: chop trees for wood, break rocks for stone, pick berries to eat, and build a
campfire before dark — wolves hunt at night and fear its light. Craft a torch to
carry the light with you, a wooden spear to fight back, and palisade walls to hold
the pack off. Hunger drains, health fades when you starve, and a warm fire heals.
How many days can you survive?

The island is seeded and deterministic, the day/night clock turns every 150 seconds,
and the whole game is hand-written canvas 2D with tiny WebAudio synth sounds — no
libraries, no assets, no network.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — it plays offline in desktop Chrome, keyboard + mouse.

## Controls

- **Move:** WASD / arrow keys
- **Gather:** E (nearest tree, rock, berry bush — or feed a log to a campfire)
- **Use tool:** click (chop, smash, or swing at a wolf)
- **Hotbar:** 1 Axe · 2 Spear · 3 Torch · 4 Eat berries · 5 Eat meat
- **Craft:** C (campfire, torch, spear, palisade wall, cook meat)
- **Campfire:** B (quick-build, 5 wood + 3 stone)
- **Pause:** P or Esc · **Mute:** M · **Start / restart:** Space, Enter or click

## Screenshots

Staged deterministically from the game's own code (`?shot=day|night|craft|dawn&seed=7`):

- `1-day.jpg` — daytime: chopping wood by the pond, campfire built
- `2-night.jpg` — night: wolves circling the campfire light
- `3-craft.jpg` — the crafting panel open, inventory in hand
- `4-dawn.jpg` — dawn of day 2: the camp held through the night
