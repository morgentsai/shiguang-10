// 開場「好久不見」：晨霧散開，散落的光點聚成字；點一下，光點散開，鏡頭沿著磚道走進網站。每支手機只在第一次進來時播放。
import { esc } from './util.js?v=202612301304';
const KEY = 'shiguang-hello', WORDS = '好久不見';
const seen = () => { try { return !!localStorage.getItem(KEY); } catch { return false; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function playHello() {
  if (seen()) return;
  const el = document.createElement('div'); el.className = 'hello'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '歡迎');
  el.innerHTML = `<div class="hl-cam" aria-hidden="true"><i class="hl-sun"></i><div class="hl-art"><img class="hl-bg" src="img/ui/h-bg.webp" alt=""><i class="hl-ray"></i><i class="hl-mist a"></i><img class="hl-tree" src="img/ui/h-tree.webp" alt=""><i class="hl-mist b"></i></div></div>
    <canvas aria-hidden="true"></canvas>
    <div class="hl-txt"><h1 aria-label="${esc(WORDS)}">${[...WORDS].map(c => `<span aria-hidden="true">${c}</span>`).join('')}</h1><p>十年了，歡迎回來。</p></div>
    <button type="button" class="hl-go"><span>點一下，走進拾光</span></button><i class="hl-veil"></i>`;
  document.body.append(el); document.documentElement.classList.add('hello-on');
  const go = el.querySelector('.hl-go'), cv = el.querySelector('canvas'), ctx = cv.getContext('2d');
  let W, H, D, ps = [], raf = 0, t0 = 0, out = 0, dead = false;

  const fit = () => { D = Math.min(devicePixelRatio || 1, 2); W = el.clientWidth; H = el.clientHeight; cv.width = W * D; cv.height = H * D; };
  // 把四個字畫在看不見的畫布上，取出筆畫的位置，當作光點的目的地
  function targets() {
    const s = document.createElement('canvas'); s.width = W; s.height = H; const c = s.getContext('2d', { willReadFrequently: true });
    const h1 = el.querySelector('h1'), cs = getComputedStyle(h1), box = el.getBoundingClientRect();
    c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    const at = [];
    h1.querySelectorAll('span').forEach((sp, i) => {
      const b = sp.getBoundingClientRect(); c.clearRect(0, 0, W, H); c.fillText(sp.textContent, b.left - box.left + b.width / 2, b.top - box.top + b.height / 2);
      const d = c.getImageData(0, 0, W, H).data, one = [];
      for (let y = Math.max(0, Math.floor(b.top - box.top) - 8); y < Math.min(H, b.bottom - box.top + 8); y += 2) for (let x = Math.max(0, Math.floor(b.left - box.left) - 8); x < Math.min(W, b.right - box.left + 8); x += 2) if (d[(y * W + x) * 4 + 3] > 120) one.push([x, y, i]);
      for (let k = one.length - 1; k > 0; k--) { const j = Math.random() * (k + 1) | 0; [one[k], one[j]] = [one[j], one[k]]; }
      at.push(...one.slice(0, 300));
    });
    return at;
  }
  function seed() {
    ps = targets().map(([x, y, i]) => ({ x, y, sx: Math.random() * W, sy: H * (.35 + Math.random() * .7), d: 400 + i * 340 + Math.random() * 550, l: 1500 + Math.random() * 700, r: .7 + Math.random() * 1.1, a: Math.random() * 6.3, w: 20 + Math.random() * 60 }));
    for (let i = 0; i < 34; i++) ps.push({ free: 1, x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.6, a: Math.random() * 6.3, v: .006 + Math.random() * .012 });
  }
  const dot = document.createElement('canvas'); dot.width = dot.height = 32;
  { const c = dot.getContext('2d'), g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(176,120,40,1)'); g.addColorStop(.3, 'rgba(201,150,66,.85)'); g.addColorStop(.6, 'rgba(226,184,104,.28)'); g.addColorStop(1, 'rgba(240,205,130,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); }
  const ease = k => 1 - Math.pow(1 - k, 3);
  function frame(now) {
    if (dead) return; const t = now - t0; ctx.setTransform(D, 0, 0, D, 0, 0); ctx.clearRect(0, 0, W, H);
    const o = out ? Math.min(1, (now - out) / 1300) : 0, cx = W * .4, cy = H * .72;
    for (const p of ps) {
      let x, y, al, r = p.r;
      if (p.free) { x = p.x + Math.sin(t * .0004 + p.a) * 16; y = ((p.y - t * p.v) % H + H) % H; al = (.35 + .35 * Math.sin(t * .0016 + p.a)) * Math.min(1, t / 1500); r *= 1.6; }
      else {
        const k = Math.max(0, Math.min(1, (t - p.d) / p.l)), e = ease(k), b = Math.sin(k * Math.PI) * p.w;
        x = p.sx + (p.x - p.sx) * e + Math.cos(p.a + k * 3) * b; y = p.sy + (p.y - p.sy) * e + Math.sin(p.a + k * 3) * b;
        al = k <= 0 ? 0 : Math.min(1, k * 3) * (k < 1 ? 1 : Math.max(0, 1 - (t - p.d - p.l) / 900)); if (o) al = Math.max(al, .9);
      }
      if (o) { const q = o * o * 2.6 * (.6 + p.r * .4); x += (x - cx) * q + Math.cos(p.a) * 40 * o; y += (y - cy) * q + Math.sin(p.a) * 40 * o; r *= 1 + 2.4 * o; al *= 1 - o; }
      if (al <= .01) continue;
      const s = r * 2.9; ctx.globalAlpha = al; ctx.drawImage(dot, x - s, y - s, s * 2, s * 2);
    }
    raf = requestAnimationFrame(frame);
  }
  function end() { dead = true; cancelAnimationFrame(raf); el.remove(); document.documentElement.classList.remove('hello-on'); removeEventListener('resize', again); removeEventListener('keydown', key); }
  const again = () => { const w = W; fit(); if (w !== W) seed(); };
  let left = false;
  async function leave() {
    if (left) return; left = true; try { localStorage.setItem(KEY, '1'); } catch {}
    out = performance.now(); el.classList.add('out');
    await wait(calm() ? 350 : 1250); el.classList.add('gone'); await wait(calm() ? 300 : 750); end();
  }
  go.onclick = leave;
  const key = e => { if (['Enter', ' ', 'Escape'].includes(e.key)) { e.preventDefault(); leave(); } };
  addEventListener('keydown', key);
  (async () => {
    const pic = [...el.querySelectorAll('img')].map(i => i.decode().catch(() => {}));
    const font = document.fonts.load('500 80px "Noto Serif TC"', WORDS + '十年了，歡迎回來。點一下走進拾光').catch(() => {});
    await Promise.race([Promise.all([...pic, font]), wait(3500)]);   // 網路慢也不會卡住
    if (left) return;
    fit(); if (!calm()) { seed(); t0 = performance.now(); raf = requestAnimationFrame(frame); addEventListener('resize', again); }
    el.classList.add('in');
  })();
}
