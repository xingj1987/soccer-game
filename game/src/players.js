// Legs and lungs: how players move, sprint, tire, dribble and tackle.
// A tackle from the front wins the ball; a lunge from behind is a foul,
// and the referee (rules.js) hears about it through the events returned.

import { BALL_R, PITCH, PLAYER_R, TUNING } from './config.js';
import { clamp, dist, angleDiff } from './random.js';
import { playerById, pushEvent } from './state.js';

export function speedOf(player, isCarrier, cpuFactor = 1) {
  let s = TUNING.walkSpeed;
  if (player.stamina < TUNING.staminaTiredAt) s *= TUNING.tiredSpeedFactor;
  if (isCarrier) s *= TUNING.carrierSpeedFactor;
  return s * cpuFactor;
}

// Move one player toward a desired velocity. `want` is {x, y} in -1..1
// plus sprint; stamina is spent and regained here.
export function movePlayer(state, player, want, dt, cpuFactor = 1) {
  if (player.sentOff) return;
  player.tackleCd = Math.max(0, player.tackleCd - dt);
  player.dive = Math.max(0, player.dive - dt);
  player.celebrate = Math.max(0, player.celebrate - dt);
  if (player.fallen > 0) {
    player.fallen -= dt;
    player.vx *= 0.8;
    player.vy *= 0.8;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.stamina = clamp(player.stamina + TUNING.staminaRegen * dt, 0, 1);
    return;
  }
  const mag = Math.sqrt(want.x * want.x + want.y * want.y);
  const isCarrier = state.ball.owner === player.id;
  let top = speedOf(player, isCarrier, cpuFactor);
  if (want.sprint && mag > 0.1) {
    top = TUNING.sprintSpeed * (player.stamina < TUNING.staminaTiredAt ? TUNING.tiredSpeedFactor : 1) * (isCarrier ? TUNING.carrierSpeedFactor : 1) * cpuFactor;
    player.stamina = clamp(player.stamina - TUNING.staminaSprintDrain * dt, 0, 1);
  } else if (mag > 0.1) {
    player.stamina = clamp(player.stamina - TUNING.staminaMoveDrain * dt, 0, 1);
  } else {
    player.stamina = clamp(player.stamina + TUNING.staminaRegen * dt, 0, 1);
  }
  const tx = mag > 0.001 ? (want.x / Math.max(1, mag)) * top * Math.min(1, mag) : 0;
  const ty = mag > 0.001 ? (want.y / Math.max(1, mag)) * top * Math.min(1, mag) : 0;
  const ax = clamp(tx - player.vx, -TUNING.accel * dt, TUNING.accel * dt);
  const ay = clamp(ty - player.vy, -TUNING.accel * dt, TUNING.accel * dt);
  player.vx += ax;
  player.vy += ay;
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  const sp = Math.sqrt(player.vx * player.vx + player.vy * player.vy);
  if (sp > 12) {
    player.face = Math.atan2(player.vy, player.vx);
    player.runPhase += sp * dt * 0.055;
  }
  // Players stay on the ground of play, with a step of apron for restarts.
  player.x = clamp(player.x, PITCH.left - 26, PITCH.right + 26);
  player.y = clamp(player.y, PITCH.top - 22, PITCH.bottom + 22);
}

// The ball rides just ahead of its owner's boots.
export function attachBallToCarrier(state) {
  const b = state.ball;
  if (b.owner == null) return;
  const owner = playerById(state, b.owner);
  if (!owner) {
    b.owner = null;
    return;
  }
  b.x = owner.x + Math.cos(owner.face) * (PLAYER_R + BALL_R - 3);
  b.y = owner.y + Math.sin(owner.face) * (PLAYER_R + BALL_R - 3);
  b.z = 0;
  b.vx = owner.vx;
  b.vy = owner.vy;
  b.spin += Math.sqrt(owner.vx ** 2 + owner.vy ** 2) * 0.002;
}

// Bodies cannot share a spot: overlapping players ease apart.
export function separatePlayers(state) {
  const ps = state.players.filter((p) => !p.sentOff);
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i];
      const c = ps[j];
      const dx = c.x - a.x;
      const dy = c.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const min = PLAYER_R * 1.7;
      if (d > 0.01 && d < min) {
        const push = ((min - d) / d) * 0.5;
        a.x -= dx * push;
        a.y -= dy * push;
        c.x += dx * push;
        c.y += dy * push;
      }
    }
  }
}

// A standing tackle (slide=false) or a sliding lunge (slide=true).
// Returns 'won' | 'foul' | 'missed' | null when out of range.
export function attemptTackle(state, tackler, slide) {
  const b = state.ball;
  if (b.owner == null || tackler.tackleCd > 0 || tackler.fallen > 0) return null;
  const carrier = playerById(state, b.owner);
  if (!carrier || carrier.team === tackler.team) return null;
  const range = slide ? TUNING.slideRange : TUNING.tackleRange;
  const d = dist(tackler.x, tackler.y, carrier.x, carrier.y);
  if (d > range) return null;
  tackler.tackleCd = slide ? 1.1 : 0.55;
  const rng = state.rng;
  // Coming from behind the carrier's run is how fouls happen.
  const toTackler = Math.atan2(tackler.y - carrier.y, tackler.x - carrier.x);
  const behind = Math.abs(angleDiff(toTackler, carrier.face)) > 2.1;
  const carrierSpeed = Math.sqrt(carrier.vx ** 2 + carrier.vy ** 2);
  let winP = slide ? 0.62 : 0.58;
  if (behind) winP -= 0.3;
  if (carrierSpeed > 260) winP -= 0.1;
  if (tackler.stamina < TUNING.staminaTiredAt) winP -= 0.12;
  const roll = rng();
  if (roll < winP) {
    // Poke the ball loose, away from the carrier's feet.
    const poke = Math.atan2(b.y - carrier.y + rng.range(-14, 14), b.x - carrier.x + rng.range(-14, 14));
    b.owner = null;
    b.lastOwner = carrier.id;
    b.looseT = 0.35;
    b.vx = Math.cos(poke) * rng.range(150, 240);
    b.vy = Math.sin(poke) * rng.range(150, 240);
    state.lastTouchTeam = tackler.team;
    if (slide) tackler.fallen = Math.max(tackler.fallen, 0.5);
    pushEvent(state, 'tackle', { player: tackler.name, team: tackler.team });
    return 'won';
  }
  const foulP = slide ? (behind ? 0.62 : 0.3) : behind ? 0.4 : 0.12;
  if (rng.chance(foulP)) {
    carrier.fallen = Math.max(carrier.fallen, 0.9);
    if (slide) tackler.fallen = Math.max(tackler.fallen, 0.7);
    pushEvent(state, 'foul', { player: tackler.name, team: tackler.team, x: carrier.x, y: carrier.y, byId: tackler.id });
    return 'foul';
  }
  if (slide) tackler.fallen = Math.max(tackler.fallen, 0.8);
  return 'missed';
}
