import { loadFonts } from './util.js?v=202612290855';
// 數字「10」文字雲：大家的詞密密填滿 10 的形狀。寫的人越多，字越大越深；空隙再用小字補滿。
// 10 的輪廓用幾何圖形畫，不依賴裝置字型，所以手機、電腦、投影看到的形狀一致。
function rng(seed) { let a = seed >>> 0 || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const MAIN = ['#153E38', '#A24629', '#2A5A52', '#8A5A1E', '#B8673F', '#3B6E63'];
const SOFT = ['#6F978D', '#C98E6E', '#B09A6C', '#8DAFA6', '#A8735A', '#7E9C8F', '#C7A27C'];
const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
const SERIF = '"Noto Serif TC","Songti TC","PMingLiU",serif';
const isCJK = s => /^[\u3400-\u9fff\uf900-\ufaff]+$/.test(s);

// 畫出 10 的形狀（cx, cy 為中心、h 為數字高度）
function shape10(c, cx, cy, h) {
  const t = h * 0.2, rx = h * 0.31, gap = h * 0.13, flag = h * 0.17;
  const oneW = flag + t, total = oneW + gap + rx * 2, x0 = cx - total / 2, y0 = cy - h / 2;
  const sx = x0 + flag; // 1 的直筆左緣
  c.beginPath();
  c.moveTo(sx, y0 + h * 0.06); c.lineTo(sx + t * 0.35, y0); c.lineTo(sx + t, y0); c.lineTo(sx + t, y0 + h);
  c.lineTo(sx, y0 + h); c.lineTo(sx, y0 + h * 0.27); c.lineTo(x0, y0 + h * 0.36); c.lineTo(x0, y0 + h * 0.17); c.closePath();
  c.fill();
  const ox = x0 + oneW + gap + rx;
  c.beginPath(); c.ellipse(ox, cy, rx, h / 2, 0, 0, Math.PI * 2); c.ellipse(ox, cy, rx - t, h / 2 - t * 0.92, 0, 0, Math.PI * 2); c.fill('evenodd');
  return total;
}

export async function drawCloud10(canvas, words, { seed = 1, title = '', footer = '', bg = '#FBF6EB', fullscreen = false } = {}) {
  const text = (words || []).map(w => w.w).join('') + footer + '位夥伴・個詞｜留下你的一個，起拼成0123456789TEN YEARS, STILL US.';
  await loadFonts([['700 40px "Noto Sans TC"', text], ['500 40px "Noto Sans TC"', text], ['700 40px "Noto Serif TC"', title]]);
  const W = canvas.width, H = canvas.height, ctx = canvas.getContext('2d');
  const rand = rng(seed);
  // 背景：米色紙感＋淡淡暈光
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, H * 0.5, 0, W / 2, H * 0.5, Math.max(W, H) * 0.7);
  glow.addColorStop(0, 'rgba(255,255,255,.55)'); glow.addColorStop(1, 'rgba(226,213,190,.35)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

  const top = fullscreen ? H * 0.06 : H * 0.17, bottom = fullscreen ? H * 0.94 : H * 0.86;
  let h = bottom - top; if (h * 1.16 > W * 0.9) h = W * 0.9 / 1.16;
  const cy = (top + bottom) / 2;

  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (!fullscreen) {
    ctx.fillStyle = '#A24629'; ctx.font = `700 ${Math.round(W * 0.02)}px ${FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(W * 0.006)}px`;
    ctx.fillText('TEN YEARS, STILL US.', W / 2, H * 0.055);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    if (title) { ctx.fillStyle = '#153E38'; ctx.font = `700 ${Math.round(W * 0.046)}px ${SERIF}`; ctx.fillText(title, W / 2, H * 0.105, W * 0.9); }
  }
  const total = (words || []).reduce((s, w) => s + (w.n || 0), 0);
  if (!fullscreen) {
    const line = [total ? `${total} 位夥伴・${words.length} 個詞` : '', footer].filter(Boolean).join('　｜　');
    ctx.strokeStyle = 'rgba(21,62,56,.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(W * 0.38, H * 0.915); ctx.lineTo(W * 0.62, H * 0.915); ctx.stroke();
    ctx.fillStyle = '#5E5D56'; ctx.font = `500 ${Math.round(W * 0.024)}px ${FONT}`; ctx.fillText(line, W / 2, H * 0.948, W * 0.9);
  }

  // 遮罩（降解析度計算）
  const SC = 2, mw = Math.ceil(W / SC), mh = Math.ceil(H / SC);
  const m = document.createElement('canvas'); m.width = mw; m.height = mh;
  const mc = m.getContext('2d'); mc.fillStyle = '#000';
  shape10(mc, mw / 2, cy / SC, h / SC);
  const md = mc.getImageData(0, 0, mw, mh).data;
  const inside = new Uint8Array(mw * mh), pts = [];
  for (let i = 0; i < mw * mh; i++) if (md[i * 4 + 3] > 200) { inside[i] = 1; pts.push(i); }
  // 遮罩積分圖：O(1) 判斷矩形是否完全在 10 裡面
  const I = new Int32Array((mw + 1) * (mh + 1));
  for (let y = 0; y < mh; y++) { let row = 0; for (let x = 0; x < mw; x++) { row += inside[y * mw + x]; I[(y + 1) * (mw + 1) + x + 1] = I[y * (mw + 1) + x + 1] + row; } }
  const sumIn = (x0, y0, x1, y1) => I[y1 * (mw + 1) + x1] - I[y0 * (mw + 1) + x1] - I[y1 * (mw + 1) + x0] + I[y0 * (mw + 1) + x0];

  // 極淡的 10 底色，讓輪廓更清楚
  ctx.save(); ctx.globalAlpha = 0.07; ctx.fillStyle = '#153E38'; shape10(ctx, W / 2, cy, h); ctx.restore();

  if (!words || !words.length) {
    ctx.fillStyle = '#A24629'; ctx.font = `700 ${Math.round(W * 0.04)}px ${FONT}`; ctx.fillText('留下你的一個詞，一起拼成 10', W / 2, cy); return;
  }

  const occ = new Uint8Array(mw * mh);
  const widthCache = new Map();
  const w100 = s => { if (!widthCache.has(s)) { ctx.font = `700 100px ${FONT}`; widthCache.set(s, ctx.measureText(s).width / 100); } return widthCache.get(s); };
  // 排法 v：0 橫排、1 直排、2 以上是分成幾行橫排（長詞分行後，字才能放得大）
  const linesOf = (s, v) => { if (v < 2) return [s]; const ch = [...s], per = Math.ceil(ch.length / v), out = []; for (let i = 0; i < ch.length; i += per) out.push(ch.slice(i, i + per).join('')); return out; };
  const boxOf = (s, size, v) => v === 1 ? [size * 1.04 / SC, size * 1.02 * [...s].length / SC]
    : v ? [Math.max(...linesOf(s, v).map(w100)) * size / SC, size * 1.1 * linesOf(s, v).length / SC] : [w100(s) * size / SC, size * 1.08 / SC];
  const waysOf = s => { const n = [...s].length; if (!isCJK(s) || n < 2) return [0]; const base = rand() < 0.35 ? [1, 0] : [0, 1]; return n >= 7 ? [2, 0, 1, 3] : n >= 5 ? [2, 0, 1] : n === 4 ? [...base, 2] : base; };
  function tryAt(cx, cy, bw, bh, strict) {
    const x0 = Math.floor(cx - bw / 2) - 1, y0 = Math.floor(cy - bh / 2) - 1, x1 = Math.ceil(cx + bw / 2) + 1, y1 = Math.ceil(cy + bh / 2) + 1;
    if (x0 < 0 || y0 < 0 || x1 > mw || y1 > mh) return null;
    const area = (x1 - x0) * (y1 - y0);
    if (sumIn(x0, y0, x1, y1) < area * strict) return null;
    for (let y = y0; y < y1; y++) { const r = y * mw; for (let x = x0; x < x1; x++) if (occ[r + x]) return null; }
    for (let y = y0; y < y1; y++) occ.fill(1, y * mw + x0, y * mw + x1);
    return true;
  }
  const placed = [];
  const put = (s, size, vert, cx, cy, color, soft) => placed.push({ s, size, vert, x: cx * SC, y: cy * SC, color, soft });

  // 第一輪：每個詞依人數決定大小。只要有任何一個詞放不下，就整體縮小重排，確保每個人的詞都在圖上
  const maxN = Math.max(...words.map(w => w.n));
  const big0 = h * (words.length < 8 ? 0.24 : words.length < 40 ? 0.2 : 0.16);
  const sorted = [...words].sort((a, b) => b.n - a.n || a.w.localeCompare(b.w));
  function firstPass(big, floor, mustAll) {
    occ.fill(0); placed.length = 0; let missing = 0, cap = Infinity, low = Infinity, prevN = null;
    for (let i = 0; i < sorted.length; i++) {
      const w = sorted[i];
      if (w.n !== prevN) { cap = low * 0.88; prevN = w.n; }     // 人數較少的詞，一定比人數多的詞小
      const want = Math.min(cap, big * (maxN === 1 ? 0.55 : 0.32 + 0.68 * Math.pow((w.n - 1) / (maxN - 1), 0.75)));
      const min = mustAll && w.n > 1 ? Math.max(floor, want * 0.85) : floor;   // 多人寫的詞放不下時，整體重排，不單獨縮小它
      let size = Math.max(min, want), ok = false;
      while (!ok && size >= min) {
        for (const v of waysOf(w.w)) {
          const [bw, bh] = boxOf(w.w, size, v);
          const p = pts[(rand() * pts.length) | 0], sx = p % mw, sy = (p / mw) | 0;
          for (let t = 0; t < 2500 && !ok; t++) {
            const a = t * 0.35, r = t * 0.12;
            if (tryAt(sx + Math.cos(a) * r, sy + Math.sin(a) * r, bw, bh, 0.97)) { put(w.w, size, v, sx + Math.cos(a) * r, sy + Math.sin(a) * r, MAIN[i % MAIN.length]); ok = true; }
          }
          // 附近找不到空位，再到整個 10 裡面隨機找
          for (let t = 0; t < 2500 && !ok; t++) {
            const q = pts[(rand() * pts.length) | 0], x = q % mw, y = (q / mw) | 0;
            if (tryAt(x, y, bw, bh, 0.97)) { put(w.w, size, v, x, y, MAIN[i % MAIN.length]); ok = true; }
          }
          if (ok) break;
        }
        if (!ok) size = size > min && size * 0.92 < min ? min : size * 0.92;
      }
      if (ok) low = Math.min(low, size); else { missing++; if (mustAll) return false; }
    }
    return missing === 0;
  }
  let big = big0, fit = false;
  // 先用面積估算，明顯塞不下的大小直接跳過，手機才不會卡
  const need = big => sorted.reduce((sum, w) => { const z = Math.max(h * 0.022, big * (maxN === 1 ? 0.55 : 0.32 + 0.68 * Math.pow((w.n - 1) / (maxN - 1), 0.75))), [a, b] = boxOf(w.w, z, 0); return sum + a * b; }, 0);
  for (let k = 0; k < 20 && !fit; k++) { big = big0 * Math.pow(0.93, k); if (k < 19 && need(big) > pts.length * 0.6) continue; fit = firstPass(big, h * (k < 12 ? 0.03 : 0.022), true); }
  if (!fit) firstPass(big, h * 0.016, false);

  // 第二輪：小字補滿空隙（依人數加權抽詞）
  const bag = []; sorted.forEach(w => { for (let k = 0; k < Math.min(w.n, 6) * ([...w.w].length > 1 ? 3 : 1); k++) bag.push(w.w); });
  let size = big * 0.3; const minSize = Math.max(10, h * 0.02);
  let ci = 0;
  while (size >= minSize) {
    let fails = 0;
    while (fails < 2500) {
      const s = bag[(rand() * bag.length) | 0];
      const vert = isCJK(s) && [...s].length >= 2 && rand() < 0.35 ? 1 : 0;
      const [bw, bh] = boxOf(s, size, vert);
      const p = pts[(rand() * pts.length) | 0], x = p % mw, y = (p / mw) | 0;
      if (tryAt(x, y, bw, bh, 1)) { put(s, size, vert, x, y, SOFT[ci++ % SOFT.length], true); fails = 0; } else fails++;
    }
    size *= 0.86;
  }

  // 繪製
  for (const p of placed) {
    ctx.font = `${p.soft ? 500 : 700} ${p.size}px ${FONT}`; ctx.fillStyle = p.color;
    if (p.vert !== 1) { const ls = linesOf(p.s, p.vert), lh = p.size * 1.1; ls.forEach((l, k) => ctx.fillText(l, p.x, p.y + (k - (ls.length - 1) / 2) * lh)); continue; }
    const ch = [...p.s], step = p.size * 1.02, y0 = p.y - step * (ch.length - 1) / 2;
    ch.forEach((c, k) => ctx.fillText(c, p.x, y0 + k * step));
  }
  return new Set(placed.filter(p => !p.soft).map(p => p.s));
}
