// The screenshot scenes behind ?shot=day|night|craft|dawn. Each one plays the real
// rules forward from a fresh island for a fixed number of steps, steered by a simple
// autopilot (walk to the nearest tree and chop it, pick berries, build a campfire when
// the wood and stone are in hand, eat when hungry, swing at any wolf that closes in),
// so the frame is what a short game really looks like and the same seed always gives
// the same frame.
import { STEP } from './config.js';
import { EVENT_OVER, KIND_BUSH, KIND_ROCK, KIND_TREE, isNight } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const SAMPLE = STEP;
/** The play scene runs this long, in seconds, before the frame is taken. */
const DAY_SECONDS = 55;
const NIGHT_SECONDS = 124;
const CRAFT_SECONDS = 70;
const DAWN_SECONDS = 175;
/** The autopilot gives up on a scene after this many simulated seconds. */
const LIMIT_SECONDS = 400;

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** The nearest thing worth walking to: a tree while wood is short, else a bush. */
function pickTarget(world) {
  const s = world.state;
  const p = s.player;
  const wantWood = s.inv.wood < 12;
  let best = null;
  let bestD = Infinity;
  for (const res of s.resources) {
    if (!res.active) continue;
    if (wantWood && res.kind !== KIND_TREE) continue;
    if (!wantWood && res.kind !== KIND_BUSH) continue;
    if (res.kind === KIND_BUSH && res.berries === 0) continue;
    const d = dist(p.x, p.y, res.x, res.y);
    if (d < bestD) { bestD = d; best = res; }
  }
  if (best) return { x: best.x, y: best.y, d: bestD, res: best };
  // Nothing of that kind left standing: fall back to any rock.
  for (const res of s.resources) {
    if (!res.active || res.kind !== KIND_ROCK) continue;
    const d = dist(p.x, p.y, res.x, res.y);
    if (d < bestD) { bestD = d; best = res; }
  }
  return best ? { x: best.x, y: best.y, d: bestD, res: best } : null;
}

/** The autopilot's memory: where it was a second ago, and a detour in progress. */
const pilot = { steps: 0, lastX: 0, lastY: 0, detour: 0, detourDir: 1, moveSteps: 0, home: false };

function resetPilot(world) {
  pilot.steps = 0;
  pilot.lastX = world.state.player.x;
  pilot.lastY = world.state.player.y;
  pilot.detour = 0;
  pilot.detourDir = 1;
  pilot.moveSteps = 0;
}

/**
 * One autopilot step: move toward the target, gather when close, build the campfire
 * as soon as it can be afforded, eat when hungry, swing at a wolf in reach.
 * If the castaway has barely moved in a second (stuck on the pond or a thicket), it
 * sidesteps for a moment instead of pushing straight into the obstacle.
 */
function autopilot(world) {
  const s = world.state;
  const p = s.player;
  const input = { mx: 0, my: 0, use: false, useX: 0, useY: 0, gather: false, feed: false, build: null, craft: null, eat: null, select: null, toggleTorch: false };
  pilot.steps += 1;
  // Stuck means trying to walk but not moving: standing still to chop a tree is
  // not stuck, so only count seconds spent mostly moving.
  if (pilot.steps % 60 === 0) {
    const moved = dist(p.x, p.y, pilot.lastX, pilot.lastY);
    if (pilot.moveSteps >= 30 && moved < 25 && pilot.detour === 0) {
      pilot.detour = 70;
      pilot.detourDir = -pilot.detourDir;
    }
    pilot.lastX = p.x;
    pilot.lastY = p.y;
    pilot.moveSteps = 0;
  }
  if (pilot.detour > 0) {
    pilot.detour -= 1;
    input.mx = -p.dirY * pilot.detourDir;
    input.my = p.dirX * pilot.detourDir;
    pilot.moveSteps += 1;
    return input;
  }
  // A wolf in reach gets the axe before anything else.
  let wolf = null;
  let wolfD = 120;
  for (const w of s.wolves) {
    const d = dist(p.x, p.y, w.x, w.y);
    if (d < wolfD) { wolfD = d; wolf = w; }
  }
  if (wolf) {
    input.use = true;
    input.useX = wolf.x;
    input.useY = wolf.y;
    const dx = wolf.x - p.x;
    const dy = wolf.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    input.mx = dx / len;
    input.my = dy / len;
    pilot.moveSteps += 1;
    return input;
  }
  if (p.hunger < 55 && s.inv.berry > 0) input.eat = 'berry';
  if (p.hunger < 40 && s.inv.cooked > 0) input.eat = 'meat';
  // Heading home: walk back to the campfire and stop beside it, for a frame that
  // shows the camp as well as the castaway.
  if (pilot.home) {
    const camp = s.structures.find((st) => st.kind === 'fire');
    if (camp) {
      const d = dist(p.x, p.y, camp.x, camp.y);
      if (d > 150) {
        input.mx = (camp.x - p.x) / d;
        input.my = (camp.y - p.y) / d;
        pilot.moveSteps += 1;
        return input;
      }
    }
  }
  // Build the campfire the moment the materials are in hand, then stand by it.
  const fire = s.structures.find((st) => st.kind === 'fire');
  if (!fire && s.inv.wood >= 5 && s.inv.stone >= 3) {
    input.build = 'fire';
    return input;
  }
  // At dusk and night the fire is home: stay close to its light and feed it.
  // By day, roam and gather instead of hovering beside it.
  if (fire && fire.fuel > 0 && (s.time.t >= 0.5 || isNight(s.time.t))) {
    const d = dist(p.x, p.y, fire.x, fire.y);
    if (d > 90) {
      input.mx = (fire.x - p.x) / d;
      input.my = (fire.y - p.y) / d;
      pilot.moveSteps += 1;
      return input;
    }
    if (isNight(s.time.t) && s.inv.wood > 0 && fire.fuel < 40) input.feed = true;
  }
  const target = pickTarget(world);
  if (!target) return input;
  if (target.d < 110) {
    input.gather = true;
    return input;
  }
  input.mx = (target.x - p.x) / target.d;
  input.my = (target.y - p.y) / target.d;
  pilot.moveSteps += 1;
  return input;
}

/** Run the world forward `seconds` of play with the autopilot at the wheel. */
function simulate(world, seconds) {
  const steps = Math.round(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    const events = world.step(SAMPLE, autopilot(world), false);
    if (events & EVENT_OVER) break;
  }
}

function craftSomething(world) {
  const s = world.state;
  if (s.inv.wood >= 2 && !s.player.torch) world.step(STEP, { mx: 0, my: 0, craft: 'torch' }, false);
  if (s.inv.wood >= 3 && s.inv.stone >= 2 && !s.player.spear) world.step(STEP, { mx: 0, my: 0, craft: 'spear' }, false);
}

/**
 * Set `world` to the named scene and return the screen to draw over it, the best score
 * to show and whether the crafting panel should be open.
 */
export function stageShot(name, world) {
  world.reset();
  resetPilot(world);
  const s = world.state;
  if (name === 'night') {
    simulate(world, NIGHT_SECONDS);
    // A night frame wants the threat in it: keep playing a little until a wolf
    // closes to within sight of the campfire, so the frame shows the hunt.
    for (let i = 0; i < 10; i += 1) {
      const near = s.wolves.some((w) => dist(w.x, w.y, s.player.x, s.player.y) < 380);
      if (near || s.player.hp <= 0 || s.time.t >= 0.94) break;
      simulate(world, 2);
    }
    return { screen: SCREEN_PLAY, best: s.score, craftOpen: false };
  }
  if (name === 'craft') {
    simulate(world, CRAFT_SECONDS);
    craftSomething(world);
    return { screen: SCREEN_PLAY, best: s.score, craftOpen: true };
  }
  if (name === 'dawn') {
    simulate(world, DAWN_SECONDS);
    // Walk home first, then stoke the fire and raise a wall at the camp, so the
    // dawn frame shows a camp that held through the night.
    pilot.home = true;
    simulate(world, 12);
    pilot.home = false;
    if (s.inv.wood >= 1) world.step(STEP, { mx: 0, my: 0, feed: true }, false);
    if (s.inv.wood >= 1) world.step(STEP, { mx: 0, my: 0, feed: true }, false);
    if (s.inv.wood >= 4) world.step(STEP, { mx: 0, my: 0, craft: 'wall' }, false);
    simulate(world, 2);
    return { screen: s.player.hp <= 0 ? SCREEN_OVER : SCREEN_PLAY, best: s.score, craftOpen: false };
  }
  if (name === 'title') {
    simulate(world, 8);
    return { screen: SCREEN_TITLE, best: 0, craftOpen: false };
  }
  // Default: the day scene — gather, then walk home so the campfire is in frame.
  simulate(world, DAY_SECONDS - 15);
  pilot.home = true;
  simulate(world, 15);
  pilot.home = false;
  return { screen: SCREEN_PLAY, best: s.score, craftOpen: false };
}
