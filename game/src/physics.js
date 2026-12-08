// Ball physics and boundary law: the ball rolls, rises, bounces and spins;
// the posts clang; and every crossing of a line is reported as an event —
// goal, throw-in, corner or goal kick — for rules.js to act on.

import { BALL_R, GOAL_DEPTH, GOAL_HEIGHT, GOAL_MOUTH, PITCH, TUNING } from './config.js';

export function ballSpeed(ball) {
  return Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
}

export function kickBall(ball, angle, speed, lift = 0) {
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.vz = lift;
  ball.owner = null;
  ball.inNet = false;
}

// Advance a loose ball one step. Returns a boundary event name or null:
// 'goal-left' | 'goal-right' | 'out-side' | 'out-end-left' | 'out-end-right'
// | 'post'. The caller (rules) turns those into restarts.
export function stepBall(state, dt) {
  const b = state.ball;
  if (b.owner != null || b.inNet) return null;
  b.looseT = Math.max(0, b.looseT - dt);

  // Height: a struck ball rises, hangs, and comes back down with a bounce.
  if (b.z > 0 || b.vz > 0) {
    b.vz -= TUNING.ballGravity * dt;
    b.z += b.vz * dt;
    if (b.z <= 0) {
      b.z = 0;
      b.vz = Math.abs(b.vz) > 90 ? -b.vz * TUNING.ballBounce : 0;
    }
  }

  const prevX = b.x;
  const prevY = b.y;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.spin += ballSpeed(b) * dt * 0.045;

  // Ground friction only bites while the ball is on the turf.
  if (b.z === 0) {
    const sp = ballSpeed(b);
    if (sp > 0) {
      const ns = Math.max(0, sp - TUNING.ballFriction * dt);
      b.vx *= ns / sp;
      b.vy *= ns / sp;
    }
  }

  // The posts: two small circles at each mouth. A ball that finds one
  // bounces back into play with a clang.
  const post = postBounce(b, prevX, prevY);
  if (post) return 'post';

  const halfMouth = GOAL_MOUTH / 2;
  const inMouth = Math.abs(b.y - PITCH.cy) < halfMouth - 2;

  if (b.x < PITCH.left - BALL_R) {
    if (inMouth && b.z < GOAL_HEIGHT) {
      settleInNet(b, -1);
      return 'goal-left';
    }
    return 'out-end-left';
  }
  if (b.x > PITCH.right + BALL_R) {
    if (inMouth && b.z < GOAL_HEIGHT) {
      settleInNet(b, 1);
      return 'goal-right';
    }
    return 'out-end-right';
  }
  if (b.y < PITCH.top - BALL_R || b.y > PITCH.bottom + BALL_R) return 'out-side';
  return null;
}

function settleInNet(ball, dir) {
  // The net takes the sting out: the ball sags against the mesh and drops.
  ball.inNet = true;
  ball.x = dir < 0 ? PITCH.left - GOAL_DEPTH * 0.55 : PITCH.right + GOAL_DEPTH * 0.55;
  ball.vx = 0;
  ball.vy *= 0.2;
  ball.vz = Math.min(ball.vz, 0);
  ball.z = Math.max(0, ball.z - 6);
}

function postBounce(ball, prevX, prevY) {
  const halfMouth = GOAL_MOUTH / 2;
  const posts = [
    { x: PITCH.left, y: PITCH.cy - halfMouth },
    { x: PITCH.left, y: PITCH.cy + halfMouth },
    { x: PITCH.right, y: PITCH.cy - halfMouth },
    { x: PITCH.right, y: PITCH.cy + halfMouth },
  ];
  for (const post of posts) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    const minD = BALL_R + 5;
    if (d < minD && ball.z < GOAL_HEIGHT + 8) {
      const nx = d > 0.001 ? dx / d : prevX < post.x ? -1 : 1;
      const ny = d > 0.001 ? dy / d : 0;
      ball.x = post.x + nx * minD;
      ball.y = post.y + ny * minD;
      const dot = ball.vx * nx + ball.vy * ny;
      ball.vx = (ball.vx - 2 * dot * nx) * 0.62;
      ball.vy = (ball.vy - 2 * dot * ny) * 0.62;
      return true;
    }
  }
  return false;
}

// Where will the ball cross the vertical line x = lineX, and how high?
// Keepers and interceptors plan with this.
export function predictCrossing(ball, lineX) {
  if (Math.abs(ball.vx) < 1) return null;
  const t = (lineX - ball.x) / ball.vx;
  if (t < 0) return null;
  const y = ball.y + ball.vy * t;
  const z = ball.z + ball.vz * t - 0.5 * TUNING.ballGravity * t * t;
  return { t, y, z: Math.max(0, z) };
}

// A shot is "on target" if its line crosses the goal mouth under the bar.
export function isOnTarget(state, ball, attackingTeam) {
  const lineX = state.attackDir[attackingTeam] > 0 ? PITCH.right : PITCH.left;
  const c = predictCrossing(ball, lineX);
  if (!c) return false;
  return Math.abs(c.y - PITCH.cy) < GOAL_MOUTH / 2 && c.z < GOAL_HEIGHT;
}
