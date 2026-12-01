// Keyboard and pointer input. Held keys give a movement direction; one-shot presses
// (start, pause, gather, craft, eat) are queued as bit flags and taken once by the loop,
// so a press between two frames is never lost and never counted twice. Mouse clicks are
// queued with their canvas position for tool swings and crafting buttons.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_GATHER = 4;
export const ACTION_CRAFT = 8;
export const ACTION_BUILD_FIRE = 16;
export const ACTION_MUTE = 32;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const GATHER = new Set(['KeyE']);
const CRAFT = new Set(['KeyC']);
const BUILD_FIRE = new Set(['KeyB']);
const MUTE = new Set(['KeyM']);
const SLOTS = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4 };

export function createInput(canvas) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let actions = 0;
  let slot = -1;
  const clicks = [];
  const mouse = { x: 0, y: 0, inside: false };

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (CONFIRM.has(event.code)) { if (!event.repeat) actions |= ACTION_CONFIRM; }
    else if (PAUSE.has(event.code)) { if (!event.repeat) actions |= ACTION_PAUSE; }
    else if (GATHER.has(event.code)) { if (!event.repeat) actions |= ACTION_GATHER; }
    else if (CRAFT.has(event.code)) { if (!event.repeat) actions |= ACTION_CRAFT; }
    else if (BUILD_FIRE.has(event.code)) { if (!event.repeat) actions |= ACTION_BUILD_FIRE; }
    else if (MUTE.has(event.code)) { if (!event.repeat) actions |= ACTION_MUTE; }
    else if (event.code in SLOTS) { slot = SLOTS[event.code]; }
    else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    up = false; down = false; left = false; right = false;
  });
  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    mouse.inside = true;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    clicks.push({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  });

  return {
    mouse,
    /** Movement direction, each axis -1, 0 or 1. */
    move() {
      return { x: (right ? 1 : 0) - (left ? 1 : 0), y: (down ? 1 : 0) - (up ? 1 : 0) };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The hotbar slot key pressed since the last call, or -1. */
    takeSlot() {
      const taken = slot;
      slot = -1;
      return taken;
    },
    /** The mouse clicks since the last call, in canvas pixels. */
    takeClicks() {
      return clicks.splice(0, clicks.length);
    },
  };
}
