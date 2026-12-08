// Sound, synthesized live with WebAudio: boot on ball, the referee's
// whistle, a crowd that swells as an attack builds and roars when the
// ball crosses the line. No audio files — every noise is made here.

export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      startCrowd();
      return true;
    } catch {
      return false;
    }
  }

  function startCrowd() {
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 0.5;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.05;
    src.connect(band).connect(crowdGain).connect(master);
    src.start();
  }

  function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
    if (!ensure() || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noiseBurst(dur, vol, freq, delay = 0) {
    if (!ensure() || muted) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(master);
    src.start(t0);
  }

  return {
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.5;
    },
    isMuted: () => muted,
    setExcitement(v) {
      if (crowdGain && !muted) crowdGain.gain.setTargetAtTime(0.03 + v * 0.16, ctx.currentTime, 0.25);
    },
    play(event) {
      if (!ensure() || muted) return;
      switch (event.type) {
        case 'pass':
          tone(190, 0.07, 'sine', 0.12, 90);
          break;
        case 'cross':
          tone(230, 0.09, 'sine', 0.14, 110);
          break;
        case 'shoot':
          tone(150, 0.14, 'sine', 0.3, 55);
          noiseBurst(0.08, 0.12, 500);
          break;
        case 'header':
          tone(210, 0.08, 'sine', 0.16, 120);
          break;
        case 'tackle':
          noiseBurst(0.09, 0.14, 320);
          break;
        case 'block':
          tone(120, 0.09, 'triangle', 0.16, 70);
          break;
        case 'post':
          tone(1240, 0.5, 'triangle', 0.16, 900);
          tone(1860, 0.3, 'sine', 0.07, 1500);
          break;
        case 'save':
          tone(300, 0.1, 'triangle', 0.14, 180);
          noiseBurst(0.25, 0.1, 1100, 0.05);
          break;
        case 'goal':
          noiseBurst(1.6, 0.3, 1000);
          tone(523, 0.5, 'triangle', 0.12, null, 0.05);
          tone(659, 0.6, 'triangle', 0.12, null, 0.14);
          tone(784, 0.9, 'triangle', 0.14, null, 0.24);
          break;
        case 'whistle': {
          const n = event.full ? 3 : event.half ? 2 : 1;
          for (let i = 0; i < n; i++) {
            tone(2350, 0.16, 'square', 0.05, 2250, i * 0.22);
          }
          break;
        }
        case 'foul':
        case 'offside':
          tone(2350, 0.22, 'square', 0.05, 2200);
          break;
        case 'click':
          tone(700, 0.05, 'triangle', 0.1, 500);
          break;
        default:
          break;
      }
    },
  };
}
