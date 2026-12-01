// Every tuning number and colour for Ember Isle in one place. The world is a fixed
// 2560x1800 island; the renderer shows a 1280x720 window of it through a camera that
// follows the castaway, so no rule below depends on the screen size.
export const WORLD = { width: 2560, height: 1800, tile: 64 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** One full day (dawn, day, dusk, night) lasts this long in seconds. */
export const DAY_LENGTH = 150;

export const PLAYER = {
  radius: 18,
  speed: 215,
  maxHp: 100,
  maxHunger: 100,
  /** Hunger lost per second; a full belly lasts about four minutes. */
  hungerDrain: 0.42,
  /** Health lost per second while starving. */
  starveRate: 2,
  /** Health regained per second while fed and warming by a lit campfire. */
  firesideRegen: 2,
  /** Reach, in pixels, for gathering and for a tool swing. */
  reach: 150,
  swingTime: 0.28,
};

export const TREE = { count: 95, hits: 3, wood: 3, radius: 22, regrow: 60 };
export const ROCK = { count: 55, hits: 3, stone: 3, radius: 24, regrow: 75 };
export const BUSH = { count: 48, berries: 3, radius: 20, regrow: 45 };
/** The pond: an ellipse of open water in the island's north-east. */
export const POND = { x: 1980, y: 420, rx: 320, ry: 210 };

export const WOLF = {
  radius: 16,
  speed: 152,
  hp: 3,
  /** Damage of one bite. */
  bite: 12,
  biteCooldown: 1.2,
  /** Wolves keep this far from a lit campfire. */
  fireShy: 150,
  /** How many hunt at once: two, plus one per day survived, up to this cap. */
  maxPack: 5,
};

/** Axe hits for 1, a spear for 2; a wolf has 3 health. */
export const TOOL_DAMAGE = { axe: 1, spear: 2, torch: 0 };

/** What each recipe costs and what it makes. */
export const RECIPES = {
  fire: { wood: 5, stone: 3, label: 'Campfire', hint: 'light, warmth, cooks meat' },
  torch: { wood: 2, label: 'Torch', hint: 'carry light into the night' },
  spear: { wood: 3, stone: 2, label: 'Wooden spear', hint: 'twice the bite of the axe' },
  wall: { wood: 4, label: 'Palisade wall', hint: 'blocks wolves' },
  cook: { meat: 1, label: 'Cook meat', hint: 'cook at a lit campfire' },
};

export const FOOD = {
  berry: { hunger: 22, hp: 2 },
  meat: { hunger: 18, hp: -4 },
  cooked: { hunger: 35, hp: 6 },
};

/** A lit campfire burns this long before it needs another log. */
export const FIRE_FUEL = 90;
/** One log fed to a fire adds this many seconds of burn. */
export const FIRE_REFUEL = 25;

export const SCORE = { gather: 2, kill: 25, craft: 15, day: 150 };

export const PALETTE = {
  backdrop: '#0d1420',
  grassA: '#5d8a46',
  grassB: '#547e3f',
  grassC: '#67994e',
  dirt: '#8a6b46',
  sand: '#c9b078',
  water: '#3f7d9e',
  waterDeep: '#2f6484',
  treeTrunk: '#6b4a2b',
  treeLeaf: '#2f6b2f',
  treeLeafDark: '#255626',
  rock: '#8d8d94',
  rockDark: '#6f6f76',
  berryLeaf: '#3d7a35',
  berry: '#d43d4f',
  player: '#e8b34a',
  playerCloak: '#b8452e',
  wolf: '#4a4a55',
  wolfEye: '#ff5a3c',
  fireCore: '#ffd23e',
  fireMid: '#ff8c2e',
  fireEdge: '#e5482e',
  wall: '#7a5a34',
  wallDark: '#5d4326',
  hudBg: 'rgba(10, 16, 26, 0.72)',
  hudBorder: 'rgba(255, 255, 255, 0.18)',
  text: '#f2ede0',
  muted: '#b9b3a4',
  hp: '#e5484d',
  hunger: '#f2a33c',
  night: '#0a1226',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'ember-isle.best';
