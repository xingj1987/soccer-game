// The brains on the pitch. CPU carriers weigh a shot against a pass against
// a dribble; the nearest defender presses while the second contains; team-
// mates shift as a unit, offer angles and run channels; keepers guard the
// arc and dive. Everything here returns intentions — match.js executes them.

import { DIFFICULTIES, GOAL_MOUTH, PITCH } from './config.js';
import { clamp, dist } from './random.js';
import { goalXFor, keeperOf, ownGoalX, playerById, teamPlayers } from './state.js';
import { predictCrossing } from './physics.js';

function wantToward(player, tx, ty, sprintDist = 150) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 6) return { x: 0, y: 0, sprint: false };
  const scale = Math.min(1, d / 40);
  return { x: (dx / d) * scale, y: (dy / d) * scale, sprint: d > sprintDist };
}

function nearestOpponent(state, player) {
  let best = null;
  let bestD = Infinity;
  for (const p of teamPlayers(state, 1 - player.team)) {
    const d = dist(player.x, player.y, p.x, p.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return { player: best, d: bestD };
}

function formationTarget(state, player) {
  const b = state.ball;
  const dir = state.attackDir[player.team];
  const hasBall = b.owner != null && playerById(state, b.owner)?.team === player.team;
  const ballShiftX = (b.x - PITCH.cx) * (hasBall ? 0.3 : 0.2);
  let tx = player.homeX + ballShiftX;
  let ty = player.homeY + (b.y - PITCH.cy) * 0.18;
  if (hasBall) {
    if (player.role === 'FWD') {
      tx += dir * 155;
      ty += (player.y < PITCH.cy ? -26 : 26);
    } else if (player.role === 'MID') {
      tx += dir * 82;
    } else if (player.role === 'DEF') {
      tx += dir * 42;
    }
  } else if (b.owner != null) {
    // Goal-side when defending: drop toward our own goal.
    tx -= dir * (player.role === 'DEF' ? 26 : 12);
  }
  return { x: clamp(tx, PITCH.left + 14, PITCH.right - 14), y: clamp(ty, PITCH.top + 14, PITCH.bottom - 14) };
}

export function keeperTarget(state, team) {
  const gk = keeperOf(state, team);
  const gx = ownGoalX(state, team);
  const dir = state.attackDir[team];
  const b = state.ball;
  const lineX = gx + dir * 22;
  // A shot in flight: read the crossing point and go there, fast.
  if (b.owner == null && Math.abs(b.vx) > 240) {
    const c = predictCrossing(b, gx);
    if (c && Math.abs(c.y - PITCH.cy) < GOAL_MOUTH / 2 + 60) {
      return { x: lineX, y: clamp(c.y, PITCH.cy - GOAL_MOUTH / 2 - 10, PITCH.cy + GOAL_MOUTH / 2 + 10), dive: true };
    }
  }
  // A loose ball rolling into the box is the keeper's to claim.
  const ballDist = dist(gk.x, gk.y, b.x, b.y);
  if (b.owner == null && ballDist < 150 && Math.abs(b.x - gx) < 190) {
    return { x: b.x, y: b.y, dive: false };
  }
  const depth = clamp(46 - Math.abs(b.x - gx) * 0.03, 18, 46);
  return {
    x: gx + dir * depth,
    y: clamp(PITCH.cy + (b.y - PITCH.cy) * 0.52, PITCH.cy - GOAL_MOUTH / 2, PITCH.cy + GOAL_MOUTH / 2),
    dive: false,
  };
}

// Movement intentions for every non-controlled player of a team.
export function aiMoves(state, team, controlledId) {
  const moves = new Map();
  const b = state.ball;
  const diff = DIFFICULTIES[state.difficulty];
  const owner = b.owner != null ? playerById(state, b.owner) : null;
  const mates = teamPlayers(state, team);
  const sortedByBall = [...mates].sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y));
  const presser = sortedByBall.find((p) => p.role !== 'GK');
  const container = sortedByBall.find((p) => p.role !== 'GK' && p.id !== presser?.id);

  for (const p of mates) {
    if (p.id === controlledId) continue;
    if (p.role === 'GK') {
      const t = keeperTarget(state, team);
      const w = wantToward(p, t.x, t.y, 30);
      w.sprint = t.dive || w.sprint;
      if (t.dive && dist(p.x, p.y, t.x, t.y) > 18 && p.dive <= 0) {
        p.dive = 0.45;
        p.diveDir = Math.sign(t.y - p.y) || 1;
      }
      moves.set(p.id, w);
      continue;
    }
    if (owner && owner.id === p.id) continue; // carrier decided elsewhere
    // The named receiver runs to meet the pass.
    if (state.passInfo && state.passInfo.to === p.id && b.owner == null) {
      const t = Math.min(0.5, dist(p.x, p.y, b.x, b.y) / 500);
      moves.set(p.id, wantToward(p, b.x + b.vx * t, b.y + b.vy * t, 60));
      continue;
    }
    if (!owner) {
      // Loose ball: the closest outfielder chases the intercept point —
      // never the player who just struck it.
      if (presser && p.id === presser.id && state.passInfo?.from !== p.id) {
        const t = clamp(dist(p.x, p.y, b.x, b.y) / 520, 0, 0.6);
        moves.set(p.id, wantToward(p, b.x + b.vx * t, b.y + b.vy * t, 70));
        continue;
      }
    } else if (owner.team !== team) {
      if (presser && p.id === presser.id) {
        // Press: close the carrier down, arriving under control.
        const px = owner.x + owner.vx * 0.22;
        const py = owner.y + owner.vy * 0.22;
        const w = wantToward(p, px, py, 90);
        w.sprint = dist(p.x, p.y, owner.x, owner.y) > 70 && diff.press > 0.6;
        moves.set(p.id, w);
        continue;
      }
      if (container && p.id === container.id) {
        // Contain: stand between the carrier and our goal.
        const gx = ownGoalX(state, team);
        const tx = owner.x + (gx - owner.x) * 0.24;
        const ty = owner.y + (PITCH.cy - owner.y) * 0.24;
        moves.set(p.id, wantToward(p, tx, ty, 120));
        continue;
      }
    } else {
      // We have it: the nearest midfielder offers a short angle.
      if (p.role === 'MID' && container && p.id === container.id) {
        const dir = state.attackDir[team];
        moves.set(p.id, wantToward(p, owner.x - dir * 40, owner.y + (p.y < owner.y ? -70 : 70), 130));
        continue;
      }
    }
    const t = formationTarget(state, p);
    moves.set(p.id, wantToward(p, t.x, t.y, 170));
  }
  return moves;
}

function passScore(state, carrier, mate) {
  const dir = state.attackDir[carrier.team];
  const openness = Math.min(nearestOpponent(state, mate).d, 160) / 160;
  const progress = clamp(((mate.x - carrier.x) * dir) / 320, -1, 1);
  const d = dist(carrier.x, carrier.y, mate.x, mate.y);
  const distanceFit = d < 60 ? 0.2 : d > 420 ? 0.35 : 1;
  let score = openness * 1.1 + progress * 0.9 + distanceFit * 0.5;
  if (mate.role === 'GK') score -= 1.4;
  if (mate.role === 'FWD') score += 0.25;
  return score;
}

export function bestPassTarget(state, carrier) {
  let best = null;
  let bestScore = -Infinity;
  for (const mate of teamPlayers(state, carrier.team)) {
    if (mate.id === carrier.id) continue;
    const s = passScore(state, carrier, mate);
    if (s > bestScore) {
      bestScore = s;
      best = mate;
    }
  }
  return { mate: best, score: bestScore };
}

// What a CPU (or unattended) carrier does next: dribble, pass, through-ball
// or shoot. Returns a movement want plus an optional action for match.js.
export function carrierDecision(state, carrier) {
  const diff = DIFFICULTIES[state.difficulty];
  const dir = state.attackDir[carrier.team];
  const gx = goalXFor(state, carrier.team);
  const goalDist = dist(carrier.x, carrier.y, gx, PITCH.cy);
  const near = nearestOpponent(state, carrier);
  carrier.decideT = (carrier.decideT ?? 0) - 1 / 60;

  const inRange = goalDist < 385 && Math.abs(carrier.y - PITCH.cy) < 260;
  // Close to goal, strikers act on instinct between decision beats.
  if (goalDist < 290 && Math.abs(carrier.y - PITCH.cy) < 230 && state.rng.chance(0.022)) {
    const corner = state.rng.chance(0.5) ? -1 : 1;
    const aimY = PITCH.cy + corner * (GOAL_MOUTH / 2 - 16) + state.rng.range(-1, 1) * diff.cpuShotError * 90;
    return { want: wantToward(carrier, gx, PITCH.cy), action: { kind: 'shoot', aimX: gx, aimY, power: clamp(0.35 + goalDist / 520, 0.3, 0.95) } };
  }
  if (inRange && carrier.decideT <= 0) {
    carrier.decideT = diff.cpuThink;
    const shootP = goalDist < 220 ? 0.88 : goalDist < 310 ? 0.66 : 0.42;
    if (state.rng.chance(shootP)) {
      const corner = state.rng.chance(0.5) ? -1 : 1;
      const aimY = PITCH.cy + corner * (GOAL_MOUTH / 2 - 16) + state.rng.range(-1, 1) * diff.cpuShotError * 90;
      const power = clamp(0.35 + goalDist / 520, 0.3, 0.95);
      return { want: wantToward(carrier, gx, PITCH.cy), action: { kind: 'shoot', aimX: gx, aimY, power } };
    }
  }

  const pressured = near.d < 58;
  if ((pressured || carrier.decideT <= 0) && carrier.role !== 'GK') {
    carrier.decideT = diff.cpuThink * state.rng.range(0.8, 1.6);
    const { mate, score } = bestPassTarget(state, carrier);
    // In the final third, a carrier backs himself unless the pass is golden.
    const passBar = goalDist < 430 ? 1.5 : 1.2;
    if (mate && (pressured || score > passBar)) {
      const spaceAhead = nearestOpponent(state, mate).d;
      const through = mate.role !== 'DEF' && spaceAhead > 95 && state.rng.chance(0.4);
      return {
        want: wantToward(carrier, gx, carrier.y),
        action: { kind: through ? 'through' : 'pass', toId: mate.id },
      };
    }
  }

  // Dribble: head for goal, veer off the nearest defender, sprint into space.
  let tx = gx;
  let ty = PITCH.cy + (carrier.y - PITCH.cy) * 0.35;
  if (near.player && near.d < 120) {
    const away = Math.atan2(carrier.y - near.player.y, carrier.x - near.player.x);
    tx = carrier.x + Math.cos(away) * 60 + dir * 90;
    ty = carrier.y + Math.sin(away) * 80;
  }
  const want = wantToward(carrier, tx, ty, 110);
  want.sprint = near.d > 95 && goalDist > 150;
  return { want, action: null };
}

// Defenders act too: the presser tackles when close and square-on.
export function defenderAction(state, team) {
  const b = state.ball;
  if (b.owner == null) return null;
  const carrier = playerById(state, b.owner);
  if (!carrier || carrier.team === team) return null;
  const mates = teamPlayers(state, team).filter((p) => p.role !== 'GK');
  mates.sort((a, c) => dist(a.x, a.y, carrier.x, carrier.y) - dist(c.x, c.y, carrier.x, carrier.y));
  const presser = mates[0];
  if (!presser) return null;
  const d = dist(presser.x, presser.y, carrier.x, carrier.y);
  const diff = DIFFICULTIES[state.difficulty];
  if (d < 30 && presser.tackleCd <= 0 && state.rng.chance(0.16 * diff.press)) {
    return { kind: state.rng.chance(0.22) ? 'slide' : 'tackle', playerId: presser.id };
  }
  return null;
}

// Set-piece delivery for a CPU taker (and as the timeout fallback for a
// human taker who waits too long).
export function setpieceDecision(state) {
  const sp = state.setpiece;
  if (!sp) return null;
  const taker = playerById(state, sp.takerId);
  if (!taker) return null;
  const dir = state.attackDir[sp.team];
  const gx = goalXFor(state, sp.team);
  switch (sp.type) {
    case 'throw': {
      const { mate } = bestPassTarget(state, taker);
      return mate ? { kind: 'pass', toId: mate.id } : null;
    }
    case 'corner':
      return { kind: 'cross', aimX: gx - dir * 92, aimY: PITCH.cy + state.rng.range(-46, 46) };
    case 'goalkick': {
      const mids = teamPlayers(state, sp.team).filter((p) => p.role === 'MID' || p.role === 'FWD');
      const mate = mids.sort((a, c) => dist(a.x, a.y, taker.x, taker.y) - dist(c.x, c.y, taker.x, taker.y))[0];
      return mate ? { kind: 'punt', toId: mate.id } : null;
    }
    case 'freekick': {
      const goalDist = dist(taker.x, taker.y, gx, PITCH.cy);
      if (goalDist < 300 && state.rng.chance(0.55)) {
        const corner = state.rng.chance(0.5) ? -1 : 1;
        return { kind: 'shoot', aimX: gx, aimY: PITCH.cy + corner * (GOAL_MOUTH / 2 - 14), power: clamp(0.3 + goalDist / 560, 0.3, 0.9) };
      }
      const { mate } = bestPassTarget(state, taker);
      return mate ? { kind: 'pass', toId: mate.id } : null;
    }
    case 'penalty': {
      const corner = state.rng.chance(0.5) ? -1 : 1;
      const high = state.rng.chance(0.3);
      return { kind: 'shoot', aimX: gx, aimY: PITCH.cy + corner * (GOAL_MOUTH / 2 - 12), power: high ? 0.88 : 0.62, penalty: true };
    }
    default:
      return null;
  }
}
