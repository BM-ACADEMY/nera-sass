/**
 * Drawing of the seasonal effects on one canvas behind a sidebar's content.
 * At most 30 frames a second and 2 pixels per CSS pixel. It rests in hidden
 * tabs, and with prefers-reduced-motion it draws one still picture.
 * Loaded only while an effect plays. The same file in admin/src/theme and
 * client/src/theme.
 *
 * Every effect is a function ({ light, amount, rail }) => ({ resize, step, draw }):
 * step(seconds) moves it, draw(ctx, seconds) paints it. Sizes are in `box`:
 * { w, h, floor, ratio }, floor being the top of the profile area and ratio the
 * canvas pixels per CSS pixel.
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

// Smooth random noise from 0 to 1 along one axis; `seed` picks the curve.
function hash(n, seed) {
  let h = Math.imul(n ^ seed, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
function noise(x, seed) {
  const n = Math.floor(x);
  const f = x - n;
  return hash(n, seed) + (hash(n + 1, seed) - hash(n, seed)) * f * f * (3 - 2 * f);
}
function noise2(x, y, seed) {
  const row = Math.floor(y);
  const f = y - row;
  const above = noise(x, seed + row * 7919);
  return above + (noise(x, seed + (row + 1) * 7919) - above) * f * f * (3 - 2 * f);
}
const ease = (x) => { const f = Math.min(1, Math.max(0, x)); return f * f * (3 - 2 * f); };
const newSeed = () => Math.floor(Math.random() * 1e9);

function flakeSprite(size, blur, color, paint) {
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const ctx = sprite.getContext('2d');
  ctx.translate(size / 2, size / 2);
  ctx.fillStyle = `rgb(${color})`;
  ctx.strokeStyle = `rgb(${color})`;
  ctx.shadowColor = `rgb(${color})`;
  ctx.shadowBlur = blur;
  paint(ctx, size / 2);
  return sprite;
}

// A soft, irregular clump of ice.
const clump = (color) => flakeSprite(40, 0, color, (ctx, r) => {
  for (let i = 0; i < 9; i += 1) {
    const size = r * between(0.28, 0.6);
    const away = i ? between(0.1, 1) * (r - size) : 0;
    const angle = between(0, TAU);
    ctx.save();
    ctx.translate(Math.cos(angle) * away, Math.sin(angle) * away);
    const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, size);
    fill.addColorStop(0, `rgb(${color} / 0.8)`);
    fill.addColorStop(0.45, `rgb(${color} / 0.45)`);
    fill.addColorStop(1, `rgb(${color} / 0)`);
    ctx.fillStyle = fill;
    ctx.fillRect(-size, -size, size * 2, size * 2);
    ctx.restore();
  }
});

// A six-armed crystal, slightly out of focus.
const crystal = (color, twigs) => flakeSprite(26, 3, color, (ctx, r) => {
  const arm = r * 0.78;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i += 1) {
    ctx.rotate(TAU / 6);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -arm);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const [at, length] of twigs) {
      ctx.moveTo(-length * arm * 0.85, -(at + length * 0.6) * arm);
      ctx.lineTo(0, -at * arm);
      ctx.lineTo(length * arm * 0.85, -(at + length * 0.6) * arm);
    }
    ctx.stroke();
  }
});

// Far, middle and near flakes. `wind`: how much of it moves them.
const DEPTHS = [
  { count: 42, size: [0.9, 1.7], speed: [8, 14], sway: [1.5, 4], alpha: [0.3, 0.5], wind: 0.35, turn: 0.4 },
  { count: 17, size: [2, 3.6], speed: [16, 26], sway: [4, 10], alpha: [0.5, 0.75], wind: 1, turn: 0.7 },
  { count: 5, size: [4.6, 7.2], speed: [30, 43], sway: [8, 17], alpha: [0.34, 0.52], wind: 1.8, turn: 0.45 },
];
const RAIL_SHARE = 0.3; // of the flakes, on the icon rail
const GROW_SECONDS = 60;
const REDRAW_SECONDS = 0.2; // the bank is not drawn more often than this
const ABOVE = 30; // px of the bank's canvas above the edge it lies on
const BELOW = 9; // and below it: its lower edge and its shadow
const RIDGE = 2.5; // px the drift at the back stands higher
// Colours of the bank, lit and in the shade: white snow cannot be seen on a
// light sidebar, so there it is cool blue-grey with a clear edge.
const DARK_SIDE = { lit: [253, 254, 255], shade: [158, 181, 207], edge: [255, 255, 255], outline: 0.2, shadow: [0, 18, 28], strength: 0.4, flake: '255 255 255' };
const LIGHT_SIDE = { lit: [226, 236, 247], shade: [139, 163, 192], edge: [116, 143, 177], outline: 0.95, shadow: [52, 74, 104], strength: 0.3, flake: '104 131 165' };

/**
 * Snow that falls in three depths and settles on the profile area. The bank is
 * one height for every pixel of width: smooth noise that grows for a minute,
 * plus the small mounds landing flakes leave, which slide down again. It is
 * shaded pixel by pixel on its own canvas, only when it changed. The same scene
 * plays in the open sidebar and on the rail, so folding keeps the bank.
 * `grown`: how much of the bank is there at the start.
 */
function snow({ light, level, grown }) {
  const look = light ? LIGHT_SIDE : DARK_SIDE;
  const clumps = many(4, () => clump(look.flake));
  const crystals = [[[0.32, 0.3], [0.6, 0.26]], [[0.5, 0.42]]].map((twigs) => crystal(look.flake, twigs));
  const glint = softDot('255 255 255');
  const seed = newSeed();
  const flakes = DEPTHS.flatMap((depth, near) => many(depth.count * level, (i) => ({
    depth, near, order: i / (depth.count * level), sprite: null, x: Math.random(), y: Math.random(),
    size: 0, speed: 0, alpha: 0, sway: 0, pace: 0, phase: 0, angle: 0, turn: 0,
  })));
  const renew = (flake) => {
    const { depth } = flake;
    flake.sprite = pick(flake.near === 2 && Math.random() < 0.7 ? crystals : clumps);
    flake.size = between(depth.size[0], depth.size[1]);
    flake.speed = between(depth.speed[0], depth.speed[1]);
    flake.alpha = between(depth.alpha[0], depth.alpha[1]);
    flake.sway = between(depth.sway[0], depth.sway[1]);
    flake.pace = between(0.35, 0.95);
    flake.phase = between(0, TAU);
    flake.angle = between(0, TAU);
    flake.turn = between(-1, 1) * depth.turn;
  };
  flakes.forEach(renew);
  const glints = many(5, (i) => ({ x: Math.random(), deep: 0.5, age: -i * 1.7 - 1, life: 2.6 }));

  const bank = document.createElement('canvas');
  const paper = bank.getContext('2d');
  let box = { w: 0, floor: 0 };
  let rail = false;
  let share = 1;
  let picture = null; // the bank's pixels
  let grain = null; // soft lumps and tiny grains, one value for each pixel
  let full = new Float32Array(1); // the height each place grows to
  let back = full; // the drift behind
  let under = full; // how far the lower edge hangs over the border
  let mounds = full; // what landed flakes added
  let progress = Math.max(0, grown);
  let clock = 0;
  let wind = 0;
  let stale = true;
  let sinceDrawn = 0;

  // From a thin layer to the whole bank.
  const thickness = () => 0.14 + 0.86 * (1 - (1 - progress) ** 1.6);
  const heightAt = (i) => full[i] * thickness() + mounds[i];

  function shape(width) {
    const before = mounds;
    [full, back, under, mounds] = many(4, () => new Float32Array(width + 1));
    const small = rail ? 0.5 : 1; // px between features, and their height
    const curve = (x, salt) => noise(x / (47 * small), seed + salt) * 0.58 + noise(x / (21 * small), seed + salt + 1) * 0.32 + noise(x / (9 * small), seed + salt + 2) * 0.1;
    // The last value: px between 11 and the highest place, the back drift's ridge included.
    // Crumbs of snow: the fine, broken edge.
    const crumb = (x, salt) => (noise(x / 3.1, seed + salt) - 0.5) * 1.2 + (noise(x / 1.4, seed + salt + 1) - 0.5) * 0.7;
    for (const [list, salt, room] of [[full, 0, 7], [back, 10, 7 - RIDGE]]) {
      let low = 1;
      let high = 0;
      for (let i = 0; i <= width; i += 1) {
        list[i] = curve(i, salt);
        low = Math.min(low, list[i]);
        high = Math.max(high, list[i]);
      }
      for (let i = 0; i <= width; i += 1) {
        const drift = (list[i] - low) / Math.max(0.05, high - low);
        // Blown up against both sides.
        const side = Math.exp(-((i / (26 * small)) ** 2)) * (4 + 4 * hash(1, seed)) + Math.exp(-(((width - i) / (34 * small)) ** 2)) * (4 + 4 * hash(2, seed));
        // Rounded off near the top, never cut flat.
        const px = 5 + 9 * drift ** 1.25 + side;
        list[i] = (px < 11 ? px : 11 + room * Math.tanh((px - 11) / room)) * small * (0.55 + 0.45 * level) + crumb(i, salt + 3) * small;
      }
    }
    for (let i = 0; i <= width; i += 1) {
      under[i] = (0.7 + 3 * (noise(i / 17, seed + 20) * 0.65 + noise(i / 6, seed + 21) * 0.35) ** 1.6 + crumb(i, 22) * 0.8) * (rail ? 0.7 : 1);
      mounds[i] = before[Math.round((i / width) * (before.length - 1))];
    }
  }

  function texture(ratio, width, height) {
    grain = new Float32Array(width * height);
    for (let y = 0, at = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1, at += 1) {
        const [px, py] = [x / ratio, y / ratio];
        const speck = hash(at, seed);
        grain[at] = (noise2(px / 15, py / 5, seed + 30) - 0.5) * 0.42 + (noise2(px / 2.6, py / 1.7, seed + 40) - 0.5) * 0.3 + (speck - 0.5) * 0.09 - (speck > 0.985 ? 0.16 : 0);
      }
    }
  }

  function drawBank() {
    const { ratio } = box;
    const { width, height, data } = picture;
    const edge = ABOVE * ratio;
    const grownTo = thickness();
    for (let x = 0; x < width; x += 1) {
      const i = Math.min(full.length - 2, Math.floor(x / ratio));
      const f = x / ratio - i;
      const top = heightAt(i) + (heightAt(i + 1) - heightAt(i)) * f;
      // Light from the upper left: sides that face away from it are darker.
      const slope = heightAt(Math.min(full.length - 1, i + 3)) - heightAt(Math.max(0, i - 3));
      const facing = Math.max(-0.16, Math.min(0.26, -slope * 0.055));
      const behind = Math.max(top, (back[i] + (back[i + 1] - back[i]) * f + RIDGE * (rail ? 0.5 : 1)) * grownTo);
      const hang = (under[i] + (under[i + 1] - under[i]) * f) * Math.min(1, 0.4 + grownTo);
      const surface = edge - top * ratio;
      const ridge = edge - behind * ratio;
      const bottom = edge + hang * ratio;
      const thick = (top + hang) * ratio;
      for (let y = 0; y < height; y += 1) {
        const at = (y * width + x) * 4;
        const snowy = Math.min(1, Math.max(0, y + 1 - ridge)) * Math.min(1, Math.max(0, bottom - y));
        const below = (y - bottom) / ratio;
        const shadow = y > edge && below < 6 ? look.strength * (1 - Math.max(0, below) / 6) ** 2 : 0;
        const alpha = snowy + shadow * (1 - snowy);
        data[at + 3] = alpha * 255;
        if (!alpha) continue;
        const front = Math.min(1, Math.max(0, y + 1 - surface));
        const deep = (y - surface) / thick;
        const lip = Math.max(0, 1 - (bottom - y) / ratio / 2.2);
        let dark = 0.02 + 0.62 * ease(deep * 1.05 - 0.12) + 0.22 * lip + facing * (1 - deep * 0.5) + grain[at / 4] * (0.45 + deep);
        dark = Math.min(1, Math.max(0, dark)) * front + (0.5 + grain[at / 4] * 0.5) * (1 - front);
        // A thin bright line along the top; on a light sidebar the outline is drawn too.
        const bright = 0.9 * front * Math.max(0, 1 - Math.abs(y - surface) / ratio / 1.3);
        const outline = look.outline * Math.max(0, 1 - (y - ridge) / ratio / 1.4);
        for (let c = 0; c < 3; c += 1) {
          let value = look.lit[c] + (look.shade[c] - look.lit[c]) * dark;
          value += (255 - value) * bright;
          value += (look.edge[c] - value) * outline;
          data[at + c] = (value * snowy + look.shadow[c] * shadow * (1 - snowy)) / alpha;
        }
      }
    }
    paper.putImageData(picture, 0, 0);
    stale = false;
    sinceDrawn = 0;
  }

  // A flake melts into the bank and leaves a small mound.
  function land(flake, x) {
    const reach = 2 + flake.size * 1.3;
    const from = Math.max(0, Math.ceil(x - reach * 2));
    const to = Math.min(mounds.length - 1, Math.floor(x + reach * 2));
    for (let i = from; i <= to; i += 1) mounds[i] = Math.min(2.5, mounds[i] + flake.size * 0.2 * Math.exp(-(((i - x) / reach) ** 2)));
    stale = true;
  }

  // Mounds slide down to the sides and sink into the bank.
  function settle(dt) {
    const slide = Math.min(0.45, dt * 1.2);
    const keep = 1 - dt * 0.09;
    let left = mounds[0];
    for (let i = 0; i < mounds.length; i += 1) {
      const here = mounds[i];
      const right = i + 1 < mounds.length ? mounds[i + 1] : here;
      mounds[i] = (here + slide * (left - 2 * here + right)) * keep;
      left = here;
    }
  }

  const swayOf = (f) => Math.sin(clock * f.pace + f.phase) * f.sway + Math.sin(clock * f.pace * 1.73 + f.phase * 2.1) * f.sway * 0.45;

  return {
    keeps: true, // one scene for the open sidebar and the rail
    resize(next) {
      const wide = Math.max(1, Math.round(next.w));
      const same = next.ratio === box.ratio && wide === full.length - 1;
      box = next;
      if (same) return;
      rail = box.w < RAIL;
      share = rail ? RAIL_SHARE : 1;
      shape(wide);
      bank.width = Math.ceil(box.w * box.ratio);
      bank.height = Math.round((ABOVE + BELOW) * box.ratio);
      picture = paper.createImageData(bank.width, bank.height);
      texture(box.ratio, bank.width, bank.height);
      drawBank();
    },
    step(dt) {
      clock += dt;
      sinceDrawn += dt;
      if (progress < 1) {
        progress = Math.min(1, progress + dt / GROW_SECONDS);
        stale = true;
      }
      settle(dt);
      // A light wind that turns every 10 to 20 seconds and never repeats.
      wind = (noise(clock / 14, seed + 50) - 0.5) * 26 + (noise(clock / 5, seed + 51) - 0.5) * 7;
      for (const f of flakes) {
        if (f.order >= share) continue;
        f.x += (wind * f.depth.wind * dt) / box.w;
        f.y += (f.speed * (1 + 0.18 * Math.sin(clock * f.pace * 1.3 + f.phase)) * dt) / box.floor;
        f.angle += f.turn * dt;
        // Out at one side, back in at the other.
        const margin = (f.size + f.sway * 1.45) / box.w;
        if (f.x > 1 + margin) f.x = -margin;
        else if (f.x < -margin) f.x = 1 + margin;
        const x = f.x * box.w + swayOf(f);
        const at = Math.round(Math.min(box.w, Math.max(0, x)));
        if (f.y * box.floor - f.size * 0.6 < box.floor - heightAt(Math.min(full.length - 1, at))) continue;
        if (f.near && x > 0 && x < box.w) land(f, x);
        renew(f);
        f.x = Math.random();
        f.y = -(f.size * 2) / box.floor;
      }
      for (const g of glints) {
        g.age += dt;
        if (g.age < g.life) continue;
        g.age = -between(1, 7);
        g.life = between(2, 3.4);
        g.x = Math.random();
        g.deep = between(0.25, 0.75);
      }
      if (stale && sinceDrawn > REDRAW_SECONDS) drawBank();
    },
    still() {
      progress = 1;
      clock = 7;
      drawBank();
    },
    draw(ctx) {
      const { ratio } = box;
      for (const f of flakes) {
        if (f.order >= share) continue;
        const turn = Math.cos(f.angle) * ratio;
        const lean = Math.sin(f.angle) * ratio;
        ctx.setTransform(turn, lean, -lean, turn, (f.x * box.w + swayOf(f)) * ratio, f.y * box.floor * ratio);
        ctx.globalAlpha = f.alpha;
        ctx.drawImage(f.sprite, -f.size, -f.size, f.size * 2, f.size * 2);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.globalAlpha = 1;
      ctx.drawImage(bank, 0, box.floor - ABOVE, bank.width / ratio, bank.height / ratio);
      for (const g of glints) {
        if (g.age <= 0) continue;
        const i = Math.floor(g.x * (full.length - 1));
        stamp(ctx, glint, i, box.floor - heightAt(i) * (1 - g.deep), rail ? 1.3 : 1.9, 0.95 * Math.sin((g.age / g.life) * Math.PI) ** 2);
      }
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
export function startEffect(canvas, { effect, intensity, light, grown = 0 }) {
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
    const ratio = Math.min(MAX_RATIO, window.devicePixelRatio || 1);
    box = { w: area.width, h: area.height, floor: Math.max(40, floor), ratio };
    const [width, height] = [Math.round(box.w * ratio), Math.round(box.h * ratio)];
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // The icon rail gets its own, smaller scene; a scene that `keeps` fits itself in.
    if (!scene || (rail !== box.w < RAIL && !scene.keeps)) {
      rail = box.w < RAIL;
      scene = EFFECTS[effect]({ light, rail, amount: AMOUNT[intensity] * (rail ? 0.4 : 1), level: AMOUNT[intensity], grown });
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
