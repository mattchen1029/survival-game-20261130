// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the island. ?shot=day|night|craft|dawn|title (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot. window.__game exposes the live state for play-testing.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_CRAFT, EVENT_DENIED, EVENT_DAWN, EVENT_EAT, EVENT_GATHER, EVENT_HURT, EVENT_OVER, EVENT_WOLF_DIE } from './world.js';
import { ACTION_BUILD_FIRE, ACTION_CONFIRM, ACTION_CRAFT, ACTION_GATHER, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
/** How long a toast stays on screen, in milliseconds. */
const TOAST_MS = 2600;
/** The crafting panel's rows, in the order the renderer draws them. */
const CRAFT_ROWS = ['fire', 'torch', 'spear', 'wall', 'cook'];

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

/** Convert canvas pixels to world coordinates through the camera. */
function toWorld(clientX, clientY) {
  const p = world.state.player;
  return renderer.toWorld(clientX, clientY, p.x, p.y);
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  const ui = { best: scene.best, craftOpen: scene.craftOpen, toast: null, toastUntil: 0, now: performance.now(), muted: false, announce: null };
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, ui);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let craftOpen = false;
  let toast = null;
  let toastUntil = 0;

  window.__game = { world, get screen() { return screen; }, get craftOpen() { return craftOpen; } };

  function showToast(message) {
    toast = message;
    toastUntil = performance.now() + TOAST_MS;
  }

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(nextScreen, state) {
    const label = nextScreen === SCREEN_TITLE ? 'Ember Isle. Press Enter or click to play.'
      : nextScreen === SCREEN_PLAY ? `Playing. Day ${state.time.day}. Health ${Math.ceil(state.player.hp)}, hunger ${Math.ceil(state.player.hunger)}.`
      : nextScreen === SCREEN_PAUSED ? 'Paused.'
      : `Game over. Score ${state.score}. Best ${best}.`;
    if (status.textContent !== label) status.textContent = label;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    craftOpen = false;
    screen = SCREEN_PLAY;
    showToast('Day 1 — gather wood and stone before dark');
  }

  function endGame() {
    screen = SCREEN_OVER;
    craftOpen = false;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
  }

  function handleEvents(events) {
    if (events & EVENT_GATHER) { audio.pickup(); }
    if (events & EVENT_CRAFT) { audio.craft(); showToast('Crafted!'); }
    if (events & EVENT_EAT) { audio.eat(); }
    if (events & EVENT_HURT) { audio.hurt(); showToast('A wolf bit you!'); }
    if (events & EVENT_WOLF_DIE) { audio.growl(); audio.wolfDie(); showToast('Wolf driven off — +1 meat'); }
    if (events & EVENT_DAWN) { audio.dawn(); showToast(`Day ${world.state.time.day} dawns — you survived the night`); }
    if (events & EVENT_DENIED) { audio.denied(); }
    if (events & EVENT_OVER) endGame();
  }

  /** Which crafting row, if any, a canvas click lands on. */
  function craftRowAt(clientX, clientY) {
    const v = renderer.toView(clientX, clientY);
    const x = v.x;
    const y = v.y;
    const w = 560;
    const h = 92 + CRAFT_ROWS.length * 56;
    const px = (1280 - w) / 2;
    const py = (720 - h) / 2;
    if (x < px || x > px + w || y < py || y > py + h) return -1;
    const row = Math.floor((y - (py + 84)) / 56);
    return row >= 0 && row < CRAFT_ROWS.length ? row : -1;
  }

  function handleActions() {
    const actions = input.takeActions();
    const slot = input.takeSlot();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      showToast(muted ? 'Sound off' : 'Sound on');
    }
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; craftOpen = false; }
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    }
    if (screen !== SCREEN_PLAY) return;
    if (actions & ACTION_CRAFT) {
      craftOpen = !craftOpen;
      audio.click();
    }
    if (actions & ACTION_BUILD_FIRE) {
      const events = world.step(STEP, { mx: 0, my: 0, build: 'fire' }, false);
      handleEvents(events);
    }
    if (slot === 0) world.state.player.tool = 'axe';
    else if (slot === 1 && world.state.player.spear) world.state.player.tool = 'spear';
    else if (slot === 2 && world.state.player.torch) { world.state.player.tool = 'torch'; world.state.player.torchOn = true; }
    else if (slot === 3) handleEvents(world.step(STEP, { mx: 0, my: 0, eat: 'berry' }, false));
    else if (slot === 4) handleEvents(world.step(STEP, { mx: 0, my: 0, eat: 'meat' }, false));
    for (const click of input.takeClicks()) {
      audio.unlock();
      if (craftOpen) {
        const row = craftRowAt(click.x, click.y);
        if (row >= 0) {
          handleEvents(world.step(STEP, { mx: 0, my: 0, craft: CRAFT_ROWS[row] }, false));
          continue;
        }
        craftOpen = false;
        continue;
      }
      const w = toWorld(click.x, click.y);
      handleEvents(world.step(STEP, { mx: 0, my: 0, use: true, useX: w.x, useY: w.y }, false));
    }
  }

  function step() {
    const move = input.move();
    const mouse = input.mouse;
    const events = world.step(STEP, { mx: move.x, my: move.y }, false);
    handleEvents(events);
    void mouse;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE) {
      // The island idles behind the title: the clock runs, nothing hungers or hunts.
      while (accumulator >= STEP) {
        world.step(STEP, { mx: 0, my: 0 }, true);
        accumulator -= STEP;
      }
    } else if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, {
      best, craftOpen, toast, toastUntil, now, muted: audio.muted, announce,
    });
  }

  // Leaving the tab pauses a running game rather than letting wolves hunt unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      craftOpen = false;
    }
  });

  announce(SCREEN_TITLE, world.state);
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
