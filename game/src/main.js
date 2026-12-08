// Boot and the one loop. The title screen runs a live CPU-vs-CPU derby
// behind the menu; starting a match swaps in human commands. Fixed 1/60 s
// steps keep the football honest on any display, and ?shot= stages a
// screenshot scene instead of running the loop.

import { DIFFICULTIES, MATCH_LENGTHS } from './config.js';
import { createMatch, resetMatch } from './state.js';
import { humanTeams, stepMatch } from './match.js';
import { createInput } from './input.js';
import { createRenderer, menuButtons } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();

const settings = { mode: 'cpu', difficulty: 'pro', lengthIdx: 0 };

function uiFor(screen, extra = {}) {
  return {
    screen,
    mode: settings.mode,
    difficultyLabel: DIFFICULTIES[settings.difficulty].label,
    lengthLabel: MATCH_LENGTHS[settings.lengthIdx].label,
    humans: [0],
    aim: { active: false, team: 0 },
    ...extra,
  };
}

function runShot(name) {
  const state = createMatch({ seed, duration: MATCH_LENGTHS[0].seconds, difficulty: 'pro', mode: 'cpu' });
  const staged = stageShot(name, state);
  const ui = uiFor(staged.screen, { aim: staged.aim, humans: [0], menuSel: 0 });
  let painted = 0;
  function paint() {
    renderer.draw(state, ui);
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = 'title';
  let state = createMatch({ seed, duration: MATCH_LENGTHS[0].seconds, difficulty: 'pro', mode: 'demo' });
  let menuSel = 3;
  let showHelp = false;
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    state = createMatch({
      seed: seed + Math.floor(Math.random() * 100000),
      duration: MATCH_LENGTHS[settings.lengthIdx].seconds,
      difficulty: settings.difficulty,
      mode: settings.mode,
    });
    screen = 'play';
    showHelp = false;
    announce(`Kickoff. Harbor Lanterns against Cinder Rovers, ${MATCH_LENGTHS[settings.lengthIdx].label}.`);
  }

  function toTitle() {
    state = createMatch({ seed, duration: MATCH_LENGTHS[0].seconds, difficulty: 'pro', mode: 'demo' });
    screen = 'title';
    menuSel = 3;
    announce('Lantern Derby. Choose a mode and start the match.');
  }

  function activate(id) {
    audio.play({ type: 'click' });
    if (id === 'mode') settings.mode = settings.mode === '2p' ? 'cpu' : '2p';
    else if (id === 'difficulty') {
      const keys = Object.keys(DIFFICULTIES);
      settings.difficulty = keys[(keys.indexOf(settings.difficulty) + 1) % keys.length];
    } else if (id === 'length') settings.lengthIdx = (settings.lengthIdx + 1) % MATCH_LENGTHS.length;
    else if (id === 'start' || id === 'rematch') startMatch();
    else if (id === 'help') showHelp = true;
    else if (id === 'resume') screen = 'play';
    else if (id === 'restart') startMatch();
    else if (id === 'quit') toTitle();
  }

  function handleMenu(menu) {
    const ui = uiFor(screen);
    const buttons = menuButtons(ui);
    if (!buttons.length) return;
    if (menu.down) menuSel = (menuSel + 1) % buttons.length;
    if (menu.up) menuSel = (menuSel + buttons.length - 1) % buttons.length;
    if (menu.left || menu.right) {
      const id = buttons[menuSel].id;
      if (id === 'mode' || id === 'difficulty' || id === 'length') activate(id);
    }
    if (menu.click) {
      if (showHelp) {
        showHelp = false;
        return;
      }
      const hit = buttons.findIndex((b) => menu.click.x >= b.x && menu.click.x <= b.x + b.w && menu.click.y >= b.y && menu.click.y <= b.y + b.h);
      if (hit >= 0) {
        menuSel = hit;
        activate(buttons[hit].id);
      }
    } else if (menu.confirm) {
      if (showHelp) showHelp = false;
      else activate(buttons[menuSel].id);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const menu = input.takeMenuInput();
    const commands = input.commands();
    if (menu.anyKey) audio.unlock();
    if (menu.mute) audio.setMuted(!audio.isMuted());
    if (showHelp && (menu.pause || menu.click)) showHelp = false;

    if (screen === 'title' || screen === 'fulltime') {
      handleMenu(menu);
    } else if (screen === 'pause') {
      if (menu.pause) screen = 'play';
      else handleMenu(menu);
    } else if (screen === 'play') {
      if (menu.pause) {
        screen = 'pause';
        menuSel = 0;
        announce('Paused.');
      }
    }

    if (screen === 'play' || screen === 'title') {
      while (accumulator >= STEP) {
        const events = stepMatch(state, STEP, screen === 'title' ? [null, null] : commands);
        for (const e of events) {
          audio.play(e);
          if (e.type === 'goal') announce(`Goal for ${e.team === 0 ? 'the Lanterns' : 'the Cinders'}. ${state.score[0]} to ${state.score[1]}.`);
          if (e.type === 'fulltime') {
            announce(`Full time. Lantern ${state.score[0]}, Cinder ${state.score[1]}.`);
            if (screen === 'play') {
              screen = 'fulltime';
              menuSel = 0;
            }
          }
        }
        accumulator -= STEP;
        if (screen !== 'play' && screen !== 'title') break;
      }
      if (screen === 'title' && state.phase === 'fulltime') resetMatch(state);
    } else {
      accumulator = 0;
    }

    audio.setExcitement(state.excitement);
    const humans = humanTeams(state);
    const aimTeam = humans[0] ?? 0;
    const ui = uiFor(screen, {
      menuSel,
      hover: menu.hover,
      showHelp,
      humans,
      aim: { active: screen === 'play' && humans.length > 0, x: menu.hover.x, y: menu.hover.y, team: aimTeam },
    });
    renderer.draw(state, ui);
    input.endFrame();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'play') {
      screen = 'pause';
      menuSel = 0;
      announce('Paused.');
    }
  });

  announce('Lantern Derby. Press Enter to start the match.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
