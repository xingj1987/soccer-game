// The picture: a floodlit harbor ground at night — striped turf with every
// marking, two readable kits, a ball that lifts off its shadow, a crowd
// that bounces when the derby heats up, and a scoreboard that never leaves
// the screen. Menus, pause and full-time panels are drawn here too.

import { BOX_H, BOX_W, CENTER_R, GOAL_DEPTH, GOAL_MOUTH, PENALTY_SPOT, PITCH, SIX_H, SIX_W, TEAMS, VIEW_H, VIEW_W } from './config.js';
import { clamp } from './random.js';
import { clockText, matchMinute, playerById } from './state.js';

export function menuButtons(ui) {
  if (ui.screen === 'title') {
    const x = 70;
    let y = 300;
    const b = [];
    const rows = [
      { id: 'mode', label: `Mode: ${ui.mode === '2p' ? '2 Players' : 'vs CPU'}` },
      { id: 'difficulty', label: `Difficulty: ${ui.difficultyLabel}` },
      { id: 'length', label: `Match length: ${ui.lengthLabel}` },
      { id: 'start', label: 'Start Match' },
      { id: 'help', label: 'How to Play' },
    ];
    for (const r of rows) {
      b.push({ ...r, x, y, w: 300, h: 44 });
      y += 56;
    }
    return b;
  }
  if (ui.screen === 'pause') {
    const x = VIEW_W / 2 - 150;
    let y = 300;
    return [
      { id: 'resume', label: 'Resume', x, y, w: 300, h: 46 },
      { id: 'restart', label: 'Restart Match', x, y: (y += 58), w: 300, h: 46 },
      { id: 'quit', label: 'Quit to Title', x, y: (y += 58), w: 300, h: 46 },
    ];
  }
  if (ui.screen === 'fulltime') {
    const x = VIEW_W / 2 - 150;
    return [
      { id: 'rematch', label: 'Rematch', x, y: 520, w: 300, h: 46 },
      { id: 'quit', label: 'Back to Title', x, y: 578, w: 300, h: 46 },
    ];
  }
  return [];
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const crowd = buildCrowd();
  let trail = [];
  let t = 0;

  function buildCrowd() {
    const dots = [];
    let s = 1234567;
    const rnd = () => {
      s = (s * 1103515245 + 12345) % 2147483648;
      return s / 2147483648;
    };
    const palette = ['#2fd4c4', '#ffb53a', '#ff7a59', '#e8e4d8', '#7fb2e5', '#c73e2e', '#0e7c86', '#f4f1e6'];
    for (let i = 0; i < 520; i++) {
      dots.push({ x: rnd() * VIEW_W, y: 6 + rnd() * 96, c: palette[Math.floor(rnd() * palette.length)], p: rnd() * 6.28, r: 2.4 + rnd() * 2 });
    }
    for (let i = 0; i < 260; i++) {
      dots.push({ x: rnd() * VIEW_W, y: 662 + rnd() * 48, c: palette[Math.floor(rnd() * palette.length)], p: rnd() * 6.28, r: 2.2 + rnd() * 2 });
    }
    return dots;
  }

  function draw(state, ui) {
    t += 1 / 60;
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    drawStands(state);
    drawPitch(state);
    const frame = state.phase === 'replay' && state.replay?.frame ? state.replay.frame : null;
    drawBallShadow(state, frame);
    drawPlayers(state, ui, frame);
    drawBall(state, frame);
    drawConfetti(state);
    if (!frame) drawAim(state, ui);
    drawHud(state, ui);
    if (frame) drawReplayTag();
    if (ui.screen === 'title') drawTitle(state, ui);
    if (ui.screen === 'pause') drawPause(state, ui);
    if (ui.screen === 'fulltime') drawFulltime(state, ui);
    if (ui.showHelp) drawHelp(ui);
  }

  function drawStands(state) {
    const sky = ctx.createLinearGradient(0, 0, 0, 124);
    sky.addColorStop(0, '#0b1026');
    sky.addColorStop(1, '#16203c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VIEW_W, 124);
    ctx.fillStyle = '#101830';
    ctx.fillRect(0, 656, VIEW_W, 64);
    // Floodlight glow.
    for (const fx of [70, VIEW_W - 70]) {
      const g = ctx.createRadialGradient(fx, 26, 4, fx, 26, 190);
      g.addColorStop(0, 'rgba(255,240,190,0.5)');
      g.addColorStop(1, 'rgba(255,240,190,0)');
      ctx.fillStyle = g;
      ctx.fillRect(fx - 190, 0, 380, 200);
      ctx.fillStyle = '#fff3c4';
      for (let i = 0; i < 4; i++) ctx.fillRect(fx - 16 + i * 9, 18, 6, 6);
    }
    const bounce = 1 + state.excitement * 3.2;
    for (const d of crowd) {
      const y = d.y + Math.sin(t * (2 + state.excitement * 5) + d.p) * bounce * 0.5;
      ctx.fillStyle = d.c;
      ctx.beginPath();
      ctx.arc(d.x, y, d.r, 0, 6.29);
      ctx.fill();
    }
    // Banners, clear of the centered scoreboard.
    banner(36, 30, 210, 30, '#0e7c86', 'HARBOR LIGHTS');
    banner(1034, 30, 210, 30, '#96291c', 'CINDER ASH');
    banner(530, 90, 220, 22, '#1d2a4a', 'LANTERN DERBY');
  }

  function banner(x, y, w, h, color, text) {
    ctx.fillStyle = color;
    roundRect(x, y, w, h, 5);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  }

  function drawPitch(state) {
    // Mowing stripes.
    const stripes = 12;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 ? '#2e8b3e' : '#35a047';
      ctx.fillRect(PITCH.left + (PITCH.width / stripes) * i, PITCH.top, PITCH.width / stripes + 1, PITCH.height);
    }
    ctx.fillStyle = '#256b31';
    ctx.fillRect(PITCH.left - 34, PITCH.top - 16, PITCH.width + 68, 16);
    ctx.fillRect(PITCH.left - 34, PITCH.bottom, PITCH.width + 68, 16);
    ctx.fillRect(PITCH.left - 34, PITCH.top - 16, 34, PITCH.height + 32);
    ctx.fillRect(PITCH.right, PITCH.top - 16, 34, PITCH.height + 32);

    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(PITCH.left, PITCH.top, PITCH.width, PITCH.height);
    line(PITCH.cx, PITCH.top, PITCH.cx, PITCH.bottom);
    ctx.beginPath();
    ctx.arc(PITCH.cx, PITCH.cy, CENTER_R, 0, 6.29);
    ctx.stroke();
    dot(PITCH.cx, PITCH.cy, 3.5);
    for (const side of [-1, 1]) {
      const gx = side < 0 ? PITCH.left : PITCH.right;
      const bx = side < 0 ? gx : gx - BOX_W;
      ctx.strokeRect(bx, PITCH.cy - BOX_H / 2, BOX_W, BOX_H);
      const sx = side < 0 ? gx : gx - SIX_W;
      ctx.strokeRect(sx, PITCH.cy - SIX_H / 2, SIX_W, SIX_H);
      dot(gx - side * PENALTY_SPOT, PITCH.cy, 3.5);
      ctx.beginPath();
      ctx.arc(gx - side * PENALTY_SPOT, PITCH.cy, 62, side < 0 ? -0.93 : Math.PI - 0.93, side < 0 ? 0.93 : Math.PI + 0.93);
      ctx.stroke();
      drawGoal(gx, side, state);
    }
    // Corner arcs.
    for (const [cx, cy, a0] of [
      [PITCH.left, PITCH.top, 0],
      [PITCH.right, PITCH.top, Math.PI / 2],
      [PITCH.right, PITCH.bottom, Math.PI],
      [PITCH.left, PITCH.bottom, Math.PI * 1.5],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 12, a0, a0 + Math.PI / 2);
      ctx.stroke();
    }
  }

  function drawGoal(gx, side, state) {
    const y0 = PITCH.cy - GOAL_MOUTH / 2;
    const y1 = PITCH.cy + GOAL_MOUTH / 2;
    const backX = gx + side * GOAL_DEPTH;
    // Net.
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    const bulge = state.ball.inNet && Math.abs(state.ball.x - gx) < 60 ? 8 : 0;
    for (let i = 0; i <= 6; i++) {
      const y = y0 + (GOAL_MOUTH / 6) * i;
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(backX + side * bulge * Math.sin((i / 6) * Math.PI), y);
      ctx.stroke();
    }
    for (let i = 0; i <= 3; i++) {
      const x = gx + side * (GOAL_DEPTH / 3) * i;
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y1);
      ctx.stroke();
    }
    // Frame and posts.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(gx, y0);
    ctx.lineTo(backX, y0);
    ctx.lineTo(backX, y1);
    ctx.lineTo(gx, y1);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(gx, y0, 5, 0, 6.29);
    ctx.arc(gx, y1, 5, 0, 6.29);
    ctx.fill();
  }

  function line(x1, y1, x2, y2) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function dot(x, y, r) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.29);
    ctx.fill();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawPlayers(state, ui, frame) {
    const order = state.players
      .map((p, i) => ({ p, pos: frame ? frame.players[i] : p }))
      .filter(({ p }) => !p.sentOff)
      .sort((a, b) => a.pos.y - b.pos.y);
    for (const { p, pos } of order) drawPlayer(state, ui, p, pos, !!frame);
  }

  function drawPlayer(state, ui, p, pos, isReplay) {
    const team = TEAMS[p.team];
    const x = pos.x;
    let y = pos.y;
    const face = pos.face ?? p.face;
    const run = pos.runPhase ?? p.runPhase;
    const bounce = p.celebrate > 0 ? Math.abs(Math.sin(t * 9 + p.index)) * 7 : 0;
    y -= bounce;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(x + 3, y + 12, 13, 5, 0, 0, 6.29);
    ctx.fill();

    const controlled = !isReplay && ui.screen === 'play' && state.controlled[p.team] === p.id && ui.humans?.includes(p.team);
    if (controlled) {
      ctx.strokeStyle = p.team === 0 ? '#ffb53a' : '#ff8a70';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(x, y + 11, 17 + Math.sin(t * 6) * 1.6, 7, 0, 0, 6.29);
      ctx.stroke();
    }

    const fallen = p.fallen > 0;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.22, 1.22);
    ctx.rotate(face);
    if (fallen) ctx.rotate(1.2);
    const diveStretch = p.role === 'GK' && p.dive > 0 ? 1.45 : 1;
    ctx.scale(diveStretch, fallen ? 0.7 : 1);
    // Legs.
    const step = Math.sin(run) * 5;
    ctx.fillStyle = team.shorts;
    ctx.beginPath();
    ctx.ellipse(-7, -4 + step * 0.4, 6, 3.4, 0, 0, 6.29);
    ctx.ellipse(-7, 4 - step * 0.4, 6, 3.4, 0, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = '#1c1c1c';
    ctx.beginPath();
    ctx.ellipse(-12, -4 + step * 0.5, 3.4, 2.4, 0, 0, 6.29);
    ctx.ellipse(-12, 4 - step * 0.5, 3.4, 2.4, 0, 0, 6.29);
    ctx.fill();
    // Torso in the team shirt, trim stripe across the back.
    ctx.fillStyle = p.role === 'GK' ? team.keeper : team.shirt;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 9.5, 0, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = p.role === 'GK' ? team.keeperDark : team.trim;
    ctx.fillRect(-3, -9.5, 4, 19);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.translate(-1, 0);
    ctx.rotate(-face);
    ctx.fillText(String(p.num), 0, 0);
    ctx.restore();
    // Head.
    ctx.fillStyle = p.skin;
    ctx.beginPath();
    ctx.arc(9, 0, 5.4, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = p.hair;
    ctx.beginPath();
    ctx.arc(8, 0, 5.4, Math.PI * 0.55, Math.PI * 1.45);
    ctx.fill();
    ctx.restore();

    // Name and stamina for the players a human is steering or carrying.
    const isCarrier = state.ball.owner === p.id;
    if (controlled || (isCarrier && ui.screen === 'play')) {
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      const label = `${p.num} ${p.name}`;
      const w = ctx.measureText(label).width + 10;
      roundRect(x - w / 2, y - 34, w, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, x, y - 25);
      // Stamina bar.
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(x - 15, y - 17, 30, 4);
      ctx.fillStyle = p.stamina > 0.3 ? '#7ee787' : '#ff7a59';
      ctx.fillRect(x - 15, y - 17, 30 * clamp(p.stamina, 0, 1), 4);
    }
    if (p.card === 1) {
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(x + 9, y - 16, 6, 8);
    }
  }

  function drawBallShadow(state, frame) {
    const b = frame ? frame.ball : state.ball;
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(b.x + b.z * 0.3, b.y + 7, 8 + b.z * 0.05, 3.6, 0, 0, 6.29);
    ctx.fill();
  }

  function drawBall(state, frame) {
    const b = frame ? frame.ball : state.ball;
    const speed = frame ? 0 : Math.sqrt(state.ball.vx ** 2 + state.ball.vy ** 2);
    if (!frame && speed > 430 && state.ball.owner == null) {
      trail.push({ x: b.x, y: b.y - b.z * 0.55, life: 0.22 });
      if (trail.length > 14) trail.shift();
    }
    for (const s of trail) {
      s.life -= 1 / 60;
      ctx.fillStyle = `rgba(255,255,255,${Math.max(0, s.life * 1.4)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 5, 0, 6.29);
      ctx.fill();
    }
    trail = trail.filter((s) => s.life > 0);
    const r = 8 * (1 + b.z * 0.005);
    const y = b.y - b.z * 0.55;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, y, r, 0, 6.29);
    ctx.fill();
    ctx.strokeStyle = '#22252b';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#22252b';
    for (let i = 0; i < 5; i++) {
      const a = b.spin + (i / 5) * 6.29;
      ctx.beginPath();
      ctx.arc(b.x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58, r * 0.2, 0, 6.29);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(b.x, y, r * 0.24, 0, 6.29);
    ctx.fill();
  }

  function drawConfetti(state) {
    for (const c of state.confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.hue;
      ctx.globalAlpha = clamp(c.life, 0, 1);
      ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawAim(state, ui) {
    if (ui.screen !== 'play' || !ui.aim?.active) return;
    const owner = state.ball.owner != null ? playerById(state, state.ball.owner) : null;
    const team = ui.aim.team;
    const controlled = playerById(state, state.controlled[team]);
    const anchor = owner && owner.team === team ? owner : controlled;
    if (!anchor) return;
    const charge = state.charge[team];
    ctx.save();
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = charge > 0.02 ? '#ff7a59' : 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(anchor.x, anchor.y);
    ctx.lineTo(ui.aim.x, ui.aim.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = charge > 0.02 ? '#ff7a59' : '#ffb53a';
    ctx.beginPath();
    ctx.arc(ui.aim.x, ui.aim.y, 9, 0, 6.29);
    ctx.stroke();
    if (charge > 0.02) {
      ctx.strokeStyle = charge > 0.85 ? '#ff4d4d' : '#ffd23f';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(anchor.x, anchor.y - 22, 13, -Math.PI / 2, -Math.PI / 2 + charge * 6.29);
      ctx.stroke();
    }
    ctx.restore();
  }

  function crest(x, y, team) {
    ctx.fillStyle = TEAMS[team].crest;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 22, y);
    ctx.lineTo(x + 22, y + 16);
    ctx.quadraticCurveTo(x + 22, y + 27, x + 11, y + 31);
    ctx.quadraticCurveTo(x, y + 27, x, y + 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#14213d';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(team === 0 ? 'L' : 'C', x + 11, y + 16);
  }

  function drawHud(state, ui) {
    if (ui.screen === 'title') return;
    // Scoreboard.
    const w = 470;
    const x = VIEW_W / 2 - w / 2;
    ctx.fillStyle = 'rgba(10,16,34,0.88)';
    roundRect(x, 10, w, 52, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    crest(x + 14, 20, 0);
    crest(x + w - 36, 20, 1);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LANTERN', x + 44, 37);
    ctx.textAlign = 'right';
    ctx.fillText('CINDER', x + w - 44, 37);
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`${state.score[0]} — ${state.score[1]}`, VIEW_W / 2, 38);
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = '#ffd98a';
    const halfLabel = state.phase === 'shootout' ? 'PENALTIES' : state.half === 1 ? '1ST HALF' : '2ND HALF';
    ctx.fillText(`${matchMinute(state)}'  ·  ${clockText(state)}  ·  ${halfLabel}`, VIEW_W / 2, 56);
    // Mini stats under the board.
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const poss = possessionPct(state);
    ctx.textAlign = 'center';
    ctx.fillText(`Possession ${poss[0]}% – ${poss[1]}%   ·   Shots ${state.stats[0].shots} – ${state.stats[1].shots}   ·   Fouls ${state.stats[0].fouls} – ${state.stats[1].fouls}`, VIEW_W / 2, 78);
    if (state.phase === 'shootout' && state.shootout) drawShootoutDots(state);
    // Commentary ticker.
    if (state.commentary.text && state.commentary.t > 0) {
      ctx.fillStyle = 'rgba(10,16,34,0.82)';
      roundRect(VIEW_W / 2 - 330, VIEW_H - 40, 660, 30, 8);
      ctx.fill();
      ctx.fillStyle = '#f4f1e6';
      ctx.font = '15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.commentary.text, VIEW_W / 2, VIEW_H - 24);
    }
    // Phase banner.
    if (state.banner) {
      const a = clamp(state.banner.t / 0.3, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(10,16,34,0.78)';
      roundRect(VIEW_W / 2 - 260, 250, 520, 104, 14);
      ctx.fill();
      ctx.fillStyle = '#ffd23f';
      ctx.font = 'bold 44px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.banner.text, VIEW_W / 2, 296);
      ctx.fillStyle = '#ffffff';
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText(state.banner.sub, VIEW_W / 2, 330);
      ctx.globalAlpha = 1;
    }
    // Controls hint during play.
    if (ui.screen === 'play' && state.elapsed < 14) {
      ctx.fillStyle = 'rgba(10,16,34,0.82)';
      roundRect(10, VIEW_H - 68, 742, 24, 6);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('WASD move · Mouse aim · Click pass · Hold Right/Space shoot · E through · Shift sprint · C switch · P pause', 18, VIEW_H - 52);
    }
  }

  function possessionPct(state) {
    const total = state.stats[0].possession + state.stats[1].possession;
    if (total < 1) return [50, 50];
    const a = Math.round((state.stats[0].possession / total) * 100);
    return [a, 100 - a];
  }

  function drawShootoutDots(state) {
    const s = state.shootout;
    for (let team = 0; team < 2; team++) {
      const y = 92 + team * 18;
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(team === 0 ? 'LAN' : 'CIN', VIEW_W / 2 - 70, y + 4);
      for (let i = 0; i < Math.max(5, s.kicks[team].length); i++) {
        const x = VIEW_W / 2 - 58 + i * 24;
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, 6.29);
        if (i < s.kicks[team].length) {
          ctx.fillStyle = s.kicks[team][i] ? '#7ee787' : '#ff6b5e';
          ctx.fill();
        } else {
          ctx.strokeStyle = 'rgba(255,255,255,0.6)';
          ctx.stroke();
        }
      }
    }
  }

  function drawReplayTag() {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 104, VIEW_W, 26);
    ctx.fillRect(0, VIEW_H - 66, VIEW_W, 26);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('● REPLAY', 22, 122);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('Press any key to skip', 22, VIEW_H - 48);
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(9,14,30,0.92)';
    roundRect(x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,181,58,0.5)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  function drawButtons(ui) {
    const buttons = menuButtons(ui);
    buttons.forEach((b, i) => {
      const hover = ui.hover && ui.hover.x >= b.x && ui.hover.x <= b.x + b.w && ui.hover.y >= b.y && ui.hover.y <= b.y + b.h;
      const selected = ui.menuSel === i;
      ctx.fillStyle = b.id === 'start' || b.id === 'resume' || b.id === 'rematch' ? '#ffb53a' : hover || selected ? '#2a3a63' : '#1b2747';
      roundRect(b.x, b.y, b.w, b.h, 9);
      ctx.fill();
      ctx.strokeStyle = selected ? '#ffffff' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.stroke();
      ctx.fillStyle = b.id === 'start' || b.id === 'resume' || b.id === 'rematch' ? '#14213d' : '#ffffff';
      ctx.font = 'bold 17px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
    });
  }

  function drawTitle(state, ui) {
    ctx.fillStyle = 'rgba(6,10,22,0.45)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    panel(46, 120, 360, 560);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 42px system-ui, sans-serif';
    ctx.fillText('LANTERN', 70, 182);
    ctx.fillText('DERBY', 70, 224);
    ctx.fillStyle = '#ffffff';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('Harbor Lanterns vs Cinder Rovers', 70, 254);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText('A 7-a-side night derby: pass, press,', 70, 276);
    ctx.fillText('shoot, and mind your stamina.', 70, 294);
    drawButtons(ui);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('The match behind this menu is live —', 70, 636);
    ctx.fillText('both CPU sides are already playing.', 70, 654);
    // Team cards on the right.
    teamCard(880, 150, 0);
    teamCard(880, 330, 1);
  }

  function teamCard(x, y, team) {
    panel(x, y, 330, 150);
    crest(x + 18, y + 18, team);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(TEAMS[team].name, x + 52, y + 36);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = 'italic 13px system-ui, sans-serif';
    ctx.fillText(`“${TEAMS[team].motto}”`, x + 52, y + 56);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    TEAMS[team].players.forEach((p, i) => {
      const col = i < 4 ? 0 : 1;
      const row = i % 4;
      ctx.fillText(`${p.num} ${p.name} · ${p.role}`, x + 20 + col * 160, y + 84 + row * 17);
    });
  }

  function drawPause(state, ui) {
    ctx.fillStyle = 'rgba(6,10,22,0.62)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    panel(VIEW_W / 2 - 210, 210, 420, 320);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', VIEW_W / 2, 262);
    ctx.fillStyle = '#ffffff';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(`Lantern ${state.score[0]} — ${state.score[1]} Cinder · ${matchMinute(state)}'`, VIEW_W / 2, 288);
    drawButtons(ui);
  }

  function drawFulltime(state, ui) {
    ctx.fillStyle = 'rgba(6,10,22,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    panel(VIEW_W / 2 - 300, 130, 600, 520);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 36px system-ui, sans-serif';
    ctx.fillText('FULL TIME', VIEW_W / 2, 182);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    const winnerText = state.winner == null ? 'Honours even' : `${TEAMS[state.winner].name} win`;
    ctx.fillText(winnerText, VIEW_W / 2, 222);
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText(`${state.score[0]} — ${state.score[1]}`, VIEW_W / 2, 272);
    if (state.shootout) {
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillStyle = '#ffd98a';
      const a = state.shootout.kicks[0].filter(Boolean).length;
      const b = state.shootout.kicks[1].filter(Boolean).length;
      ctx.fillText(`Decided on penalties ${a} — ${b}`, VIEW_W / 2, 300);
    }
    // Stats table.
    const poss = possessionPct(state);
    const rows = [
      ['Possession', `${poss[0]}%`, `${poss[1]}%`],
      ['Shots (on target)', `${state.stats[0].shots} (${state.stats[0].onTarget})`, `${state.stats[1].shots} (${state.stats[1].onTarget})`],
      ['Passes completed', `${state.stats[0].passesDone}/${state.stats[0].passes}`, `${state.stats[1].passesDone}/${state.stats[1].passes}`],
      ['Corners', String(state.stats[0].corners), String(state.stats[1].corners)],
      ['Fouls', String(state.stats[0].fouls), String(state.stats[1].fouls)],
      ['Saves', String(state.stats[0].saves), String(state.stats[1].saves)],
    ];
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = TEAMS[0].crest;
    ctx.textAlign = 'right';
    ctx.fillText('LANTERN', VIEW_W / 2 - 90, 336);
    ctx.fillStyle = TEAMS[1].crest;
    ctx.textAlign = 'left';
    ctx.fillText('CINDER', VIEW_W / 2 + 90, 336);
    rows.forEach((r, i) => {
      const y = 364 + i * 26;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = '14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(r[0], VIEW_W / 2, y);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(r[1], VIEW_W / 2 - 90, y);
      ctx.textAlign = 'left';
      ctx.fillText(r[2], VIEW_W / 2 + 90, y);
    });
    drawButtons(ui);
  }

  function drawHelp(ui) {
    ctx.fillStyle = 'rgba(6,10,22,0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    panel(VIEW_W / 2 - 330, 110, 660, 500);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('How to Play', VIEW_W / 2 - 290, 158);
    const lines = [
      ['Move', 'WASD (Player 2: arrow keys)'],
      ['Aim', 'Mouse — the dashed line is your pass/shot lane'],
      ['Pass / tackle', 'Left click or J — on defence it lunges for the ball'],
      ['Shoot', 'Hold Right mouse or Space to charge, release to strike'],
      ['Through ball', 'E or L — leads your runner into space'],
      ['Sprint', 'Shift — drains stamina; tired legs slow down'],
      ['Switch player', 'C or Tab — jump to the next-nearest defender'],
      ['Pause / mute', 'P or Esc · M'],
      ['', ''],
      ['The laws', 'Throw-ins, corners, goal kicks, free kicks,'],
      ['', 'penalties for box fouls, offside, yellow and red cards.'],
      ['', 'Drawn at full time? Five penalties each decide it.'],
      ['', 'Shape a move: quick passes pull defenders out of position.'],
    ];
    ctx.font = '15px system-ui, sans-serif';
    lines.forEach(([k, v], i) => {
      const y = 196 + i * 27;
      ctx.fillStyle = '#ffd98a';
      ctx.fillText(k, VIEW_W / 2 - 290, y);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(v, VIEW_W / 2 - 150, y);
    });
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('Click anywhere or press Esc to close.', VIEW_W / 2 - 290, 580);
  }

  return { draw };
}
