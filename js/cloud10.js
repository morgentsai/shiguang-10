// 數字「10」文字雲：字頻越高字越大；每個詞都要看得見、不重疊；排不下的放在外圍留白
function rng(seed) { let a = seed >>> 0 || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const COLORS = ['#153E38', '#A24629', '#2A5A52', '#8A5A1E', '#3B6E63', '#B8673F'];
const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';

export async function drawCloud10(canvas, words, { seed = 1, title = '', footer = '', bg = '#FBF6EB', fullscreen = false } = {}) {
  try { await document.fonts.load(`700 40px "Noto Sans TC"`); await document.fonts.load(`700 40px "Noto Serif TC"`); } catch {}
  const W = canvas.width, H = canvas.height, ctx = canvas.getContext('2d');
  const rand = rng(seed);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const top = fullscreen ? H * 0.06 : H * 0.12, bottom = fullscreen ? H * 0.94 : H * 0.88;
  // mask of "10"
  const SC = 3, mw = Math.round(W / SC), mh = Math.round(H / SC);
  const m = document.createElement('canvas'); m.width = mw; m.height = mh;
  const mc = m.getContext('2d');
  const box = { x: mw * 0.06, y: (top / H) * mh, w: mw * 0.88, h: ((bottom - top) / H) * mh };
  let fs = box.h * 1.3; mc.font = `900 ${fs}px ${FONT}`;
  let tw = mc.measureText('10').width; if (tw > box.w) { fs *= box.w / tw; mc.font = `900 ${fs}px ${FONT}`; tw = mc.measureText('10').width; }
  mc.textAlign = 'center'; mc.textBaseline = 'middle'; mc.fillStyle = '#000';
  mc.fillText('10', mw / 2, box.y + box.h / 2);
  const md = mc.getImageData(0, 0, mw, mh).data;
  const inMask = (x, y) => { const i = ((y | 0) * mw + (x | 0)) * 4 + 3; return x >= 0 && y >= 0 && x < mw && y < mh && md[i] > 128; };
  // faint outline
  ctx.save(); ctx.globalAlpha = 0.07; ctx.drawImage(m, 0, 0, W, H); ctx.restore();
  // header / footer
  ctx.fillStyle = '#153E38'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (title) { ctx.font = `700 ${Math.round(W * 0.042)}px "Noto Serif TC",serif`; ctx.fillText(title, W / 2, top * 0.45, W * 0.9); }
  if (footer) { ctx.font = `400 ${Math.round(W * 0.026)}px ${FONT}`; ctx.fillStyle = '#6B6A63'; ctx.fillText(footer, W / 2, bottom + (H - bottom) * 0.5, W * 0.9); }
  if (!words || !words.length) {
    ctx.fillStyle = '#A24629'; ctx.font = `700 ${Math.round(W * 0.04)}px ${FONT}`; ctx.fillText('留下你的一個詞，一起拼成 10', W / 2, H / 2); return;
  }
  const occ = new Uint8Array(mw * mh);
  const maxN = Math.max(...words.map(w => w.n)), minN = Math.min(...words.map(w => w.n));
  const count = words.length;
  const base = Math.min(W, H) * (count < 6 ? 0.13 : count < 15 ? 0.1 : count < 30 ? 0.08 : 0.065);
  const minSize = Math.min(W, H) * 0.022;
  const sizeOf = n => base * (0.5 + 0.9 * (maxN === minN ? 0.6 : Math.sqrt((n - minN) / (maxN - minN))));
  const sorted = [...words].sort((a, b) => b.n - a.n || a.w.localeCompare(b.w));
  const placed = [], leftover = [];
  for (const w of sorted) {
    let size = sizeOf(w.n), ok = false;
    while (!ok && size >= minSize) {
      ctx.font = `700 ${size}px ${FONT}`;
      const tw = ctx.measureText(w.w).width / SC + 1, th = size / SC * 1.0 + 1;
      const startX = box.x + rand() * box.w, startY = box.y + rand() * box.h;
      for (let t = 0; t < 5000 && !ok; t++) {
        const a = t * 0.3, r = t * 0.06;
        const cx = startX + Math.cos(a) * r, cy = startY + Math.sin(a) * r;
        const x0 = cx - tw / 2, y0 = cy - th / 2;
        if (fits(x0, y0, tw, th, true)) { mark(x0, y0, tw, th); placed.push({ w, size, x: cx * SC, y: cy * SC }); ok = true; }
      }
      if (!ok) size *= 0.88;
    }
    if (!ok) leftover.push(w);
  }
  // 排不下的詞放在外圍留白
  for (const w of leftover) {
    let size = Math.max(minSize, sizeOf(w.n) * 0.6), ok = false;
    ctx.font = `700 ${size}px ${FONT}`;
    const tw = ctx.measureText(w.w).width / SC + 1, th = size / SC + 1;
    for (let t = 0; t < 6000 && !ok; t++) {
      const cx = rand() * mw, cy = (top / H) * mh + rand() * ((bottom - top) / H) * mh;
      const x0 = cx - tw / 2, y0 = cy - th / 2;
      if (x0 < 1 || y0 < 1 || x0 + tw > mw - 1 || y0 + th > mh - 1) continue;
      if (fits(x0, y0, tw, th, false)) { mark(x0, y0, tw, th); placed.push({ w, size, x: cx * SC, y: cy * SC, out: true }); ok = true; }
    }
    if (!ok) placed.push({ w, size: minSize, x: W / 2, y: bottom + 4, out: true, last: true });
  }
  function fits(x0, y0, w, h, inside) {
    let tot = 0, inn = 0;
    for (let y = Math.floor(y0); y <= y0 + h; y++) for (let x = Math.floor(x0); x <= x0 + w; x++) {
      if (x < 0 || y < 0 || x >= mw || y >= mh) return false;
      if (occ[y * mw + x]) return false;
      tot++; if (inMask(x, y)) inn++;
    }
    return inside ? inn / tot >= 0.9 : true;
  }
  function mark(x0, y0, w, h) { for (let y = Math.floor(y0); y <= y0 + h; y++) for (let x = Math.floor(x0); x <= x0 + w; x++) if (x >= 0 && y >= 0 && x < mw && y < mh) occ[y * mw + x] = 1; }
  placed.forEach((p, i) => {
    ctx.font = `700 ${p.size}px ${FONT}`; ctx.fillStyle = p.out ? '#8C8A80' : COLORS[i % COLORS.length];
    ctx.fillText(p.w.w, p.x, p.y);
  });
}
