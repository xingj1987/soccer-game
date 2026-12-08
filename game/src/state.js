// The match state: one plain object holding the clock, the score, both
// squads, the ball, the statistics and the current phase of play. This file
// builds that object and lays out kickoffs; the step logic lives in match.js.

import { FORMATION, PITCH, SKIN_TONES, HAIR_COLORS, TEAMS, DIFFICULTIES, MATCH_LENGTHS } from './config.js';
import { createRandom, clamp } from './random.js';

let nextPlayerId = 1;

export function homeSpot(team, index, attackDir) {
  const f = FORMATION[index];
  const fx = attackDir > 0 ? f.x : 1 - f.x;
  return {
    x: PITCH.left + fx * PITCH.width,
    y: PITCH.top + f.y * PITCH.height,
  };
}

export function makePlayer(team, spec, index, attackDir) {
  const home = homeSpot(team, index, attackDir);
  return {
    id: nextPlayerId++,
    team,
    index,
    name: spec.name,
    num: spec.num,
    role: spec.role,
    x: home.x,
    y: home.y,
    vx: 0,
    vy: 0,
    face: attackDir > 0 ? 0 : Math.PI,
    stamina: 1,
    fouls: 0,
    card: 0, // 0 none, 1 yellow, 2 sent off
    sentOff: false,
    fallen: 0, // seconds left on the turf after a slide or a foul
    tackleCd: 0,
    runPhase: index * 1.7,
    homeX: home.x,
    homeY: home.y,
    skin: SKIN_TONES[(index + team * 3) % SKIN_TONES.length],
    hair: HAIR_COLORS[(index * 2 + team) % HAIR_COLORS.length],
    dive: 0, // keeper dive animation timer
    diveDir: 0,
    celebrate: 0,
  };
}

export function emptyStats() {
  return { shots: 0, onTarget: 0, passes: 0, passesDone: 0, fouls: 0, corners: 0, saves: 0, possession: 0 };
}

export function createMatch(options = {}) {
  const seed = options.seed ?? 7;
  const rng = createRandom(seed);
  const duration = options.duration ?? MATCH_LENGTHS[0].seconds;
  const difficulty = DIFFICULTIES[options.difficulty] ? options.difficulty : 'pro';
  const players = [];
  TEAMS.forEach((t, team) => {
    const dir = team === 0 ? 1 : -1;
    t.players.forEach((spec, i) => players.push(makePlayer(team, spec, i, dir)));
  });
  const state = {
    seed,
    rng,
    mode: options.mode ?? 'cpu', // 'cpu' | '2p' | 'demo'
    difficulty,
    duration,
    elapsed: 0,
    half: 1,
    halfDone: false,
    score: [0, 0],
    attackDir: [1, -1],
    phase: 'kickoff',
    phaseT: 0,
    kickoffTeam: 0,
    players,
    ball: freshBall(),
    controlled: [null, null],
    stats: [emptyStats(), emptyStats()],
    passInfo: null,
    passStreak: [0, 0],
    lastTouchTeam: 0,
    lastScorer: null,
    setpiece: null,
    banner: null,
    commentary: { text: '', t: 0 },
    excitement: 0.25,
    confetti: [],
    replayBuf: [],
    replay: null,
    shootout: null,
    charge: [0, 0],
    chargeAim: [null, null],
    events: [],
    winner: null,
    clockHold: false,
    shotClock: 0,
  };
  layOutKickoff(state, 0);
  state.controlled[0] = kickoffTaker(state, 0).id;
  state.controlled[1] = nearestToBall(state, 1)?.id ?? null;
  return state;
}

export function freshBall() {
  return {
    x: PITCH.cx,
    y: PITCH.cy,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    owner: null,
    spin: 0,
    looseT: 0, // brief window where the last owner cannot re-trap a poked ball
    lastOwner: null,
    inNet: false,
  };
}

export function playerById(state, id) {
  return state.players.find((p) => p.id === id) ?? null;
}

export function teamPlayers(state, team) {
  return state.players.filter((p) => p.team === team && !p.sentOff);
}

export function keeperOf(state, team) {
  return state.players.find((p) => p.team === team && p.role === 'GK');
}

export function goalXFor(state, team) {
  // The goal `team` attacks this half.
  return state.attackDir[team] > 0 ? PITCH.right : PITCH.left;
}

export function ownGoalX(state, team) {
  return state.attackDir[team] > 0 ? PITCH.left : PITCH.right;
}

export function nearestToBall(state, team, excludeId = null) {
  let best = null;
  let bestD = Infinity;
  for (const p of teamPlayers(state, team)) {
    if (p.id === excludeId) continue;
    const d = (p.x - state.ball.x) ** 2 + (p.y - state.ball.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

export function kickoffTaker(state, team) {
  const fwds = teamPlayers(state, team).filter((p) => p.role === 'FWD');
  return fwds[0] ?? teamPlayers(state, team)[0];
}

// Everyone back to their formation spots, the kicking team in its own half,
// the ball on the center spot with the taker standing over it.
export function layOutKickoff(state, team) {
  state.kickoffTeam = team;
  for (const p of state.players) {
    const home = homeSpot(p.team, p.index, state.attackDir[p.team]);
    p.homeX = home.x;
    p.homeY = home.y;
    if (p.sentOff) continue;
    p.x = home.x;
    p.y = home.y;
    p.vx = 0;
    p.vy = 0;
    p.fallen = 0;
    p.face = state.attackDir[p.team] > 0 ? 0 : Math.PI;
    // Keep the kicking team out of the opponents' half.
    if (p.team === team) {
      p.x = state.attackDir[team] > 0 ? Math.min(p.x, PITCH.cx - 6) : Math.max(p.x, PITCH.cx + 6);
    }
  }
  const taker = kickoffTaker(state, team);
  taker.x = PITCH.cx - state.attackDir[team] * 14;
  taker.y = PITCH.cy;
  const partner = teamPlayers(state, team).find((p) => p.role === 'FWD' && p.id !== taker.id);
  if (partner) {
    partner.x = PITCH.cx - state.attackDir[team] * 26;
    partner.y = PITCH.cy + 30;
  }
  state.ball = freshBall();
  state.ball.owner = taker.id;
  state.ball.x = PITCH.cx;
  state.ball.y = PITCH.cy;
  state.lastTouchTeam = team;
  state.passInfo = null;
  state.passStreak = [0, 0];
  state.phase = 'kickoff';
  state.phaseT = 0;
}

export function resetMatch(state) {
  const fresh = createMatch({
    seed: state.seed + 1,
    duration: state.duration,
    difficulty: state.difficulty,
    mode: state.mode,
  });
  Object.assign(state, fresh);
  return state;
}

export function matchMinute(state) {
  return clamp(Math.floor((state.elapsed / state.duration) * 90) + 1, 1, 90);
}

export function clockText(state) {
  const left = Math.max(0, state.duration - state.elapsed);
  const m = Math.floor(left / 60);
  const s = Math.floor(left % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function pushEvent(state, type, data = {}) {
  state.events.push({ type, ...data });
}

export function sayCommentary(state, text) {
  state.commentary = { text, t: 4.2 };
}

export function showBanner(state, text, sub = '', seconds = 2.2) {
  state.banner = { text, sub, t: seconds, total: seconds };
}
