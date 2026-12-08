// The laws of this derby: throw-ins, corners, goal kicks, free kicks,
// penalties, offside and cards. Each restart puts the ball and the taker
// where the law wants them and hands play back through a set-piece phase.

import { BOX_H, BOX_W, GOAL_MOUTH, PENALTY_SPOT, PITCH, COMMENTARY } from './config.js';
import { clamp } from './random.js';
import {
  keeperOf, layOutKickoff, nearestToBall, playerById, pushEvent, sayCommentary, showBanner, teamPlayers,
} from './state.js';

export function inPenaltyBox(state, team, x, y) {
  const gx = state.attackDir[team] > 0 ? PITCH.left : PITCH.right;
  const insideX = state.attackDir[team] > 0 ? x < PITCH.left + BOX_W : x > PITCH.right - BOX_W;
  return insideX && Math.abs(y - PITCH.cy) < BOX_H / 2 && Math.abs(x - gx) < BOX_W;
}

function placeBall(state, x, y) {
  const b = state.ball;
  b.x = x;
  b.y = y;
  b.z = 0;
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
  b.owner = null;
  b.inNet = false;
  b.looseT = 0;
}

function beginSetpiece(state, type, team, x, y, taker) {
  placeBall(state, x, y);
  state.setpiece = { type, team, x, y, takerId: taker.id, t: 0, delivered: false };
  state.phase = 'setpiece';
  state.phaseT = 0;
  state.passInfo = null;
  taker.x = x - state.attackDir[team] * 4;
  taker.y = y;
  taker.vx = 0;
  taker.vy = 0;
  taker.face = Math.atan2(PITCH.cy - y, PITCH.cx - x);
  state.ball.owner = taker.id;
  state.lastTouchTeam = team;
  // Opponents give the taker room.
  for (const p of teamPlayers(state, 1 - team)) {
    const dx = p.x - x;
    const dy = p.y - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    const room = type === 'penalty' ? 150 : 46;
    if (d < room && d > 0.01) {
      p.x = x + (dx / d) * room;
      p.y = y + (dy / d) * room;
    }
  }
}

export function awardThrowIn(state) {
  const team = 1 - state.lastTouchTeam;
  const x = clamp(state.ball.x, PITCH.left + 12, PITCH.right - 12);
  const y = state.ball.y < PITCH.cy ? PITCH.top + 4 : PITCH.bottom - 4;
  const taker = nearestToBall(state, team);
  taker.x = x;
  taker.y = y + (y < PITCH.cy ? -8 : 8);
  beginSetpiece(state, 'throw', team, x, y, taker);
  pushEvent(state, 'throwin', { team });
  sayCommentary(state, `Throw-in to ${teamName(state, team)}.`);
}

export function awardCorner(state, endSide) {
  // endSide: -1 for the left goal line, +1 for the right.
  const defending = state.attackDir[0] > 0 ? (endSide < 0 ? 0 : 1) : (endSide < 0 ? 1 : 0);
  const team = 1 - defending;
  const x = endSide < 0 ? PITCH.left + 10 : PITCH.right - 10;
  const y = state.ball.y < PITCH.cy ? PITCH.top + 10 : PITCH.bottom - 10;
  const taker = nearestToBall(state, team);
  state.stats[team].corners += 1;
  beginSetpiece(state, 'corner', team, x, y, taker);
  pushEvent(state, 'corner', { team });
  sayCommentary(state, pickLine(state, COMMENTARY.corner, { team: teamName(state, team) }));
  showBanner(state, 'CORNER', teamName(state, team), 1.1);
}

export function awardGoalKick(state, endSide) {
  const team = state.attackDir[0] > 0 ? (endSide < 0 ? 0 : 1) : (endSide < 0 ? 1 : 0);
  const x = endSide < 0 ? PITCH.left + 52 : PITCH.right - 52;
  const y = PITCH.cy + (state.ball.y < PITCH.cy ? -40 : 40);
  const gk = keeperOf(state, team);
  beginSetpiece(state, 'goalkick', team, x, y, gk);
  pushEvent(state, 'goalkick', { team });
  sayCommentary(state, `Goal kick. ${gk.name} will restart play.`);
}

export function awardFreeKick(state, team, x, y, why) {
  const taker = nearestToBall(state, team);
  const fx = clamp(x, PITCH.left + 16, PITCH.right - 16);
  const fy = clamp(y, PITCH.top + 16, PITCH.bottom - 16);
  beginSetpiece(state, 'freekick', team, fx, fy, taker);
  pushEvent(state, 'freekick', { team, why });
}

export function awardPenalty(state, team) {
  const dir = state.attackDir[team];
  const x = dir > 0 ? PITCH.right - PENALTY_SPOT : PITCH.left + PENALTY_SPOT;
  const taker = teamPlayers(state, team).find((p) => p.role === 'FWD') ?? nearestToBall(state, team);
  beginSetpiece(state, 'penalty', team, x, PITCH.cy, taker);
  pushEvent(state, 'penalty', { team });
  sayCommentary(state, pickLine(state, COMMENTARY.penalty, {}));
  showBanner(state, 'PENALTY!', `${teamName(state, team)} to take it`, 1.6);
}

// A foul: bookkeeping, cards, and the restart — a penalty if the offence
// happened in the offender's own box.
export function handleFoul(state, foulEvent) {
  const offender = playerById(state, foulEvent.byId);
  const team = foulEvent.team;
  state.stats[team].fouls += 1;
  if (offender) {
    offender.fouls += 1;
    if (offender.fouls >= 5 && offender.card < 2) {
      offender.card = 2;
      offender.sentOff = true;
      offender.x = PITCH.cx;
      offender.y = PITCH.top - 30;
      showBanner(state, 'RED CARD', `${offender.name} is sent off`, 2.0);
      pushEvent(state, 'redcard', { player: offender.name });
    } else if (offender.fouls >= 3 && offender.card < 1) {
      offender.card = 1;
      showBanner(state, 'YELLOW CARD', `${offender.name} is booked`, 1.6);
      pushEvent(state, 'yellowcard', { player: offender.name });
    }
  }
  sayCommentary(state, pickLine(state, COMMENTARY.foul, { player: foulEvent.player }));
  pushEvent(state, 'whistle', {});
  const attacking = 1 - team;
  if (inPenaltyBox(state, team, foulEvent.x, foulEvent.y)) {
    awardPenalty(state, attacking);
  } else {
    awardFreeKick(state, attacking, foulEvent.x, foulEvent.y, 'foul');
    showBanner(state, 'FOUL', `Free kick to ${teamName(state, attacking)}`, 1.2);
  }
}

// Offside is judged at the moment the pass is struck: a receiver beyond
// the second-last opponent (the keeper counts) and beyond the ball, in the
// opponents' half, may not be the next to touch it.
export function offsidePosition(state, receiver) {
  const team = receiver.team;
  const dir = state.attackDir[team];
  const half = dir > 0 ? receiver.x > PITCH.cx : receiver.x < PITCH.cx;
  if (!half) return false;
  const beyondBall = dir > 0 ? receiver.x > state.ball.x + 2 : receiver.x < state.ball.x - 2;
  if (!beyondBall) return false;
  const opps = teamPlayers(state, 1 - team)
    .map((p) => (dir > 0 ? p.x : -p.x))
    .sort((a, b) => b - a);
  const line = opps[1] ?? opps[0] ?? 0;
  const rx = dir > 0 ? receiver.x : -receiver.x;
  return rx > line + 4;
}

export function callOffside(state, receiver) {
  pushEvent(state, 'offside', { player: receiver.name });
  pushEvent(state, 'whistle', {});
  sayCommentary(state, pickLine(state, COMMENTARY.offside, { player: receiver.name }));
  showBanner(state, 'OFFSIDE', `${receiver.name} was beyond the line`, 1.4);
  awardFreeKick(state, 1 - receiver.team, receiver.x, receiver.y, 'offside');
}

export function handleGoal(state, scoringTeam) {
  state.score[scoringTeam] += 1;
  const scorer = playerById(state, state.ball.lastOwner) ?? nearestToBall(state, scoringTeam);
  state.lastScorer = scorer ? scorer.name : '';
  if (scorer) scorer.celebrate = 2.4;
  state.excitement = 1;
  state.phase = 'goal';
  state.phaseT = 0;
  spawnConfetti(state, scoringTeam);
  pushEvent(state, 'goal', { team: scoringTeam, player: state.lastScorer });
  sayCommentary(state, pickLine(state, COMMENTARY.goal, { player: state.lastScorer, team: teamName(state, scoringTeam) }));
  showBanner(state, 'GOAL!', `${state.lastScorer} — ${teamName(state, scoringTeam)}`, 2.4);
}

export function spawnConfetti(state, team) {
  const gx = state.attackDir[team] > 0 ? PITCH.right : PITCH.left;
  for (let i = 0; i < 90; i++) {
    state.confetti.push({
      x: gx + state.rng.range(-70, 10) * state.attackDir[team],
      y: PITCH.cy + state.rng.range(-GOAL_MOUTH / 2, GOAL_MOUTH / 2),
      vx: state.rng.range(-40, 40),
      vy: state.rng.range(-130, -30),
      life: state.rng.range(1.4, 2.6),
      hue: state.rng.pick([team === 0 ? '#ffb53a' : '#ff7a59', '#ffffff', team === 0 ? '#2fd4c4' : '#ffd23f']),
      size: state.rng.range(3, 6),
      rot: state.rng.range(0, 6.28),
    });
  }
}

export function kickoffAfterGoal(state) {
  const conceding = state.lastScorerTeam != null ? 1 - state.lastScorerTeam : 1 - state.kickoffTeam;
  layOutKickoff(state, conceding);
}

export function teamName(state, team) {
  return team === 0 ? 'the Lanterns' : 'the Cinders';
}

export function pickLine(state, lines, vars) {
  let line = state.rng.pick(lines);
  for (const [k, v] of Object.entries(vars)) line = line.replaceAll(`{${k}}`, v);
  return line;
}
