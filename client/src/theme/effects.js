/**
 * Drawing of the seasonal effects on one canvas behind a sidebar's content.
 * At most 30 frames a second and 2 pixels per CSS pixel. It rests in hidden
 * tabs, and with prefers-reduced-motion it draws one still picture.
 * Loaded only while an effect plays. The same file in admin/src/theme and
 * client/src/theme.
 *
 * Every effect is a function ({ light, amount, rail }) => ({ resize, step, draw }):
 * step(seconds) moves it, draw(ctx, seconds) paints it. Sizes are in `box`:
 * { w, h, floor }, floor being the top of the profile area.
 */
const FRAME = 1000 / 30;
const MAX_RATIO = 2;
const RAIL = 90; // px: narrower than this is the icon rail
const AMOUNT = { low: 0.6, medium: 1, high: 1.6 };
const TAU = Math.PI * 2;

const between = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const many = (count, make) => Array.from({ length: Math.max(1, Math.round(count)) }, (_, i) => make(i));

function dot(ctx, x, y, radius, color, alpha) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
}

// A soft round spot, drawn once and then copied for every particle.
function softDot(color) {
  const sprite = document.createElement('canvas');
  sprite.width = 32;
  sprite.height = 32;
  const ctx = sprite.getContext('2d');
  const fill = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  fill.addColorStop(0, `rgb(${color})`);
  fill.addColorStop(0.4, `rgb(${color} / 0.7)`);
  fill.addColorStop(1, `rgb(${color} / 0)`);
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 32, 32);
  return sprite;
}

function stamp(ctx, sprite, x, y, radius, alpha) {
  ctx.globalAlpha = alpha;
  ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
}

// ── Snow ────────────────────────────────────────────────────

function snow({ light, amount }) {
  const color = light ? '71 98 130' : '255 255 255';
  const sprite = softDot(color);
  let box;
  // x and y are shares of the width and of the way down to the floor.
  const flakes = many(25 * amount, () => ({
    x: Math.random(), y: Math.random(), size: between(1.6, 4.4), speed: between(11, 27), drift: between(4, 11), phase: between(0, TAU), alpha: between(0.3, light ? 0.6 : 0.7),
  }));
  return {
    resize: (next) => { box = next; },
    step(dt) {
      for (const flake of flakes) {
        flake.y += (flake.speed * dt) / box.floor;
        if (flake.y > 1) Object.assign(flake, { y: -0.02, x: Math.random() });
      }
    },
    draw(ctx, t) {
      for (const f of flakes) stamp(ctx, sprite, f.x * box.w + Math.sin(t * 0.6 + f.phase) * f.drift, f.y * box.floor, f.size, f.alpha);
      // The settled layer, in soft uneven drifts.
      ctx.globalAlpha = light ? 0.3 : 0.55;
      ctx.fillStyle = `rgb(${color})`;
      ctx.beginPath();
      ctx.moveTo(0, box.floor);
      for (let x = 0; x <= box.w + 6; x += 6) ctx.lineTo(x, box.floor - 3.5 - Math.sin(x / 23) * 1.6 - Math.sin(x / 9 + 2) * 0.8);
      ctx.lineTo(box.w, box.floor);
      ctx.fill();
    },
  };
}

// ── Fireworks ───────────────────────────────────────────────

function fireworks({ light, amount, rail }) {
  const colors = light ? ['#b45309', '#be123c', '#0f766e', '#6d28d9'] : ['#fde68a', '#fda4af', '#99f6e4', '#ddd6fe'];
  const LIFE = 1.7;
  let box;
  let bursts = [];
  let wait = 0.4;
  const burst = (age = 0) => {
    const reach = rail ? 15 : between(26, 42);
    const color = pick(colors);
    const count = Math.round((rail ? 9 : 18) * Math.sqrt(amount));
    return {
      x: between(0.18, 0.82), y: between(0.1, 0.72), age, color,
      sparks: many(count, (i) => ({ angle: (i / count) * TAU + between(-0.12, 0.12), reach: reach * between(0.7, 1) })),
    };
  };
  return {
    resize: (next) => { box = next; },
    step(dt) {
      bursts.forEach((b) => { b.age += dt; });
      bursts = bursts.filter((b) => b.age < LIFE);
      wait -= dt;
      if (wait > 0) return;
      bursts.push(burst());
      wait = between(2.4, 4) / amount;
    },
    still() { bursts = many(rail ? 1 : 3, () => burst(LIFE * 0.4)); },
    draw(ctx) {
      ctx.lineCap = 'round';
      for (const b of bursts) {
        const part = b.age / LIFE;
        const out = 1 - (1 - part) ** 3;
        // Fades in and out, so nothing flashes.
        const alpha = Math.min(1, part * 8) * (1 - part) * 0.75;
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        for (const s of b.sparks) {
          const at = (share) => [b.x * box.w + Math.cos(s.angle) * s.reach * share, b.y * box.floor + Math.sin(s.angle) * s.reach * share + 14 * part * part];
          ctx.moveTo(...at(Math.max(0, out - 0.16)));
          ctx.lineTo(...at(out));
        }
        ctx.stroke();
      }
    },
  };
}

// ── Pongal: sun and kolam ───────────────────────────────────

function pongal({ light, amount, rail }) {
  const sun = light ? '#c2410c' : '#fcd34d';
  const line = light ? '#9f1239' : '#ffffff';
  let box;
  return {
    resize: (next) => { box = next; },
    step() {},
    draw(ctx, t) {
      const strength = 0.75 + amount * 0.25;
      const r = rail ? 10 : 20;
      const x = rail ? box.w / 2 : box.w - 36;
      const y = rail ? 82 : 100;
      dot(ctx, x, y, r * 2.1, sun, 0.07 * strength);
      dot(ctx, x, y, r, sun, 0.3 * strength);
      ctx.strokeStyle = sun;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.32 * strength;
      ctx.beginPath();
      for (let i = 0; i < 12; i += 1) {
        const angle = (i / 12) * TAU + t * 0.08;
        const end = r * (i % 2 ? 1.55 : 1.8) + Math.sin(t * 0.9 + i) * 1.2;
        ctx.moveTo(x + Math.cos(angle) * r * 1.28, y + Math.sin(angle) * r * 1.28);
        ctx.lineTo(x + Math.cos(angle) * end, y + Math.sin(angle) * end);
      }
      ctx.stroke();

      // A dot kolam standing on the floor; its line is drawn once, slowly.
      const size = Math.min(box.w * 0.36, 74);
      const cx = box.w / 2;
      const cy = box.floor - size - 10;
      const drawn = Math.min(1, t / 6);
      ctx.strokeStyle = line;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.24 * strength;
      for (const [petals, scale] of [[8, 1], [4, 0.58]]) {
        ctx.beginPath();
        const steps = Math.round(240 * drawn);
        for (let i = 0; i <= steps; i += 1) {
          const angle = (i / 240) * TAU;
          const radius = size * scale * (0.66 + 0.34 * Math.cos(angle * petals));
          ctx.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
        }
        ctx.stroke();
      }
      for (let i = 0; i < 8; i += 1) {
        const angle = ((i + 0.5) / 8) * TAU;
        dot(ctx, cx + Math.cos(angle) * size * 0.72, cy + Math.sin(angle) * size * 0.72, 1.8, sun, 0.55 * drawn);
      }
      dot(ctx, cx, cy, 2.2, sun, 0.55 * drawn);
    },
  };
}

// ── Tricolour ribbons ───────────────────────────────────────

function tricolour({ light, amount, rail }) {
  const colors = light ? ['#ea580c', '#94a3b8', '#15803d'] : ['#fb923c', '#ffffff', '#4ade80'];
  let box;
  const specks = many((rail ? 4 : 12) * amount, (i) => ({ x: Math.random(), y: Math.random(), color: colors[i % 3], speed: between(5, 12), size: between(1.1, 2.1), phase: between(0, TAU) }));
  return {
    resize: (next) => { box = next; },
    step(dt) {
      for (const s of specks) {
        s.y -= (s.speed * dt) / box.floor;
        if (s.y < 0) Object.assign(s, { y: 1, x: Math.random() });
      }
    },
    draw(ctx, t) {
      const band = rail ? 7 : 13;
      const wave = (x, row) => box.floor - 20 - (2 - row) * band - Math.sin(x / 42 + t * 0.7) * (rail ? 3 : 7) - Math.sin(x / 19 + t * 0.45) * 2;
      colors.forEach((color, row) => {
        ctx.globalAlpha = 0.24 + amount * 0.05;
        ctx.fillStyle = color;
        ctx.beginPath();
        for (let x = 0; x <= box.w + 8; x += 8) ctx.lineTo(x, wave(x, row) - band);
        for (let x = box.w + 8; x >= 0; x -= 8) ctx.lineTo(x, wave(x, row));
        ctx.fill();
      });
      for (const s of specks) dot(ctx, s.x * box.w + Math.sin(t * 0.5 + s.phase) * 5, s.y * (box.floor - 60), s.size, s.color, 0.45 * Math.sin(s.y * Math.PI));
    },
  };
}

// ── Moon, stars and lanterns ────────────────────────────────

function moon({ light, amount, rail }) {
  const gold = light ? '#a16207' : '#fde68a';
  const star = light ? '#475569' : '#ffffff';
  let box;
  const stars = many((rail ? 6 : 18) * amount, () => ({ x: Math.random(), y: between(0.08, 0.95), size: between(0.7, 1.5), phase: between(0, TAU) }));
  const lanterns = (rail ? [[0.5, 0.42]] : [[0.72, 0.36], [0.9, 0.52], [0.54, 0.62]]).map(([x, drop], i) => ({ x, drop, phase: i * 1.7 }));
  return {
    resize: (next) => { box = next; },
    step() {},
    draw(ctx, t) {
      for (const s of stars) dot(ctx, s.x * box.w, s.y * box.floor, s.size, star, 0.28 + 0.16 * Math.sin(t * 0.7 + s.phase));
      const r = rail ? 11 : 20;
      const x = rail ? box.w / 2 : box.w - 38;
      const y = rail ? 82 : 100;
      dot(ctx, x, y, r * 1.9, gold, 0.06);
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.arc(x, y, r, 0.22 * Math.PI, 1.42 * Math.PI);
      ctx.arc(x + r * 0.42, y - r * 0.2, r * 0.8, 1.3 * Math.PI, 0.34 * Math.PI, true);
      ctx.fill();
      for (const l of lanterns) {
        const length = l.drop * box.floor;
        const size = rail ? 5 : 8;
        ctx.save();
        ctx.translate(l.x * box.w, 0);
        ctx.rotate(Math.sin(t * 0.6 + l.phase) * 0.022);
        ctx.globalAlpha = 0.2;
        ctx.strokeStyle = gold;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, rail ? 100 : 60);
        ctx.lineTo(0, length);
        ctx.stroke();
        dot(ctx, 0, length + size * 1.3, size * 2.2, gold, 0.07 + 0.02 * Math.sin(t + l.phase));
        ctx.globalAlpha = 0.4;
        ctx.fillStyle = gold;
        ctx.beginPath();
        ctx.moveTo(0, length);
        ctx.lineTo(size, length + size * 0.8);
        ctx.lineTo(size * 0.7, length + size * 2.2);
        ctx.lineTo(-size * 0.7, length + size * 2.2);
        ctx.lineTo(-size, length + size * 0.8);
        ctx.fill();
        ctx.restore();
      }
    },
  };
}

// ── Diyas and sparks ────────────────────────────────────────

function diya({ light, amount, rail }) {
  const clay = light ? '#9a3412' : '#fdba74';
  const flame = light ? '#ea580c' : '#fde047';
  const sprite = softDot(light ? '194 65 12' : '253 224 71');
  let box;
  const lamps = rail ? [0.5] : [0.2, 0.5, 0.8];
  const fresh = (rise = 0) => ({ x: pick(lamps), rise, speed: between(16, 34), sway: between(3, 10), phase: between(0, TAU), size: between(1.3, 2.7), top: between(90, 230) });
  const sparks = many((rail ? 5 : 18) * amount, () => fresh(between(0, 160)));
  return {
    resize: (next) => { box = next; },
    step(dt) {
      for (const s of sparks) {
        s.rise += s.speed * dt;
        if (s.rise > s.top) Object.assign(s, fresh());
      }
    },
    draw(ctx, t) {
      const size = rail ? 8 : 12;
      for (const s of sparks) stamp(ctx, sprite, s.x * box.w + Math.sin(t * 1.1 + s.phase) * s.sway, box.floor - size * 1.7 - s.rise, s.size, 0.75 * (1 - s.rise / s.top));
      lamps.forEach((share, i) => {
        const x = share * box.w;
        const y = box.floor - size * 0.85;
        const tall = size * (1.05 + 0.08 * Math.sin(t * 3 + i * 2));
        stamp(ctx, sprite, x, y - size * 0.6, size * 2, 0.16);
        ctx.globalAlpha = 0.75;
        ctx.fillStyle = flame;
        ctx.beginPath();
        ctx.moveTo(x, y - tall);
        ctx.quadraticCurveTo(x + size * 0.45, y - size * 0.25, x, y);
        ctx.quadraticCurveTo(x - size * 0.45, y - size * 0.25, x, y - tall);
        ctx.fill();
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = clay;
        ctx.beginPath();
        ctx.moveTo(x - size, y);
        ctx.quadraticCurveTo(x, y + size * 1.5, x + size, y);
        ctx.quadraticCurveTo(x, y + size * 0.4, x - size, y);
        ctx.fill();
      });
    },
  };
}

const EFFECTS = { snow, fireworks, pongal, tricolour, moon, diya };

/** Plays `effect` on `canvas` until the returned function is called. */
export function startEffect(canvas, { effect, intensity, light }) {
  const ctx = canvas.getContext('2d');
  if (!ctx || !EFFECTS[effect]) return () => {};
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  let scene = null;
  let rail = null;
  let box = null;
  let request = 0;
  let last = 0;
  let time = 0;
  let stopped = false;

  const paint = () => {
    ctx.clearRect(0, 0, box.w, box.h);
    scene.draw(ctx, time);
    ctx.globalAlpha = 1;
  };

  // One still picture, as if the effect had been playing for a while.
  const paintStill = () => {
    time = 7;
    if (scene.still) scene.still();
    paint();
  };

  function measure() {
    const area = canvas.getBoundingClientRect();
    if (!area.width || !area.height) { box = null; return; }
    const footer = canvas.parentElement?.querySelector('[data-sidebar="footer"], [data-effect-floor]');
    const floor = footer ? footer.getBoundingClientRect().top - area.top : area.height;
    box = { w: area.width, h: area.height, floor: Math.max(40, floor) };
    const ratio = Math.min(MAX_RATIO, window.devicePixelRatio || 1);
    const [width, height] = [Math.round(box.w * ratio), Math.round(box.h * ratio)];
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // The icon rail gets its own, smaller scene.
    if (!scene || rail !== box.w < RAIL) {
      rail = box.w < RAIL;
      scene = EFFECTS[effect]({ light, rail, amount: AMOUNT[intensity] * (rail ? 0.4 : 1) });
    }
    scene.resize(box);
  }

  function frame(now) {
    request = requestAnimationFrame(frame);
    if (now - last < FRAME - 4) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!box) return;
    time += dt;
    try {
      scene.step(dt);
      paint();
    } catch {
      stop(); // decoration only: never an error on the page
    }
  }

  function play() {
    cancelAnimationFrame(request);
    request = 0;
    if (stopped || !box) return;
    if (calm.matches) { paintStill(); return; }
    if (document.hidden) return;
    last = performance.now();
    request = requestAnimationFrame(frame);
  }

  const resized = new ResizeObserver(() => {
    const had = Boolean(box);
    measure();
    if (!box) { cancelAnimationFrame(request); request = 0; return; }
    if (!had || calm.matches) play();
    else paint(); // a new size clears the canvas
  });

  function stop() {
    stopped = true;
    cancelAnimationFrame(request);
    resized.disconnect();
    document.removeEventListener('visibilitychange', play);
    calm.removeEventListener('change', play);
    canvas.width = 0; // frees the picture's memory
  }

  resized.observe(canvas);
  document.addEventListener('visibilitychange', play);
  calm.addEventListener('change', play);
  return stop;
}
