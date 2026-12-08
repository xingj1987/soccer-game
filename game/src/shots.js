// Screenshot staging: each ?shot= scene is built by putting the real match
// into that moment — a kickoff formation, an attack taking shape, the ball
// in the net with the crowd up, and the full-time board — then letting the
// ordinary renderer paint it. Nothing is composited or faked.

import { PITCH } from './config.js';
import { layOutKickoff, playerById, sayCommentary, showBanner } from './state.js';
import { spawnConfetti } from './rules.js';

function place(state, name, x, y, face = 0) {
  const p = state.players.find((pl) => pl.name === name);
  if (!p) return null;
  p.x = x;
  p.y = y;
  p.face = face;
  p.vx = 0;
  p.vy = 0;
  return p;
}

function giveBall(state, player, dx = 16, dy = 0) {
  state.ball.owner = player.id;
  state.ball.x = player.x + dx;
  state.ball.y = player.y + dy;
  state.ball.z = 0;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.lastTouchTeam = player.team;
}

export function stageShot(name, state) {
  state.mode = 'cpu';
  if (name === 'cover') {
    layOutKickoff(state, 0);
    state.phase = 'play';
    state.score = [0, 0];
    state.elapsed = 0;
    state.excitement = 0.4;
    const rook = place(state, 'Rook', PITCH.cx - 14, PITCH.cy, 0);
    giveBall(state, rook);
    state.controlled[0] = rook.id;
    sayCommentary(state, 'The Lantern Derby kicks off under the lights.');
    state.commentary.t = 99;
    return { screen: 'play', aim: { active: true, x: PITCH.cx + 190, y: PITCH.cy - 70, team: 0 } };
  }
  if (name === 'attack') {
    layOutKickoff(state, 0);
    state.phase = 'play';
    state.score = [1, 0];
    state.elapsed = state.duration * 0.38;
    state.stats[0].shots = 4;
    state.stats[0].onTarget = 3;
    state.stats[1].shots = 2;
    state.stats[0].possession = 120;
    state.stats[1].possession = 80;
    // Lanterns break down the right: Rook carries, Wren runs the far channel,
    // Sable offers the angle; two Cinders close in, Flint guards his line.
    const rook = place(state, 'Rook', 880, 430, -0.35);
    place(state, 'Wren', 985, 250, -0.2);
    place(state, 'Sable', 800, 520, -0.5);
    place(state, 'Pell', 720, 300, 0.2);
    place(state, 'Ivy', 470, 250, 0);
    place(state, 'Tarn', 470, 500, 0);
    place(state, 'Moss', 140, 384, 0);
    place(state, 'Korv', 950, 372, 2.7);
    place(state, 'Dain', 845, 350, 2.2);
    place(state, 'Asha', 1010, 480, 2.9);
    place(state, 'Vesna', 640, 300, 3.1);
    place(state, 'Odo', 660, 470, 3.0);
    place(state, 'Miro', 760, 430, 2.8);
    place(state, 'Flint', 1138, 372, Math.PI);
    giveBall(state, rook, 15, -5);
    rook.stamina = 0.72;
    state.controlled[0] = rook.id;
    state.charge[0] = 0.55;
    state.excitement = 0.78;
    sayCommentary(state, 'Rook drives at the Cinder defence — Wren is free at the far side!');
    state.commentary.t = 99;
    return { screen: 'play', aim: { active: true, x: PITCH.right - 8, y: PITCH.cy - 52, team: 0 } };
  }
  if (name === 'goal') {
    layOutKickoff(state, 0);
    state.phase = 'goal';
    state.phaseT = 0.4;
    state.score = [2, 0];
    state.half = 2;
    state.halfDone = true;
    state.elapsed = state.duration * 0.57;
    state.stats[0].shots = 7;
    state.stats[0].onTarget = 5;
    state.stats[1].shots = 3;
    state.stats[0].possession = 170;
    state.stats[1].possession = 110;
    const rook = place(state, 'Rook', 995, 335, 0);
    rook.celebrate = 2;
    place(state, 'Wren', 950, 280, 0.4);
    place(state, 'Sable', 880, 470, -0.3);
    place(state, 'Pell', 740, 320, 0.1);
    place(state, 'Ivy', 480, 260, 0);
    place(state, 'Tarn', 480, 500, 0);
    place(state, 'Moss', 140, 384, 0);
    place(state, 'Korv', 1030, 430, 2.9);
    place(state, 'Asha', 1060, 320, 3.0);
    place(state, 'Dain', 900, 380, 2.8);
    place(state, 'Vesna', 620, 310, 3.1);
    place(state, 'Odo', 640, 460, 3.0);
    place(state, 'Miro', 780, 430, 2.9);
    const flint = place(state, 'Flint', 1146, 430, Math.PI);
    flint.dive = 0.4;
    flint.diveDir = 1;
    state.ball.owner = null;
    state.ball.inNet = true;
    state.ball.x = PITCH.right + 14;
    state.ball.y = PITCH.cy - 38;
    state.ball.z = 10;
    state.ball.spin = 2.4;
    state.ball.lastOwner = rook.id;
    state.lastScorer = 'Rook';
    state.excitement = 1;
    spawnConfetti(state, 0);
    for (const c of state.confetti) {
      c.y -= 40;
      c.life = 2.2;
    }
    showBanner(state, 'GOAL!', 'Rook — the Lanterns', 3);
    sayCommentary(state, 'GOAL! Rook buries it in the far corner!');
    state.commentary.t = 99;
    state.controlled[0] = rook.id;
    return { screen: 'play', aim: { active: false, team: 0 } };
  }
  // fulltime
  layOutKickoff(state, 0);
  state.phase = 'fulltime';
  state.score = [2, 1];
  state.winner = 0;
  state.half = 2;
  state.halfDone = true;
  state.elapsed = state.duration;
  state.stats[0] = { shots: 9, onTarget: 6, passes: 84, passesDone: 71, fouls: 3, corners: 4, saves: 2, possession: 164 };
  state.stats[1] = { shots: 6, onTarget: 3, passes: 66, passesDone: 52, fouls: 5, corners: 2, saves: 4, possession: 136 };
  state.excitement = 0.85;
  spawnConfetti(state, 0);
  return { screen: 'fulltime', aim: { active: false, team: 0 } };
}

export function shotPlayer(state, name) {
  return playerById(state, state.players.find((p) => p.name === name)?.id);
}
