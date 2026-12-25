import type { Train } from "./trains";

/**
 * The network as an instrument. Each line has a register on one pentatonic scale, so any set of trains
 * arriving together is in tune. Notes are placed left to right as they are on the map.
 */
const REGISTER: Record<string, number> = { NSL: 0, EWL: 2, CGL: 5, NEL: 4, CCL: 7, DTL: 3, TEL: 1, BPL: 9, SKL: 10, PGL: 11 };
const SCALE = [0, 2, 4, 7, 9];

export function makeChimes() {
  const ctx = new AudioContext();
  const out = ctx.createGain(); out.gain.value = 0.5;
  const echo = ctx.createDelay(1); echo.delayTime.value = 0.33;
  const back = ctx.createGain(); back.gain.value = 0.28;
  const soft = ctx.createBiquadFilter(); soft.type = "lowpass"; soft.frequency.value = 2400;
  out.connect(ctx.destination); out.connect(echo); echo.connect(soft); soft.connect(back); back.connect(echo); soft.connect(ctx.destination);
  let recent: number[] = [];
  return {
    ring(t: Train, pan: number) {
      void ctx.resume();
      const now = ctx.currentTime;
      recent = recent.filter((x) => now - x < 1);
      if (recent.length > 7) return;
      recent.push(now);
      let h = 0; for (const c of t.to) h = (h * 33 + c.charCodeAt(0)) % 5;
      const step = (REGISTER[t.line] ?? 6) + h, midi = 45 + 12 * Math.floor(step / 5) + SCALE[step % 5];
      const f = 440 * 2 ** ((midi - 69) / 12), g = ctx.createGain(), p = ctx.createStereoPanner();
      p.pan.value = pan; g.connect(p); p.connect(out);
      g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.13, now + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
      for (const [mult, level] of [[1, 1], [2.01, 0.35], [3.98, 0.12]]) {
        const o = ctx.createOscillator(), l = ctx.createGain(); o.frequency.value = f * mult; l.gain.value = level; o.connect(l); l.connect(g); o.start(now); o.stop(now + 1.7);
      }
    },
  };
}
