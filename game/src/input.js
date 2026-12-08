// Hands on the game: Player 1 moves with WASD and aims with the mouse —
// click to pass, hold to charge a shot — while Player 2 takes the arrow
// keys and the , . / cluster. Every frame this file hands match.js one
// command object per human team; menus read clicks through the same door.

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const mouse = { x: 640, y: 360, down: false, rightDown: false, clicked: false, released: false, moved: false };
  let shootWasHeld = [false, false];

  function toLogical(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * 1280,
      y: ((e.clientY - r.top) / r.height) * 720,
    };
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousemove', (e) => {
    const p = toLogical(e);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.moved = true;
  });
  canvas.addEventListener('mousedown', (e) => {
    const p = toLogical(e);
    mouse.x = p.x;
    mouse.y = p.y;
    if (e.button === 0) {
      mouse.down = true;
      mouse.clicked = true;
    }
    if (e.button === 2) mouse.rightDown = true;
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) {
      mouse.down = false;
      mouse.released = true;
    }
    if (e.button === 2) mouse.rightDown = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function axis(codes) {
    let x = 0;
    let y = 0;
    if (codes.left.some((c) => keys.has(c))) x -= 1;
    if (codes.right.some((c) => keys.has(c))) x += 1;
    if (codes.up.some((c) => keys.has(c))) y -= 1;
    if (codes.down.some((c) => keys.has(c))) y += 1;
    const m = Math.sqrt(x * x + y * y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    return { x, y };
  }

  function commandFor(team) {
    if (team === 0) {
      const a = axis({ left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'] });
      const shootHeld = mouse.rightDown || keys.has('Space') || keys.has('KeyK');
      const cmd = {
        moveX: a.x,
        moveY: a.y,
        sprint: keys.has('ShiftLeft'),
        pass: pressed.has('KeyJ') || mouse.clicked,
        through: pressed.has('KeyL') || pressed.has('KeyE') || pressed.has('KeyQ'),
        tackle: pressed.has('KeyJ') || mouse.clicked,
        slide: pressed.has('KeyK') || pressed.has('KeyF'),
        shootHeld,
        shootReleased: shootWasHeld[0] && !shootHeld,
        switchPlayer: pressed.has('Tab') || pressed.has('KeyC'),
        aimX: mouse.x,
        aimY: mouse.y,
        aimActive: mouse.moved,
        skip: pressed.has('Space') || mouse.clicked,
      };
      shootWasHeld[0] = shootHeld;
      return cmd;
    }
    const a = axis({ left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'] });
    const shootHeld = keys.has('Period');
    const cmd = {
      moveX: a.x,
      moveY: a.y,
      sprint: keys.has('ShiftRight'),
      pass: pressed.has('Comma'),
      through: pressed.has('Slash'),
      tackle: pressed.has('Comma'),
      slide: pressed.has('Period'),
      shootHeld,
      shootReleased: shootWasHeld[1] && !shootHeld,
      switchPlayer: pressed.has('Enter') || pressed.has('Numpad0'),
      aimX: 0,
      aimY: 0,
      aimActive: false,
      skip: pressed.has('Period'),
    };
    shootWasHeld[1] = shootHeld;
    return cmd;
  }

  return {
    commands() {
      return [commandFor(0), commandFor(1)];
    },
    takeMenuInput() {
      const out = {
        click: mouse.clicked ? { x: mouse.x, y: mouse.y } : null,
        hover: { x: mouse.x, y: mouse.y },
        up: pressed.has('ArrowUp') || pressed.has('KeyW'),
        down: pressed.has('ArrowDown') || pressed.has('KeyS'),
        left: pressed.has('ArrowLeft') || pressed.has('KeyA'),
        right: pressed.has('ArrowRight') || pressed.has('KeyD'),
        confirm: pressed.has('Enter') || pressed.has('Space'),
        pause: pressed.has('KeyP') || pressed.has('Escape'),
        mute: pressed.has('KeyM'),
        anyKey: pressed.size > 0 || mouse.clicked,
      };
      return out;
    },
    endFrame() {
      pressed.clear();
      mouse.clicked = false;
      mouse.released = false;
    },
    mousePos: () => ({ x: mouse.x, y: mouse.y }),
  };
}
