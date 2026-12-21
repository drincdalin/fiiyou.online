// Christmas decorations: a string of coloured lights, falling snowflakes, and snow settled on the navigation.
// On by itself in season (lib/season.js); each device can switch it off in Settings. The art is in xmas.css, under html.xmas.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { isXmas } from '../lib/season.js';
import { isPreviewDoc } from './phoneView.js';
import './xmas.css';

const KEY = 'fy:xmas';
const subs = new Set();
const read = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
let wanted = read();
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
const setWanted = (v) => {
  wanted = v;
  try { localStorage.setItem(KEY, v ? 'on' : 'off'); } catch { /* storage blocked: lasts until reload */ }
  subs.forEach((f) => f());
};
export const useXmasChoice = () => [useSyncExternalStore(subscribe, () => wanted), setWanted];

// Pixel snow: crosses, small squares and now and then a star, crisp and white.
const FLAKES = [
  ['.#.', '###', '.#.'],
  ['#'],
  ['#.#.#', '.###.', '#####', '.###.', '#.#.#'],
];
const KINDS = [0, 1, 0, 1, 1, 0, 2, 1];

function Snow() {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current, g = cv.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');
    let w = 0, h = 0, r = 1, flakes = [], raf = 0, last = 0, checked = -1e4, color = '#fff';
    const flake = (i, y) => { const kind = KINDS[i % KINDS.length]; return { i, kind, x: Math.random() * w, y, v: 16 + Math.random() * 22, p: Math.random() * 6.3, px: kind === 1 ? 3 : 2, a: kind === 1 ? .55 + Math.random() * .3 : .95 }; };
    const size = () => {
      r = devicePixelRatio || 1; w = innerWidth; h = innerHeight;
      cv.width = w * r; cv.height = h * r;
      const n = Math.max(16, Math.min(40, Math.round(w / 34)));
      flakes = Array.from({ length: n }, (_, i) => flake(i, ((i * .618) % 1) * h));   // spread evenly down the screen, no clumps
    };
    const draw = (t) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 32) return;   // about 30 frames a second is plenty for snow, and kinder to phone batteries
      const dt = Math.min(.1, (t - last) / 1000); last = t;
      if (t - checked > 2000) { checked = t; color = getComputedStyle(document.documentElement).getPropertyValue('--scheme').trim() === 'light' ? '#6f93bd' : '#fff'; }   // white snow would vanish on a light theme
      g.clearRect(0, 0, cv.width, cv.height); g.fillStyle = color;
      for (const f of flakes) {
        f.y += f.v * dt; f.p += dt * .8; f.x += Math.sin(f.p) * 10 * dt;
        if (f.y > h + 12) Object.assign(f, flake(f.i, -12));
        const cell = Math.round(f.px * r), x = Math.round(f.x * r), y = Math.round(f.y * r);
        g.globalAlpha = f.a;
        FLAKES[f.kind].forEach((row, j) => [...row].forEach((v, i) => { if (v === '#') g.fillRect(x + i * cell, y + j * cell, cell, cell); }));
      }
    };
    const start = () => { cancelAnimationFrame(raf); g.clearRect(0, 0, cv.width, cv.height); if (!still.matches) raf = requestAnimationFrame(draw); };
    size(); start();
    addEventListener('resize', size); still.addEventListener('change', start);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', size); still.removeEventListener('change', start); };
  }, []);
  return <canvas ref={ref} className="xm-snow" aria-hidden="true" />;
}

// The string of lights. One bulb per socket (eight to a 192px stretch of wire, see xmas.css), each with its own colour and rhythm picked at random once, so it
// twinkles like real lights. Colours never repeat next to each other. The rhythm is CSS (--a animation, --t seconds, --d a negative start so they begin mid-way).
const SOCKETS = [8, 28, 56, 76, 104, 124, 152, 172];
const TWINKLE = ['xm-tw1', 'xm-tw1', 'xm-tw1', 'xm-tw2', 'xm-tw3', 'xm-tw3', 'xm-tw4'];   // mostly soft fades, now and then a flicker or a blink
const pick = (list) => list[Math.floor(Math.random() * list.length)];
function makeBulbs(from, to, prev) {
  const out = []; let last = prev;
  for (let n = from; n < to; n++) {
    const c = pick(['r', 'y', 'g', 'b'].filter((x) => x !== last)); last = c;
    const a = pick(TWINKLE), t = a === 'xm-tw2' ? 4 + Math.random() * 5 : a === 'xm-tw4' ? 1.2 + Math.random() * 2.2 : 1.8 + Math.random() * 4;
    out.push({ n, c, a, t: +t.toFixed(2), d: +(-Math.random() * t).toFixed(2), left: Math.floor(n / 8) * 192 + SOCKETS[n % 8] + 3 });
  }
  return out;
}
function Lights() {
  const need = () => Math.ceil((window.innerWidth + 192) / 192) * 8;
  const [bulbs, setBulbs] = useState(() => makeBulbs(0, need(), ''));
  useEffect(() => {
    const grow = () => setBulbs((b) => (need() > b.length ? [...b, ...makeBulbs(b.length, need(), b[b.length - 1]?.c)] : b));   // a wider window adds bulbs, the old ones keep their pattern
    addEventListener('resize', grow); grow();
    return () => removeEventListener('resize', grow);
  }, []);
  return (<div className="xm-lights" aria-hidden="true"><i className="xl-base" />{bulbs.map((b) => <span key={b.n} className={`xb c${b.c}`} style={{ left: b.left, '--a': b.a, '--t': `${b.t}s`, '--d': `${b.d}s`, '--e': b.a === 'xm-tw4' ? 'steps(1)' : 'ease-in-out' }} />)}</div>);
}

export default function Xmas() {
  const [on] = useXmasChoice();
  const show = on && isXmas() && !isPreviewDoc();   // the Customizer's phone preview is an iframe: no second layer of snow in it
  useEffect(() => { document.documentElement.classList.toggle('xmas', show); }, [show]);
  return show ? <><Lights /><Snow /></> : null;
}
