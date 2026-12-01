// The game's rules and state, with no drawing and no browser in it: the castaway, the
// island's trees, rocks and berry bushes, campfires and palisades, the wolves that hunt
// at night, the day/night clock, hunger and health, gathering, crafting and eating.
// step() advances one fixed step and returns what happened as bit flags, so the caller
// can react (sounds, toasts) without the world knowing about screens or sound.
import {
  BUSH, DAY_LENGTH, FIRE_FUEL, FIRE_REFUEL, FOOD, POND, PLAYER, RECIPES,
  ROCK, SCORE, TOOL_DAMAGE, TREE, WOLF, WORLD,
} from './config.js';
import { int } from './random.js';

export const KIND_TREE = 0;
export const KIND_ROCK = 1;
export const KIND_BUSH = 2;

export const EVENT_GATHER = 1;
export const EVENT_CRAFT = 2;
export const EVENT_EAT = 4;
export const EVENT_HURT = 8;
export const EVENT_WOLF_DIE = 16;
export const EVENT_OVER = 32;
export const EVENT_DAWN = 64;
export const EVENT_DENIED = 128;

/** 0..1 daylight for a time-of-day t (0 = dawn, 0.45 = dusk starts, 0.6..0.95 = night). */
export function daylight(t) {
  if (t < 0.45) return 1;
  if (t < 0.6) return 1 - ((t - 0.45) / 0.15) * 0.85;
  if (t < 0.95) return 0.15;
  return 0.15 + ((t - 0.95) / 0.05) * 0.85;
}

export function isNight(t) {
  return t >= 0.6 && t < 0.95;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function inPond(x, y, margin) {
  const nx = (x - POND.x) / (POND.rx + margin);
  const ny = (y - POND.y) / (POND.ry + margin);
  return nx * nx + ny * ny < 1;
}

export function createWorld(random) {
  const player = {
    x: 0, y: 0, dirX: 0, dirY: 1, hp: PLAYER.maxHp, hunger: PLAYER.maxHunger,
    tool: 'axe', torch: false, torchOn: false, spear: false,
    swing: 0, swingX: 0, swingY: 0, hurtFlash: 0,
  };
  const inv = { wood: 0, stone: 0, berry: 0, meat: 0, cooked: 0 };
  const resources = [];
  const structures = [];
  const wolves = [];
  const particles = [];
  const time = { day: 1, t: 0.08 };
  const state = {
    player, inv, resources, structures, wolves, particles, time,
    score: 0, kills: 0, gathered: 0, crafted: 0, elapsed: 0, spawnTimer: 0,
  };

  function scatter(kind, count, radius) {
    for (let i = 0; i < count; i += 1) {
      let x = 0;
      let y = 0;
      for (let tries = 0; tries < 24; tries += 1) {
        x = 80 + random() * (WORLD.width - 160);
        y = 80 + random() * (WORLD.height - 160);
        if (inPond(x, y, 60)) continue;
        if (dist(x, y, WORLD.width / 2, 1050) < 120) continue;
        break;
      }
      const base = { kind, x, y, active: true, regrow: 0, phase: random() * Math.PI * 2 };
      if (kind === KIND_TREE) resources.push({ ...base, hp: TREE.hits, radius: TREE.radius });
      else if (kind === KIND_ROCK) resources.push({ ...base, hp: ROCK.hits, radius: ROCK.radius });
      else resources.push({ ...base, berries: BUSH.berries, radius: BUSH.radius });
    }
  }

  function reset() {
    player.x = WORLD.width / 2;
    player.y = 1050;
    player.dirX = 0; player.dirY = 1;
    player.hp = PLAYER.maxHp; player.hunger = PLAYER.maxHunger;
    player.tool = 'axe'; player.torch = false; player.torchOn = false; player.spear = false;
    player.swing = 0; player.hurtFlash = 0;
    inv.wood = 0; inv.stone = 0; inv.berry = 0; inv.meat = 0; inv.cooked = 0;
    resources.length = 0;
    structures.length = 0;
    wolves.length = 0;
    particles.length = 0;
    time.day = 1; time.t = 0.08;
    state.score = 0; state.kills = 0; state.gathered = 0; state.crafted = 0;
    state.elapsed = 0; state.spawnTimer = 6;
    scatter(KIND_TREE, TREE.count);
    scatter(KIND_ROCK, ROCK.count);
    scatter(KIND_BUSH, BUSH.count);
  }

  function addParticles(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      if (particles.length >= 220) return;
      const angle = random() * Math.PI * 2;
      const v = speed * (0.4 + random() * 0.8);
      particles.push({
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 30,
        life: 0.5 + random() * 0.4, age: 0, color, size: 2 + random() * 3,
      });
    }
  }

  function litFireNear(x, y, maxDist) {
    for (const s of structures) {
      if (s.kind === 'fire' && s.fuel > 0 && dist(x, y, s.x, s.y) <= maxDist) return s;
    }
    return null;
  }

  function hitResource(res, tool) {
    player.swing = PLAYER.swingTime;
    player.swingX = res.x - player.x;
    player.swingY = res.y - player.y;
    if (res.kind === KIND_TREE) {
      res.hp -= 1;
      addParticles(res.x, res.y - 10, '#8a6b46', 6, 120);
      if (res.hp <= 0) {
        res.active = false;
        res.regrow = TREE.regrow;
        inv.wood += TREE.wood;
        state.gathered += 1;
        addParticles(res.x, res.y, '#6b4a2b', 12, 160);
        return EVENT_GATHER;
      }
      return 0;
    }
    if (res.kind === KIND_ROCK) {
      res.hp -= 1;
      addParticles(res.x, res.y, '#b9b9c0', 6, 120);
      if (res.hp <= 0) {
        res.active = false;
        res.regrow = ROCK.regrow;
        inv.stone += ROCK.stone;
        state.gathered += 1;
        addParticles(res.x, res.y, '#8d8d94', 12, 160);
        return EVENT_GATHER;
      }
      return 0;
    }
    if (res.berries > 0) {
      const take = Math.min(2, res.berries);
      res.berries -= take;
      inv.berry += take;
      state.gathered += 1;
      addParticles(res.x, res.y, '#d43d4f', 6, 100);
      if (res.berries === 0) res.regrow = BUSH.regrow;
      return EVENT_GATHER;
    }
    return EVENT_DENIED;
  }

  function hitWolf(wolf, tool) {
    player.swing = PLAYER.swingTime;
    player.swingX = wolf.x - player.x;
    player.swingY = wolf.y - player.y;
    wolf.hp -= TOOL_DAMAGE[tool] ?? 1;
    wolf.x += (wolf.x - player.x) * 0.12;
    wolf.y += (wolf.y - player.y) * 0.12;
    addParticles(wolf.x, wolf.y, '#ff5a3c', 8, 140);
    if (wolf.hp <= 0) {
      wolf.dead = true;
      inv.meat += 1;
      state.kills += 1;
      addParticles(wolf.x, wolf.y, '#4a4a55', 14, 180);
      return EVENT_WOLF_DIE;
    }
    return 0;
  }

  /**
   * The nearest gatherable thing within the player's reach. A tree, rock or berry
   * bush always wins over a campfire: pressing E beside your fire should chop the
   * tree next to it, not feed the fire. The fire is the fallback, for feeding it a
   * log when nothing else is in reach.
   */
  function nearestGatherable() {
    let best = null;
    let bestD = PLAYER.reach;
    for (const res of resources) {
      if (!res.active) continue;
      if (res.kind === KIND_BUSH && res.berries === 0) continue;
      const d = dist(player.x, player.y, res.x, res.y) - res.radius;
      if (d < bestD) { bestD = d; best = res; }
    }
    if (best) return best;
    for (const s of structures) {
      if (s.kind !== 'fire') continue;
      const d = dist(player.x, player.y, s.x, s.y) - 30;
      if (d < bestD) { bestD = d; best = s; }
    }
    return best;
  }

  /** Feed one log to the nearest campfire in reach, relighting it if it went out. */
  function tryFeed() {
    let best = null;
    let bestD = PLAYER.reach;
    for (const s of structures) {
      if (s.kind !== 'fire') continue;
      const d = dist(player.x, player.y, s.x, s.y) - 30;
      if (d < bestD) { bestD = d; best = s; }
    }
    if (!best || inv.wood <= 0) return EVENT_DENIED;
    inv.wood -= 1;
    best.fuel += FIRE_REFUEL;
    addParticles(best.x, best.y - 14, '#ffd23e', 8, 90);
    return EVENT_GATHER;
  }

  function tryGather() {
    const target = nearestGatherable();
    if (!target) return EVENT_DENIED;
    if (target.kind === 'fire') {
      if (inv.wood <= 0) return EVENT_DENIED;
      inv.wood -= 1;
      target.fuel += FIRE_REFUEL;
      addParticles(target.x, target.y - 14, '#ffd23e', 8, 90);
      return EVENT_GATHER;
    }
    return hitResource(target, player.tool);
  }

  /** Use the selected tool at a world point (a mouse click). */
  function tryUse(wx, wy) {
    const dClick = dist(player.x, player.y, wx, wy);
    if (dClick > PLAYER.reach + 60) return EVENT_DENIED;
    let best = null;
    let bestD = 80;
    for (const wolf of wolves) {
      const d = dist(wx, wy, wolf.x, wolf.y);
      if (d < bestD) { bestD = d; best = wolf; }
    }
    if (best) return hitWolf(best, player.tool);
    for (const res of resources) {
      if (!res.active) continue;
      if (res.kind === KIND_BUSH && res.berries === 0) continue;
      const d = dist(wx, wy, res.x, res.y);
      if (d < bestD + res.radius * 0.5) { bestD = d; best = res; }
    }
    if (best) {
      if (player.tool === 'torch') return EVENT_DENIED;
      return hitResource(best, player.tool);
    }
    return EVENT_DENIED;
  }

  function canAfford(cost) {
    return Object.entries(cost).every(([item, n]) => (inv[item] ?? 0) >= n);
  }

  function pay(cost) {
    for (const [item, n] of Object.entries(cost)) inv[item] -= n;
  }

  function tryCraft(kind) {
    const recipe = RECIPES[kind];
    if (!recipe) return EVENT_DENIED;
    const cost = {};
    for (const [item, n] of Object.entries(recipe)) {
      if (item === 'label' || item === 'hint') continue;
      cost[item] = n;
    }
    if (kind === 'cook' && !litFireNear(player.x, player.y, 220)) return EVENT_DENIED;
    const px = player.x + player.dirX * 70;
    const py = player.y + player.dirY * 70;
    if (kind === 'fire' && inPond(px, py, 20)) return EVENT_DENIED;
    if (!canAfford(cost)) return EVENT_DENIED;
    pay(cost);
    if (kind === 'fire') {
      structures.push({ kind: 'fire', x: px, y: py, fuel: FIRE_FUEL, phase: random() * 6 });
    } else if (kind === 'wall') {
      structures.push({ kind: 'wall', x: px, y: py, hp: 3, phase: random() * 6 });
    } else if (kind === 'torch') {
      player.torch = true;
      player.torchOn = true;
      player.tool = 'torch';
    } else if (kind === 'spear') {
      player.spear = true;
      player.tool = 'spear';
    } else if (kind === 'cook') {
      inv.cooked += 1;
    }
    state.crafted += 1;
    addParticles(player.x, player.y - 10, '#ffd23e', 10, 110);
    return EVENT_CRAFT;
  }

  function tryEat(kind) {
    if (kind === 'meat') {
      if (inv.cooked > 0) {
        inv.cooked -= 1;
        player.hunger = Math.min(PLAYER.maxHunger, player.hunger + FOOD.cooked.hunger);
        player.hp = Math.min(PLAYER.maxHp, player.hp + FOOD.cooked.hp);
        return EVENT_EAT;
      }
      if (inv.meat > 0) {
        inv.meat -= 1;
        player.hunger = Math.min(PLAYER.maxHunger, player.hunger + FOOD.meat.hunger);
        player.hp = Math.max(0, player.hp + FOOD.meat.hp);
        return EVENT_EAT;
      }
      return EVENT_DENIED;
    }
    if (inv.berry <= 0) return EVENT_DENIED;
    inv.berry -= 1;
    player.hunger = Math.min(PLAYER.maxHunger, player.hunger + FOOD.berry.hunger);
    player.hp = Math.min(PLAYER.maxHp, player.hp + FOOD.berry.hp);
    return EVENT_EAT;
  }

  function spawnWolf() {
    const angle = random() * Math.PI * 2;
    const d = 620 + random() * 120;
    let x = player.x + Math.cos(angle) * d;
    let y = player.y + Math.sin(angle) * d;
    x = Math.max(40, Math.min(WORLD.width - 40, x));
    y = Math.max(40, Math.min(WORLD.height - 40, y));
    wolves.push({ x, y, hp: WOLF.hp, attackCd: 0, strafe: random() < 0.5 ? 1 : -1, dead: false });
  }

  function collideWorld() {
    player.x = Math.max(PLAYER.radius, Math.min(WORLD.width - PLAYER.radius, player.x));
    player.y = Math.max(PLAYER.radius, Math.min(WORLD.height - PLAYER.radius, player.y));
    if (inPond(player.x, player.y, PLAYER.radius)) {
      const nx = (player.x - POND.x) / (POND.rx + PLAYER.radius);
      const ny = (player.y - POND.y) / (POND.ry + PLAYER.radius);
      const len = Math.hypot(nx, ny) || 1;
      player.x = POND.x + (nx / len) * (POND.rx + PLAYER.radius);
      player.y = POND.y + (ny / len) * (POND.ry + PLAYER.radius);
    }
    for (const res of resources) {
      if (!res.active || res.kind === KIND_BUSH) continue;
      const d = dist(player.x, player.y, res.x, res.y);
      const min = res.radius * 0.7 + PLAYER.radius;
      if (d < min && d > 0.01) {
        player.x += ((player.x - res.x) / d) * (min - d);
        player.y += ((player.y - res.y) / d) * (min - d);
      }
    }
    for (const s of structures) {
      const r = s.kind === 'fire' ? 26 : 30;
      const d = dist(player.x, player.y, s.x, s.y);
      if (d < r + PLAYER.radius && d > 0.01) {
        player.x += ((player.x - s.x) / d) * (r + PLAYER.radius - d);
        player.y += ((player.y - s.y) / d) * (r + PLAYER.radius - d);
      }
    }
  }

  /**
   * One fixed step. `input` carries the move direction, a tool use (with a world point),
   * a gather press, a feed-a-log request, a craft or build request, an eat request and
   * a tool selection.
   * With `harmless` set (the title screen's backdrop) the clock still runs but nothing
   * hungers, hurts or hunts.
   */
  function step(dt, input, harmless) {
    let events = 0;
    state.elapsed += dt;
    if (player.swing > 0) player.swing = Math.max(0, player.swing - dt);
    if (player.hurtFlash > 0) player.hurtFlash = Math.max(0, player.hurtFlash - dt);

    const prevT = time.t;
    time.t += dt / DAY_LENGTH;
    if (time.t >= 1) {
      time.t -= 1;
      time.day += 1;
      if (!harmless) events |= EVENT_DAWN;
    }

    if (input.select) {
      if (input.select === 'spear' && player.spear) player.tool = 'spear';
      else if (input.select === 'torch' && player.torch) { player.tool = 'torch'; player.torchOn = true; }
      else if (input.select === 'axe') { player.tool = 'axe'; player.torchOn = false; }
    }
    if (input.toggleTorch && player.torch) {
      player.torchOn = !player.torchOn;
      player.tool = player.torchOn ? 'torch' : 'axe';
    }

    // Movement, with a normalised diagonal.
    const mx = input.mx || 0;
    const my = input.my || 0;
    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      player.x += (mx / len) * PLAYER.speed * dt;
      player.y += (my / len) * PLAYER.speed * dt;
      player.dirX = mx / len;
      player.dirY = my / len;
      collideWorld();
    }

    if (!harmless) {
      if (input.use) events |= tryUse(input.useX, input.useY);
      if (input.gather) events |= tryGather();
      if (input.feed) events |= tryFeed();
      if (input.build) events |= tryCraft(input.build);
      if (input.craft) events |= tryCraft(input.craft);
      if (input.eat) events |= tryEat(input.eat);

      // Hunger, starvation and fireside recovery.
      player.hunger = Math.max(0, player.hunger - PLAYER.hungerDrain * dt);
      if (player.hunger <= 0) {
        player.hp -= PLAYER.starveRate * dt;
      } else if (player.hunger > 60 && litFireNear(player.x, player.y, 220)) {
        player.hp = Math.min(PLAYER.maxHp, player.hp + PLAYER.firesideRegen * dt);
      }
      if (player.hp <= 0) {
        player.hp = 0;
        events |= EVENT_OVER;
      }

      // Campfires burn down; an unlit one can be fed a log with E.
      for (const s of structures) {
        if (s.kind === 'fire' && s.fuel > 0) {
          s.fuel -= dt;
          if (random() < dt * 6) {
            particles.push({
              x: s.x + (random() - 0.5) * 14, y: s.y - 8,
              vx: (random() - 0.5) * 12, vy: -40 - random() * 30,
              life: 0.7, age: 0, color: Math.random() < 0.5 ? '#ffd23e' : '#ff8c2e', size: 2,
            });
          }
        }
      }

      // Wolves hunt only at night; at dawn they flee and melt away.
      if (isNight(time.t)) {
        const target = Math.min(2 + (time.day - 1), WOLF.maxPack);
        state.spawnTimer -= dt;
        if (state.spawnTimer <= 0 && wolves.length < target) {
          spawnWolf();
          state.spawnTimer = 4 + random() * 3;
          events |= 0;
        }
      } else if (prevT >= 0.6 && time.t < 0.6) {
        // Dawn broke mid-step: the pack runs off.
        for (const w of wolves) w.fleeing = true;
      }
      for (const wolf of wolves) {
        if (wolf.dead) continue;
        if (wolf.attackCd > 0) wolf.attackCd -= dt;
        const d = dist(wolf.x, wolf.y, player.x, player.y);
        const fire = litFireNear(wolf.x, wolf.y, WOLF.fireShy);
        let vx = 0;
        let vy = 0;
        if (wolf.fleeing) {
          vx = (wolf.x - player.x) / (d || 1);
          vy = (wolf.y - player.y) / (d || 1);
          wolf.x += vx * WOLF.speed * 1.4 * dt;
          wolf.y += vy * WOLF.speed * 1.4 * dt;
          if (d > 850) wolf.dead = true;
          continue;
        }
        if (fire && d > WOLF.fireShy * 0.6) {
          // Circle the firelight, wary, instead of charging through it.
          const tx = fire.x + wolf.strafe * (player.y - fire.y) * 0.4;
          const ty = fire.y - wolf.strafe * (player.x - fire.x) * 0.4;
          const td = dist(wolf.x, wolf.y, tx, ty) || 1;
          vx = (tx - wolf.x) / td;
          vy = (ty - wolf.y) / td;
        } else {
          vx = (player.x - wolf.x) / (d || 1);
          vy = (player.y - wolf.y) / (d || 1);
        }
        wolf.x += vx * WOLF.speed * dt;
        wolf.y += vy * WOLF.speed * dt;
        if (d < 34 && wolf.attackCd <= 0 && !fire) {
          wolf.attackCd = WOLF.biteCooldown;
          player.hp = Math.max(0, player.hp - WOLF.bite);
          player.hurtFlash = 0.5;
          player.x += ((player.x - wolf.x) / (d || 1)) * 26;
          player.y += ((player.y - wolf.y) / (d || 1)) * 26;
          collideWorld();
          addParticles(player.x, player.y, '#e5484d', 8, 130);
          events |= EVENT_HURT;
          if (player.hp <= 0) events |= EVENT_OVER;
        }
      }
      // Wolves keep their distance from each other.
      for (let i = 0; i < wolves.length; i += 1) {
        for (let j = i + 1; j < wolves.length; j += 1) {
          const a = wolves[i];
          const b = wolves[j];
          if (a.dead || b.dead) continue;
          const d = dist(a.x, a.y, b.x, b.y);
          if (d < 40 && d > 0.01) {
            const push = (40 - d) / 2;
            const nx = (a.x - b.x) / d;
            const ny = (a.y - b.y) / d;
            a.x += nx * push; a.y += ny * push;
            b.x -= nx * push; b.y -= ny * push;
          }
        }
      }
      for (let i = wolves.length - 1; i >= 0; i -= 1) {
        if (wolves[i].dead) wolves.splice(i, 1);
      }

      // Fallen trees and picked bushes grow back.
      for (const res of resources) {
        if (!res.active && res.regrow > 0) {
          res.regrow -= dt;
          if (res.regrow <= 0) {
            res.active = true;
            if (res.kind === KIND_TREE) res.hp = TREE.hits;
            else if (res.kind === KIND_ROCK) res.hp = ROCK.hits;
            else res.berries = BUSH.berries;
          }
        }
      }
    }

    // Particles drift and fade, whatever the screen.
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.age >= p.life) particles.splice(i, 1);
    }

    state.score = state.gathered * SCORE.gather + state.kills * SCORE.kill
      + state.crafted * SCORE.craft + (time.day - 1) * SCORE.day;
    return events;
  }

  reset();
  return { state, reset, step, litFireNear };
}
