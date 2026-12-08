// Lantern Derby — every constant the match needs, in one place: the pitch
// geometry, the two fictional clubs and their kits, the 2-2-2 formation,
// player and ball tuning, and the difficulty table. Nothing here runs; the
// other modules read these values so a tuning change is a one-line edit.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// The pitch in logical pixels. Goals sit on the left and right lines; the
// mouth is GOAL_MOUTH tall and the crossbar is GOAL_HEIGHT above the turf,
// which is what a rising shot has to stay under.
export const PITCH = {
  left: 112,
  right: 1168,
  top: 124,
  bottom: 644,
};
PITCH.width = PITCH.right - PITCH.left;
PITCH.height = PITCH.bottom - PITCH.top;
PITCH.cx = (PITCH.left + PITCH.right) / 2;
PITCH.cy = (PITCH.top + PITCH.bottom) / 2;

export const GOAL_MOUTH = 156;
export const GOAL_HEIGHT = 48;
export const GOAL_DEPTH = 30;
export const BOX_W = 148; // penalty box depth from each goal line
export const BOX_H = 300;
export const SIX_W = 58;
export const SIX_H = 168;
export const CENTER_R = 78;
export const PENALTY_SPOT = 104; // distance from the goal line

export const PLAYER_R = 13;
export const BALL_R = 8;

export const TUNING = {
  walkSpeed: 208,
  sprintSpeed: 312,
  carrierSpeedFactor: 0.92,
  accel: 1500,
  ballFriction: 300, // px/s^2 ground deceleration
  ballGravity: 980,
  ballBounce: 0.42,
  passSpeed: 540,
  throughSpeed: 470,
  shootBase: 640,
  shootPower: 560,
  trapSpeed: 430, // fastest loose ball a player can still control
  tackleRange: 30,
  slideRange: 44,
  gkReach: 30,
  staminaSprintDrain: 0.16,
  staminaMoveDrain: 0.018,
  staminaRegen: 0.055,
  staminaTiredAt: 0.28,
  tiredSpeedFactor: 0.82,
};

// Two invented clubs. The Lanterns play in teal with amber trim; the Cinders
// in ember red with charcoal shorts. Keepers wear colours nobody else does.
export const TEAMS = [
  {
    id: 0,
    name: 'Harbor Lanterns',
    short: 'LANTERN',
    shirt: '#0e7c86',
    shirtDark: '#095a63',
    trim: '#ffb53a',
    shorts: '#f4f1e6',
    socks: '#0e7c86',
    keeper: '#ffd23f',
    keeperDark: '#d9a400',
    crest: '#ffb53a',
    motto: 'Light the harbor',
    players: [
      { name: 'Moss', num: 1, role: 'GK' },
      { name: 'Ivy', num: 4, role: 'DEF' },
      { name: 'Tarn', num: 5, role: 'DEF' },
      { name: 'Pell', num: 8, role: 'MID' },
      { name: 'Sable', num: 10, role: 'MID' },
      { name: 'Rook', num: 9, role: 'FWD' },
      { name: 'Wren', num: 11, role: 'FWD' },
    ],
  },
  {
    id: 1,
    name: 'Cinder Rovers',
    short: 'CINDER',
    shirt: '#c73e2e',
    shirtDark: '#96291c',
    trim: '#2b2b30',
    shorts: '#2b2b30',
    socks: '#c73e2e',
    keeper: '#7b4fd0',
    keeperDark: '#5a34a3',
    crest: '#ff7a59',
    motto: 'Run through the ash',
    players: [
      { name: 'Flint', num: 1, role: 'GK' },
      { name: 'Asha', num: 3, role: 'DEF' },
      { name: 'Korv', num: 6, role: 'DEF' },
      { name: 'Dain', num: 7, role: 'MID' },
      { name: 'Miro', num: 10, role: 'MID' },
      { name: 'Vesna', num: 9, role: 'FWD' },
      { name: 'Odo', num: 11, role: 'FWD' },
    ],
  },
];

// Home spots as fractions of the pitch for a team attacking +x (to the right).
// Mirrored at runtime for the team attacking -x and after half time.
export const FORMATION = [
  { role: 'GK', x: 0.035, y: 0.5 },
  { role: 'DEF', x: 0.17, y: 0.3 },
  { role: 'DEF', x: 0.17, y: 0.7 },
  { role: 'MID', x: 0.4, y: 0.26 },
  { role: 'MID', x: 0.4, y: 0.74 },
  { role: 'FWD', x: 0.63, y: 0.36 },
  { role: 'FWD', x: 0.63, y: 0.64 },
];

export const SKIN_TONES = ['#f2c79b', '#e0a878', '#c98a5a', '#a96b3f', '#7d4b28', '#f7d7b0', '#b07a4e'];
export const HAIR_COLORS = ['#241a12', '#3d2a16', '#6b4423', '#141414', '#8a5a2b', '#2e2e2e', '#54371f'];

export const DIFFICULTIES = {
  casual: { label: 'Casual', cpuSpeed: 0.9, cpuThink: 0.5, cpuPassError: 0.16, cpuShotError: 0.2, gkSpeed: 0.82, press: 0.7 },
  pro: { label: 'Pro', cpuSpeed: 1.0, cpuThink: 0.3, cpuPassError: 0.09, cpuShotError: 0.12, gkSpeed: 1.0, press: 1.0 },
  legend: { label: 'Legend', cpuSpeed: 1.07, cpuThink: 0.24, cpuPassError: 0.05, cpuShotError: 0.07, gkSpeed: 1.14, press: 1.25 },
};

export const MATCH_LENGTHS = [
  { label: '5 min', seconds: 300 },
  { label: '8 min', seconds: 480 },
  { label: '12 min', seconds: 720 },
];

export const COMMENTARY = {
  kickoff: ['And we are under way at the harbor ground.', 'The Lantern Derby kicks off under the lights.'],
  shape: ['{team} are shaping a move, pass by pass.', 'Patient from {team} — they are building something.', '{team} move it side to side, looking for the gap.'],
  shotWide: ['{player} lets fly… and drags it wide.', 'Ambitious from {player}. The crowd groans.'],
  save: ['{player} gets down and turns it away!', 'Strong hands from {player}! What a stop.'],
  post: ['Off the woodwork! So close for {team}.', 'It rattles the post — the derby holds its breath.'],
  goal: ['GOAL! {player} scores for {team}!', '{player} buries it! {team} celebrate under the lanterns!'],
  foul: ['The whistle goes. Foul by {player}.', 'Late from {player} — the referee steps in.'],
  offside: ['Flag up. {player} had drifted beyond the line.'],
  corner: ['Corner to {team}. The big players come up.'],
  penalty: ['Penalty! The referee points to the spot.'],
  fulltime: ['Full time at the harbor ground.'],
};
