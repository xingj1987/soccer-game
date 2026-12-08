// The match engine: one fixed step of football. It reads each team's
// commands (human input or AI intentions), moves bodies, strikes the ball,
// resolves traps, blocks, saves and tackles, applies the laws through
// rules.js, runs the clock through half time to full time, and stages the
// goal celebration, the replay and — if the derby is drawn — penalties.

import { CENTER_R, COMMENTARY, DIFFICULTIES, GOAL_HEIGHT, GOAL_MOUTH, PITCH, TUNING } from './config.js';
import { clamp, dist } from './random.js';
import {
  goalXFor, keeperOf, layOutKickoff, nearestToBall, ownGoalX, playerById, pushEvent,
  sayCommentary, showBanner, teamPlayers,
} from './state.js';
import { ballSpeed, isOnTarget, kickBall, predictCrossing, stepBall } from './physics.js';
import { attachBallToCarrier, attemptTackle, movePlayer, separatePlayers } from './players.js';
import {
  awardCorner, awardGoalKick, awardThrowIn, callOffside, handleFoul, handleGoal,
  inPenaltyBox, kickoffAfterGoal, offsidePosition, pickLine, teamName,
} from './rules.js';
import { aiMoves, carrierDecision, defenderAction, setpieceDecision } from './ai.js';

export function humanTeams(state) {
  if (state.mode === '2p') return [0, 1];
  if (state.mode === 'demo') return [];
  return [0];
}

function isHuman(state, team) {
  return humanTeams(state).includes(team);
}

// ---- striking the ball -------------------------------------------------

function aimReceiver(state, carrier, cmd) {
  const mates = teamPlayers(state, carrier.team).filter((p) => p.id !== carrier.id && p.role !== 'GK');
  if (!mates.length) return null;
  let ax = Math.cos(carrier.face);
  let ay = Math.sin(carrier.face);
  if (cmd && cmd.aimActive) {
    const dx = cmd.aimX - carrier.x;
    const dy = cmd.aimY - carrier.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    ax = dx / d;
    ay = dy / d;
  }
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const dx = m.x - carrier.x;
    const dy = m.y - carrier.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const dot = (dx / d) * ax + (dy / d) * ay;
    const score = dot * 2 - d / 700 + (m.role === 'FWD' ? 0.12 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

export function executePass(state, carrier, options = {}) {
  const b = state.ball;
  const mate = options.toId ? playerById(state, options.toId) : aimReceiver(state, carrier, options.cmd);
  if (!mate) return false;
  const kind = options.kind ?? 'pass';
  const dir = state.attackDir[carrier.team];
  let tx = mate.x + mate.vx * 0.22;
  let ty = mate.y + mate.vy * 0.22;
  if (kind === 'through') {
    tx = mate.x + dir * 105 + mate.vx * 0.3;
    ty = mate.y + mate.vy * 0.3 + (mate.y < PITCH.cy ? -18 : 18);
  }
  if (options.aimX != null) {
    tx = options.aimX;
    ty = options.aimY;
  }
  const d = dist(carrier.x, carrier.y, tx, ty);
  const travel = d / TUNING.passSpeed;
  if (kind === 'pass') {
    tx += mate.vx * travel * 0.55;
    ty += mate.vy * travel * 0.55;
  }
  let angle = Math.atan2(ty - carrier.y, tx - carrier.x);
  // Pressure and tired legs bend a pass.
  const near = nearestOpponentDist(state, carrier);
  const pressure = clamp(1 - near / 130, 0, 1);
  const tired = carrier.stamina < TUNING.staminaTiredAt ? 1 : 0;
  const err = 0.015 + pressure * 0.045 + tired * 0.035 + (isHuman(state, carrier.team) ? 0 : DIFFICULTIES[state.difficulty].cpuPassError * 0.35);
  angle += state.rng.range(-err, err);
  const speed = kind === 'punt' ? 660 : kind === 'throw' ? 430 : kind === 'cross' ? 540 : clamp(360 + d * 0.55, 380, 620);
  const lift = kind === 'punt' ? 270 : kind === 'cross' ? 190 : kind === 'throw' ? 130 : 0;
  b.lastOwner = carrier.id;
  kickBall(b, angle, speed, lift);
  state.lastTouchTeam = carrier.team;
  state.passInfo = {
    team: carrier.team,
    from: carrier.id,
    to: mate.id,
    kind,
    offsideId: kind === 'pass' || kind === 'through' ? (offsidePosition(state, mate) ? mate.id : null) : null,
    t: 0,
  };
  state.stats[carrier.team].passes += 1;
  carrier.face = angle;
  pushEvent(state, kind === 'cross' ? 'cross' : 'pass', { team: carrier.team });
  return true;
}

export function executeShoot(state, carrier, aimX, aimY, power) {
  const b = state.ball;
  const gx = goalXFor(state, carrier.team);
  const gk = keeperOf(state, 1 - carrier.team);
  let ax = aimX ?? gx;
  let ay = aimY ?? PITCH.cy + (gk.y < PITCH.cy ? GOAL_MOUTH / 2 - 18 : -(GOAL_MOUTH / 2 - 18));
  ay = clamp(ay, PITCH.cy - GOAL_MOUTH / 2 - 26, PITCH.cy + GOAL_MOUTH / 2 + 26);
  const tired = carrier.stamina < TUNING.staminaTiredAt ? 0.85 : 1;
  const p = clamp(power, 0.15, 1) * tired;
  const angle = Math.atan2(ay - carrier.y, ax - carrier.x);
  const speed = TUNING.shootBase + TUNING.shootPower * p;
  const lift = 26 + 330 * p * p;
  b.lastOwner = carrier.id;
  kickBall(b, angle, speed, lift);
  state.lastTouchTeam = carrier.team;
  state.passInfo = null;
  state.stats[carrier.team].shots += 1;
  const onTarget = isOnTarget(state, b, carrier.team);
  if (onTarget) state.stats[carrier.team].onTarget += 1;
  state.shotInfo = { team: carrier.team, player: carrier.name, onTarget, t: 0 };
  state.excitement = Math.min(1, state.excitement + 0.35);
  carrier.face = angle;
  pushEvent(state, 'shoot', { team: carrier.team, player: carrier.name });
  return true;
}

function nearestOpponentDist(state, player) {
  let best = Infinity;
  for (const p of teamPlayers(state, 1 - player.team)) best = Math.min(best, dist(player.x, player.y, p.x, p.y));
  return best;
}

// ---- ball meets bodies --------------------------------------------------

function resolveBallContacts(state) {
  const b = state.ball;
  if (b.owner != null || b.inNet) return;
  const speed = ballSpeed(b);
  for (const p of state.players) {
    if (p.sentOff || p.fallen > 0.35) continue;
    const d = dist(p.x, p.y, b.x, b.y);
    const isGk = p.role === 'GK';
    const reach = isGk ? TUNING.gkReach : 17;
    if (d > reach) continue;
    if (b.looseT > 0 && b.lastOwner === p.id) continue;

    // The keeper's moment: a shot on its way in is caught or parried.
    if (isGk && speed > 300 && b.z < GOAL_HEIGHT + 6) {
      const gx = ownGoalX(state, p.team);
      const towardGoal = state.attackDir[p.team] > 0 ? b.vx < -60 : b.vx > 60;
      if (towardGoal && Math.abs(b.x - gx) < 190) {
        if (speed < 545 && b.z < 28) {
          gainPossession(state, p);
          state.stats[p.team].saves += 1;
          state.shotInfo = null;
          pushEvent(state, 'save', { player: p.name, team: p.team, caught: true });
          sayCommentary(state, pickLine(state, COMMENTARY.save, { player: p.name }));
          state.gkHoldT = 0;
        } else {
          const side = b.y < PITCH.cy ? -1 : 1;
          b.vx = -b.vx * 0.32;
          b.vy = side * Math.max(180, Math.abs(b.vy) * 0.7);
          b.vz = 60;
          b.lastOwner = p.id;
          state.lastTouchTeam = p.team;
          state.stats[p.team].saves += 1;
          state.shotInfo = null;
          p.dive = Math.max(p.dive, 0.4);
          p.diveDir = side;
          pushEvent(state, 'save', { player: p.name, team: p.team, caught: false });
          sayCommentary(state, pickLine(state, COMMENTARY.save, { player: p.name }));
        }
        return;
      }
    }

    const isReceiver = state.passInfo?.to === p.id;
    const isPasser = state.passInfo?.from === p.id || (state.shotInfo && b.lastOwner === p.id);
    if (isPasser) continue; // nobody blocks their own pass or shot
    if (speed > TUNING.trapSpeed && !isGk && !isReceiver) {
      // A body in the way: the ball ricochets off. The intended receiver
      // always gets to cushion the pass; an opponent steps in and intercepts
      // anything travelling at a readable pace.
      if (state.passInfo && p.team !== state.passInfo.team && speed < 505) {
        gainPossession(state, p);
        return;
      }
      if (state.passInfo && p.team === state.passInfo.team && speed < 565) {
        gainPossession(state, p);
        return;
      }
      const nx = (b.x - p.x) / (d || 1);
      const ny = (b.y - p.y) / (d || 1);
      const dot = b.vx * nx + b.vy * ny;
      b.vx = (b.vx - 2 * dot * nx) * 0.45;
      b.vy = (b.vy - 2 * dot * ny) * 0.45;
      b.x = p.x + nx * 18;
      b.y = p.y + ny * 18;
      state.lastTouchTeam = p.team;
      b.lastOwner = p.id;
      state.passInfo = null;
      state.passStreak = [0, 0];
      pushEvent(state, 'block', { player: p.name, team: p.team });
      return;
    }

    // A cross arriving at head height in the box becomes a header.
    if (state.passInfo?.kind === 'cross' && p.id === state.passInfo.to && b.z > 16 && inPenaltyBox(state, 1 - p.team, p.x, p.y)) {
      b.owner = p.id;
      b.lastOwner = p.id;
      executeShoot(state, p, goalXFor(state, p.team), PITCH.cy + state.rng.range(-40, 40), 0.45);
      pushEvent(state, 'header', { player: p.name });
      return;
    }

    gainPossession(state, p);
    return;
  }
}

function gainPossession(state, player) {
  const b = state.ball;
  const info = state.passInfo;
  if (info && info.offsideId === player.id) {
    callOffside(state, player);
    return;
  }
  b.owner = player.id;
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
  b.z = 0;
  state.lastTouchTeam = player.team;
  if (info) {
    if (player.team === info.team) {
      state.stats[player.team].passesDone += 1;
      state.passStreak[player.team] += 1;
      state.passStreak[1 - player.team] = 0;
      if (state.passStreak[player.team] === 4) {
        sayCommentary(state, pickLine(state, COMMENTARY.shape, { team: teamName(state, player.team) }));
      }
    } else {
      state.passStreak = [0, 0];
      pushEvent(state, 'intercept', { player: player.name, team: player.team });
    }
  }
  state.passInfo = null;
  state.shotInfo = null;
  if (isHuman(state, player.team)) state.controlled[player.team] = player.id;
  if (player.role === 'GK') state.gkHoldT = 0;
}

// ---- actions ------------------------------------------------------------

function runAction(state, carrier, action, cmd) {
  if (!action || !carrier) return;
  switch (action.kind) {
    case 'pass':
      executePass(state, carrier, { toId: action.toId, cmd });
      break;
    case 'through':
      executePass(state, carrier, { toId: action.toId, kind: 'through', cmd });
      break;
    case 'cross':
      executePass(state, carrier, { kind: 'cross', aimX: action.aimX, aimY: action.aimY, toId: action.toId ?? nearestBoxRunner(state, carrier) });
      break;
    case 'punt':
      executePass(state, carrier, { kind: 'punt', toId: action.toId });
      break;
    case 'shoot':
      executeShoot(state, carrier, action.aimX, action.aimY, action.power ?? 0.6);
      break;
    default:
      break;
  }
}

function nearestBoxRunner(state, carrier) {
  const gx = goalXFor(state, carrier.team);
  let best = null;
  let bestD = Infinity;
  for (const p of teamPlayers(state, carrier.team)) {
    if (p.id === carrier.id || p.role === 'GK') continue;
    const d = dist(p.x, p.y, gx - state.attackDir[carrier.team] * 90, PITCH.cy);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best?.id;
}

function humanCarrierAction(state, carrier, cmd, dt) {
  const team = carrier.team;
  if (cmd.shootHeld) {
    state.charge[team] = clamp(state.charge[team] + dt / 0.75, 0, 1);
  }
  if (cmd.shootReleased) {
    const power = Math.max(0.22, state.charge[team]);
    state.charge[team] = 0;
    executeShoot(state, carrier, cmd.aimActive ? cmd.aimX : null, cmd.aimActive ? cmd.aimY : null, power);
    return true;
  }
  if (cmd.pass) {
    executePass(state, carrier, { cmd });
    return true;
  }
  if (cmd.through) {
    const mate = aimReceiver(state, carrier, cmd);
    if (mate) executePass(state, carrier, { toId: mate.id, kind: 'through', cmd });
    return true;
  }
  return false;
}

// ---- the step -----------------------------------------------------------

export function stepMatch(state, dt, commands = [null, null]) {
  state.events = [];
  state.phaseT += dt;
  if (state.banner) {
    state.banner.t -= dt;
    if (state.banner.t <= 0) state.banner = null;
  }
  if (state.commentary.t > 0) state.commentary.t -= dt;
  updateConfetti(state, dt);

  const cmdFor = (team) => (isHuman(state, team) ? commands[team] : null);

  switch (state.phase) {
    case 'kickoff':
      stepKickoff(state, dt, cmdFor);
      break;
    case 'setpiece':
      stepSetpiece(state, dt, cmdFor);
      break;
    case 'goal':
      stepCelebration(state, dt, cmdFor);
      break;
    case 'replay':
      stepReplay(state, dt, cmdFor);
      break;
    case 'halftime':
      if (state.phaseT > 2.4) beginSecondHalf(state);
      break;
    case 'shootout':
      stepShootout(state, dt, cmdFor);
      break;
    case 'fulltime':
      break;
    default:
      stepPlay(state, dt, cmdFor);
      break;
  }

  if (['kickoff', 'play', 'setpiece', 'goal', 'replay'].includes(state.phase)) {
    state.elapsed += dt;
    checkClock(state);
  }
  updateExcitement(state, dt);
  return state.events;
}

function checkClock(state) {
  if (state.phase === 'fulltime' || state.phase === 'shootout') return;
  if (!state.halfDone && state.elapsed >= state.duration / 2 && state.phase === 'play') {
    state.phase = 'halftime';
    state.phaseT = 0;
    showBanner(state, 'HALF TIME', `${state.score[0]} — ${state.score[1]}`, 2.4);
    pushEvent(state, 'whistle', { half: true });
    return;
  }
  if (state.elapsed >= state.duration && state.phase !== 'goal') {
    finishMatch(state);
  }
}

function beginSecondHalf(state) {
  state.half = 2;
  state.halfDone = true;
  state.attackDir = [-state.attackDir[0], -state.attackDir[1]];
  for (const p of state.players) p.stamina = clamp(p.stamina + 0.3, 0, 1);
  layOutKickoff(state, 1 - state.kickoffTeam === 0 ? 1 : 0);
  layOutKickoff(state, 1);
  sayCommentary(state, 'Second half. The teams have swapped ends.');
}

function finishMatch(state) {
  if (state.score[0] === state.score[1]) {
    beginShootout(state);
    return;
  }
  state.phase = 'fulltime';
  state.phaseT = 0;
  state.winner = state.score[0] > state.score[1] ? 0 : 1;
  showBanner(state, 'FULL TIME', `${teamName(state, state.winner)} win ${state.score[0]} — ${state.score[1]}`, 4);
  sayCommentary(state, pickLine(state, COMMENTARY.fulltime, {}));
  pushEvent(state, 'fulltime', { winner: state.winner });
  pushEvent(state, 'whistle', { full: true });
}

function stepKickoff(state, dt, cmdFor) {
  const team = state.kickoffTeam;
  const taker = playerById(state, state.ball.owner);
  const cmd = cmdFor(team);
  // Opponents stay outside the center circle until the ball is in play.
  for (const p of teamPlayers(state, 1 - team)) {
    const d = dist(p.x, p.y, PITCH.cx, PITCH.cy);
    if (d < CENTER_R + 8) {
      const a = Math.atan2(p.y - PITCH.cy, p.x - PITCH.cx);
      p.x = PITCH.cx + Math.cos(a) * (CENTER_R + 8);
      p.y = PITCH.cy + Math.sin(a) * (CENTER_R + 8);
    }
  }
  moveEveryone(state, dt, cmdFor, { freeze: true });
  attachBallToCarrier(state);
  const humanKick = cmd && (cmd.pass || cmd.through || cmd.shootReleased);
  if (humanKick && taker) {
    state.phase = 'play';
    state.phaseT = 0;
    humanCarrierAction(state, taker, cmd, dt);
    sayCommentary(state, pickLine(state, COMMENTARY.kickoff, {}));
    pushEvent(state, 'whistle', { kickoff: true });
    return;
  }
  if (state.phaseT > 0.9 && taker) {
    state.phase = 'play';
    state.phaseT = 0;
    if (!isHuman(state, team)) {
      const back = teamPlayers(state, team).find((p) => p.role === 'MID');
      if (back) executePass(state, taker, { toId: back.id });
    }
    sayCommentary(state, pickLine(state, COMMENTARY.kickoff, {}));
    pushEvent(state, 'whistle', { kickoff: true });
  }
}

function stepSetpiece(state, dt, cmdFor) {
  const sp = state.setpiece;
  if (!sp) {
    state.phase = 'play';
    return;
  }
  sp.t += dt;
  const taker = playerById(state, sp.takerId);
  if (!taker) {
    state.phase = 'play';
    return;
  }
  if (isHuman(state, sp.team)) state.controlled[sp.team] = taker.id;
  if (state.ball.owner == null) state.ball.owner = taker.id;
  moveEveryone(state, dt, cmdFor, { freezeTaker: taker.id });
  // Keep the restart honest: opponents keep their distance.
  for (const p of teamPlayers(state, 1 - sp.team)) {
    const d = dist(p.x, p.y, sp.x, sp.y);
    const room = sp.type === 'penalty' ? 120 : 42;
    if (d < room && d > 0.01) {
      p.x = sp.x + ((p.x - sp.x) / d) * room;
      p.y = sp.y + ((p.y - sp.y) / d) * room;
    }
  }
  attachBallToCarrier(state);
  const cmd = cmdFor(sp.team);
  const human = isHuman(state, sp.team);
  const deliverAt = human ? 4.5 : 1.15;
  let delivered = false;
  if (human && cmd && sp.t > 0.35) {
    if (sp.type === 'penalty') {
      if (cmd.shootReleased || cmd.pass) {
        const power = Math.max(0.5, state.charge[sp.team] || 0.68);
        state.charge[sp.team] = 0;
        notePenaltyDive(state, cmdFor);
        executeShoot(state, taker, cmd.aimActive ? cmd.aimX : null, cmd.aimActive ? cmd.aimY : null, power);
        delivered = true;
      } else if (cmd.shootHeld) {
        state.charge[sp.team] = clamp(state.charge[sp.team] + dt / 0.75, 0, 1);
      }
    } else if (cmd.pass || cmd.through) {
      if (sp.type === 'corner') {
        runAction(state, taker, { kind: 'cross', aimX: cmd.aimActive ? clamp(cmd.aimX, PITCH.left + 40, PITCH.right - 40) : undefined, aimY: cmd.aimActive ? cmd.aimY : PITCH.cy }, cmd);
      } else if (sp.type === 'throw') {
        executePass(state, taker, { kind: 'throw', cmd });
      } else if (sp.type === 'goalkick') {
        const mate = aimReceiver(state, taker, cmd);
        if (mate) executePass(state, taker, { kind: 'punt', toId: mate.id });
      } else {
        executePass(state, taker, { cmd });
      }
      delivered = true;
    } else if (cmd.shootReleased && sp.type === 'freekick') {
      executeShoot(state, taker, cmd.aimActive ? cmd.aimX : null, cmd.aimActive ? cmd.aimY : null, Math.max(0.3, state.charge[sp.team]));
      state.charge[sp.team] = 0;
      delivered = true;
    } else if (cmd.shootHeld) {
      state.charge[sp.team] = clamp(state.charge[sp.team] + dt / 0.75, 0, 1);
    }
  }
  if (!delivered && sp.t > deliverAt) {
    if (sp.type === 'penalty') notePenaltyDive(state, cmdFor);
    runAction(state, taker, setpieceDecision(state), null);
    delivered = true;
  }
  if (delivered) {
    state.setpiece = null;
    state.phase = 'play';
    state.phaseT = 0;
  }
}

function notePenaltyDive(state, cmdFor) {
  // A human keeper chooses a side with movement or aim at the kick.
  for (const team of [0, 1]) {
    const cmd = cmdFor(team);
    if (!cmd) continue;
    let side = 0;
    if (Math.abs(cmd.moveY ?? 0) > 0.3) side = Math.sign(cmd.moveY);
    else if (cmd.aimActive) side = Math.sign(cmd.aimY - PITCH.cy);
    state.penaltyDive = state.penaltyDive ?? {};
    state.penaltyDive[team] = side;
  }
}

function stepPlay(state, dt, cmdFor) {
  const b = state.ball;
  const owner = b.owner != null ? playerById(state, b.owner) : null;
  if (owner) {
    state.stats[owner.team].possession += dt;
    if (state.passInfo) state.passInfo.t += dt;
  }
  if (state.shotInfo) state.shotInfo.t += dt;

  // Controlled-player upkeep for human teams.
  for (const team of humanTeams(state)) {
    const cmd = cmdFor(team);
    updateControlled(state, team, cmd);
  }

  // Carrier actions.
  if (owner) {
    const cmd = cmdFor(owner.team);
    if (owner.role === 'GK') {
      state.gkHoldT = (state.gkHoldT ?? 0) + dt;
      const autoAt = isHuman(state, owner.team) ? 4.5 : 1.0;
      if (cmd && (cmd.pass || cmd.through)) {
        const mate = aimReceiver(state, owner, cmd);
        if (mate) executePass(state, owner, { kind: 'punt', toId: mate.id });
      } else if (state.gkHoldT > autoAt) {
        const mids = teamPlayers(state, owner.team).filter((p) => p.role !== 'GK');
        const mate = mids.sort((a, c) => dist(a.x, a.y, owner.x, owner.y) - dist(c.x, c.y, owner.x, owner.y))[1] ?? mids[0];
        if (mate) executePass(state, owner, { kind: 'punt', toId: mate.id });
      }
    } else if (isHuman(state, owner.team) && state.controlled[owner.team] === owner.id) {
      humanCarrierAction(state, owner, cmd ?? {}, dt);
    } else {
      const decision = carrierDecision(state, owner);
      state._carrierWant = decision.want;
      if (decision.action) runAction(state, owner, decision.action, null);
    }
  }

  // Tackles: human command or CPU presser.
  for (const team of [0, 1]) {
    const cmd = cmdFor(team);
    if (cmd && (cmd.tackle || cmd.slide)) {
      const p = playerById(state, state.controlled[team]);
      if (p) {
        const r = attemptTackle(state, p, !!cmd.slide);
        if (r === 'foul') handleFoul(state, state.events.find((e) => e.type === 'foul'));
        if (state.phase !== 'play') return;
      }
    } else if (!isHuman(state, team)) {
      const act = defenderAction(state, team);
      if (act) {
        const p = playerById(state, act.playerId);
        const r = attemptTackle(state, p, act.kind === 'slide');
        if (r === 'foul') handleFoul(state, state.events.find((e) => e.type === 'foul'));
        if (state.phase !== 'play') return;
      }
    }
  }

  moveEveryone(state, dt, cmdFor, {});
  attachBallToCarrier(state);
  const boundary = stepBall(state, dt);
  resolveBallContacts(state);
  if (boundary) handleBoundary(state, boundary);
  recordReplay(state, dt);
}

function updateControlled(state, team, cmd) {
  const b = state.ball;
  const owner = b.owner != null ? playerById(state, b.owner) : null;
  if (cmd && cmd.switchPlayer) {
    const mates = teamPlayers(state, team)
      .filter((p) => p.role !== 'GK')
      .sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y));
    const idx = mates.findIndex((p) => p.id === state.controlled[team]);
    const next = mates[(idx + 1) % mates.length];
    if (next) state.controlled[team] = next.id;
    return;
  }
  if (owner && owner.team === team) {
    state.controlled[team] = owner.id;
    return;
  }
  if (state.passInfo && state.passInfo.team === team && state.passInfo.to) {
    state.controlled[team] = state.passInfo.to;
    return;
  }
  const current = playerById(state, state.controlled[team]);
  const nearest = nearestToBall(state, team);
  if (!current || current.sentOff) {
    state.controlled[team] = nearest?.id ?? null;
    return;
  }
  // Switch to a clearly closer defender, but not every frame.
  state._switchT = (state._switchT ?? 0) - 1 / 60;
  if (nearest && nearest.id !== current.id && state._switchT <= 0) {
    const dCur = dist(current.x, current.y, b.x, b.y);
    const dNew = dist(nearest.x, nearest.y, b.x, b.y);
    if (dNew < dCur - 46) {
      state.controlled[team] = nearest.id;
      state._switchT = 0.3;
    }
  }
}

function moveEveryone(state, dt, cmdFor, opts) {
  const diff = DIFFICULTIES[state.difficulty];
  const movesByTeam = [aiMoves(state, 0, isHuman(state, 0) ? state.controlled[0] : null), aiMoves(state, 1, isHuman(state, 1) ? state.controlled[1] : null)];
  for (const p of state.players) {
    if (p.sentOff) continue;
    let want = movesByTeam[p.team].get(p.id) ?? { x: 0, y: 0, sprint: false };
    const owner = state.ball.owner != null ? playerById(state, state.ball.owner) : null;
    if (owner && owner.id === p.id && state._carrierWant && !isHuman(state, p.team)) {
      want = state._carrierWant;
    }
    if (isHuman(state, p.team) && state.controlled[p.team] === p.id && state.phase !== 'kickoff') {
      const cmd = cmdFor(p.team) ?? {};
      want = { x: cmd.moveX ?? 0, y: cmd.moveY ?? 0, sprint: !!cmd.sprint };
      if (cmd.aimActive && owner && owner.id === p.id && Math.abs(want.x) + Math.abs(want.y) < 0.05) {
        p.face = Math.atan2(cmd.aimY - p.y, cmd.aimX - p.x);
      }
    }
    if (opts.freeze) want = { x: 0, y: 0, sprint: false };
    if (opts.freezeTaker === p.id) want = { x: 0, y: 0, sprint: false };
    let cpuFactor = isHuman(state, p.team) && state.controlled[p.team] === p.id ? 1 : isHuman(state, p.team) ? 1 : diff.cpuSpeed;
    // A keeper reading a shot reacts a beat late — corners can beat him.
    if (p.role === 'GK' && state.shotInfo && state.shotInfo.team !== p.team) cpuFactor *= 0.6 * diff.gkSpeed;
    movePlayer(state, p, want, dt, cpuFactor);
  }
  state._carrierWant = null;
  separatePlayers(state);
}

function handleBoundary(state, boundary) {
  if (boundary === 'post') {
    pushEvent(state, 'post', {});
    sayCommentary(state, pickLine(state, COMMENTARY.post, { team: teamName(state, state.lastTouchTeam) }));
    state.excitement = Math.min(1, state.excitement + 0.3);
    return;
  }
  if (boundary === 'goal-left' || boundary === 'goal-right') {
    const scoring = boundary === 'goal-right' ? (state.attackDir[0] > 0 ? 0 : 1) : state.attackDir[0] > 0 ? 1 : 0;
    state.lastScorerTeam = scoring;
    handleGoal(state, scoring);
    return;
  }
  if (state.shotInfo && !state.shotInfo.onTarget) {
    sayCommentary(state, pickLine(state, COMMENTARY.shotWide, { player: state.shotInfo.player }));
  }
  state.shotInfo = null;
  if (boundary === 'out-side') {
    awardThrowIn(state);
    return;
  }
  const side = boundary === 'out-end-right' ? 1 : -1;
  const defending = state.attackDir[0] > 0 ? (side > 0 ? 1 : 0) : side > 0 ? 0 : 1;
  if (state.lastTouchTeam === defending) awardCorner(state, side);
  else awardGoalKick(state, side);
}

function stepCelebration(state, dt, cmdFor) {
  updateConfetti(state, dt);
  for (const p of state.players) {
    p.celebrate = Math.max(0, p.celebrate - dt);
    movePlayer(state, p, { x: 0, y: 0, sprint: false }, dt);
  }
  const skip = [0, 1].some((t) => {
    const c = cmdFor(t);
    return c && (c.pass || c.shootReleased || c.skip);
  });
  if (state.phaseT > 2.1 || skip) {
    if (state.replayBuf.length > 14 && !skip) {
      state.replay = { t: 0, frames: state.replayBuf.slice(), frame: null };
      state.phase = 'replay';
      state.phaseT = 0;
      pushEvent(state, 'replay', {});
    } else {
      state.replayBuf = [];
      kickoffAfterGoal(state);
    }
  }
}

function stepReplay(state, dt, cmdFor) {
  const r = state.replay;
  if (!r) {
    kickoffAfterGoal(state);
    return;
  }
  r.t += dt;
  const idx = Math.min(r.frames.length - 1, Math.floor((r.t / 2.6) * r.frames.length));
  r.frame = r.frames[idx];
  const skip = [0, 1].some((t) => {
    const c = cmdFor(t);
    return c && (c.pass || c.shootReleased || c.skip);
  });
  if (r.t > 2.6 || skip) {
    state.replay = null;
    state.replayBuf = [];
    kickoffAfterGoal(state);
  }
}

function recordReplay(state, dt) {
  state._recT = (state._recT ?? 0) + dt;
  if (state._recT < 0.08) return;
  state._recT = 0;
  state.replayBuf.push({
    players: state.players.map((p) => ({ x: p.x, y: p.y, face: p.face, runPhase: p.runPhase })),
    ball: { x: state.ball.x, y: state.ball.y, z: state.ball.z, spin: state.ball.spin },
  });
  if (state.replayBuf.length > 55) state.replayBuf.shift();
}

// ---- shootout -----------------------------------------------------------

function beginShootout(state) {
  state.phase = 'shootout';
  state.phaseT = 0;
  state.shootout = {
    kicks: [[], []],
    turn: 0,
    stage: 'setup',
    t: 0,
    shooterId: null,
    result: null,
    decided: false,
  };
  showBanner(state, 'PENALTY SHOOTOUT', 'Five kicks each — then sudden death', 2.6);
  sayCommentary(state, 'Level at full time. The derby goes to penalties.');
  pushEvent(state, 'shootout', {});
  setupShootoutKick(state);
}

function shootoutScore(state) {
  const s = state.shootout;
  return [s.kicks[0].filter(Boolean).length, s.kicks[1].filter(Boolean).length];
}

function shootoutDecided(state) {
  const s = state.shootout;
  const [a, b] = shootoutScore(state);
  const takenA = s.kicks[0].length;
  const takenB = s.kicks[1].length;
  if (takenA >= 5 && takenB >= 5) return a !== b;
  const remainA = 5 - takenA;
  const remainB = 5 - takenB;
  if (a > b + remainB) return true;
  if (b > a + remainA) return true;
  return false;
}

function setupShootoutKick(state) {
  const s = state.shootout;
  const team = s.turn;
  const round = s.kicks[team].length;
  const order = teamPlayers(state, team).filter((p) => p.role !== 'GK');
  const shooter = order[round % order.length];
  const gk = keeperOf(state, 1 - team);
  const gx = PITCH.right;
  // Everyone else watches from the halfway line.
  for (const p of state.players) {
    if (p.id === shooter.id || p.id === gk.id) continue;
    p.x = PITCH.cx + (p.team === 0 ? -60 : 60) + (p.index % 3) * 18;
    p.y = PITCH.top + 40 + p.index * 26 + p.team * 160;
    p.vx = 0;
    p.vy = 0;
  }
  shooter.x = gx - 104 - 16;
  shooter.y = PITCH.cy;
  shooter.face = 0;
  gk.x = gx - 14;
  gk.y = PITCH.cy;
  gk.face = Math.PI;
  gk.dive = 0;
  const b = state.ball;
  b.x = gx - 104;
  b.y = PITCH.cy;
  b.z = 0;
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
  b.owner = shooter.id;
  b.inNet = false;
  s.shooterId = shooter.id;
  s.stage = 'aim';
  s.t = 0;
  s.result = null;
  s.diveSide = 0;
  s.aimY = PITCH.cy;
  if (isHuman(state, team)) state.controlled[team] = shooter.id;
  if (isHuman(state, 1 - team)) state.controlled[1 - team] = gk.id;
  sayCommentary(state, `${shooter.name} steps up for ${teamName(state, team)}.`);
}

function stepShootout(state, dt, cmdFor) {
  const s = state.shootout;
  if (!s) return;
  s.t += dt;
  const team = s.turn;
  const shooter = playerById(state, s.shooterId);
  const gk = keeperOf(state, 1 - team);
  if (s.stage === 'aim') {
    attachBallToCarrier(state);
    let kick = null;
    if (isHuman(state, team)) {
      const cmd = cmdFor(team) ?? {};
      if (cmd.aimActive) s.aimY = clamp(cmd.aimY, PITCH.cy - GOAL_MOUTH / 2 - 30, PITCH.cy + GOAL_MOUTH / 2 + 30);
      if (cmd.shootHeld) state.charge[team] = clamp(state.charge[team] + dt / 0.75, 0, 1);
      if (cmd.shootReleased || cmd.pass) {
        kick = { aimY: s.aimY, power: Math.max(0.45, state.charge[team] || 0.66) };
        state.charge[team] = 0;
      }
    } else if (s.t > 1.3) {
      const corner = state.rng.chance(0.5) ? -1 : 1;
      kick = { aimY: PITCH.cy + corner * (GOAL_MOUTH / 2 - 14) + state.rng.range(-8, 8), power: state.rng.range(0.55, 0.92) };
    }
    if (kick) {
      // The keeper commits: a human keeper by input, the CPU by a guess.
      if (isHuman(state, 1 - team)) {
        const cmd = cmdFor(1 - team) ?? {};
        s.diveSide = Math.abs(cmd.moveY ?? 0) > 0.25 ? Math.sign(cmd.moveY) : cmd.aimActive ? Math.sign(cmd.aimY - PITCH.cy) : 0;
      } else {
        const diff = DIFFICULTIES[state.difficulty];
        const aimSide = Math.sign(kick.aimY - PITCH.cy) || 1;
        s.diveSide = state.rng.chance(0.3 + diff.gkSpeed * 0.18) ? aimSide : -aimSide;
      }
      const angle = Math.atan2(kick.aimY - state.ball.y, PITCH.right - state.ball.x);
      kickBall(state.ball, angle, 640 + 520 * kick.power, 20 + 260 * kick.power * kick.power);
      state.ball.lastOwner = shooter.id;
      s.kickPower = kick.power;
      s.stage = 'flight';
      s.t = 0;
      gk.dive = 0.55;
      gk.diveDir = s.diveSide || 1;
      pushEvent(state, 'shoot', { team, player: shooter.name, shootout: true });
    }
    return;
  }
  if (s.stage === 'flight') {
    // The keeper throws himself toward his chosen side.
    const targetY = PITCH.cy + s.diveSide * (GOAL_MOUTH / 2 - 12);
    gk.y += clamp(targetY - gk.y, -420 * dt, 420 * dt);
    gk.dive = Math.max(0, gk.dive - dt);
    const boundary = stepBall(state, dt);
    if (boundary === 'goal-right' || boundary === 'post' || state.ball.x > PITCH.right - 6) {
      resolveShootoutKick(state, 'goal');
      return;
    }
    // Saved: the keeper's gloves meet the ball on the line.
    if (state.ball.x > PITCH.right - 34 && Math.abs(state.ball.y - gk.y) < 26 && state.ball.z < GOAL_HEIGHT) {
      resolveShootoutKick(state, 'saved');
      return;
    }
    if (boundary === 'out-end-right' || boundary === 'out-side') {
      resolveShootoutKick(state, 'missed');
      return;
    }
    if (s.t > 2.5) resolveShootoutKick(state, 'missed');
    return;
  }
  if (s.stage === 'pause') {
    if (s.t > 1.5) {
      if (shootoutDecided(state)) {
        const [a, b] = shootoutScore(state);
        state.winner = a > b ? 0 : 1;
        state.phase = 'fulltime';
        state.phaseT = 0;
        showBanner(state, 'FULL TIME', `${teamName(state, state.winner)} win the shootout ${a} — ${b}`, 4.5);
        pushEvent(state, 'fulltime', { winner: state.winner, shootout: true });
        pushEvent(state, 'whistle', { full: true });
        return;
      }
      s.turn = 1 - s.turn;
      setupShootoutKick(state);
    }
  }
}

function resolveShootoutKick(state, result) {
  const s = state.shootout;
  const team = s.turn;
  const shooter = playerById(state, s.shooterId);
  const scored = result === 'goal';
  s.kicks[team].push(scored);
  s.result = result;
  s.stage = 'pause';
  s.t = 0;
  if (scored) {
    state.excitement = 1;
    pushEvent(state, 'goal', { team, player: shooter.name, shootout: true });
    sayCommentary(state, `${shooter.name} scores! ${shootoutScore(state).join(' — ')} in the shootout.`);
  } else if (result === 'saved') {
    state.ball.vx = -Math.abs(state.ball.vx) * 0.4;
    state.ball.vy *= 0.5;
    pushEvent(state, 'save', { player: keeperOf(state, 1 - team).name, team: 1 - team });
    sayCommentary(state, `Saved! ${shooter.name} is denied.`);
  } else {
    sayCommentary(state, `${shooter.name} puts it wide.`);
  }
}

// ---- ambience -----------------------------------------------------------

function updateConfetti(state, dt) {
  for (const c of state.confetti) {
    c.life -= dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 190 * dt;
    c.rot += dt * 4;
  }
  state.confetti = state.confetti.filter((c) => c.life > 0);
}

function updateExcitement(state, dt) {
  const b = state.ball;
  const owner = b.owner != null ? playerById(state, b.owner) : null;
  let target = 0.25;
  if (owner) {
    const gx = goalXFor(state, owner.team);
    const d = Math.abs(gx - b.x);
    target = d < 260 ? 0.72 : d < 460 ? 0.48 : 0.3;
  } else if (ballSpeed(b) > 380) {
    target = 0.6;
  }
  if (state.phase === 'goal') target = 1;
  state.excitement += clamp(target - state.excitement, -dt * 0.25, dt * 0.5);
  state.excitement = clamp(state.excitement, 0, 1);
}
