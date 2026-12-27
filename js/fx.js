// 小型特效：彩帶、數字跳動（不依賴外部套件）
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function confetti({ host = document.body, count = 140, duration = 2600, colors = ['#C8102E', '#F2C47D', '#2F6B4F', '#F7F1E3', '#E06B2E', '#5B8DEF'] } = {}) {
  if (reduce()) return;
  const r = host.getBoundingClientRect ? host.getBoundingClientRect() : { width: innerWidth, height: innerHeight };
  const W = host === document.body ? innerWidth : r.width, H = host === document.body ? innerHeight : r.height;
  const c = document.createElement('canvas'); const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = W * dpr; c.height = H * dpr;
  Object.assign(c.style, { position: host === document.body ? 'fixed' : 'absolute', inset: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none', zIndex: 80 });
  host.appendChild(c); const g = c.getContext('2d'); g.scale(dpr, dpr);
  const ps = Array.from({ length: count }, (_, i) => ({
    x: W / 2 + (Math.random() - .5) * W * .3, y: H * .35, vx: (Math.random() - .5) * W * .018, vy: -(Math.random() * H * .022 + H * .008),
    w: 6 + Math.random() * 8, h: 4 + Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - .5) * .3, col: colors[i % colors.length]
  }));
  const t0 = performance.now();
  (function frame(t) {
    const k = (t - t0) / duration; g.clearRect(0, 0, W, H);
    ps.forEach(p => { p.vy += H * .0007; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      g.save(); g.globalAlpha = Math.max(0, 1 - Math.max(0, k - .7) / .3); g.translate(p.x, p.y); g.rotate(p.rot); g.fillStyle = p.col; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore(); });
    if (k < 1) requestAnimationFrame(frame); else c.remove();
  })(t0);
}

export function countUp(el, from, to, ms = 900) {
  if (!el) return;
  if (reduce() || from === to) { el.textContent = to.toLocaleString(); return; }
  const t0 = performance.now();
  (function f(t) { const k = Math.min(1, (t - t0) / ms); const e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(from + (to - from) * e).toLocaleString(); if (k < 1) requestAnimationFrame(f); })(t0);
}
