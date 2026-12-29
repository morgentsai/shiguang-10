// 扭蛋動畫：轉扭蛋機 → 掉出一顆 → 點開看是誰 → 就是我／換一顆
import { $, esc, h } from './util.js?v=202612290704';
import { CHARS, charById, charPNG, toPNG, shade } from './chars.js?v=202612290704';
import { confetti } from './fx.js?v=202612290704';

const wait = ms => new Promise(r => setTimeout(r, ms));
const COLORS = ['#D2495A', '#F2C47D', '#7CCBB0', '#6F86D6', '#B093D4', '#F6A6A0', '#E06B2E'];
const OUT = '#2B2230';

/* 扭蛋：上半彩色、下半米白，分成兩片才能打開 */
const balls = {};
function ball(col) {
  if (balls[col]) return balls[col];
  const n = 32, top = {}, bot = {};
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.hypot(x - 15.5, y - 15.5), k = y * n + x, t = y < 16 ? top : bot;
    if (d > 14.6) continue;
    if (d > 13.5 || y === 15) t[k] = OUT;
    else if (y < 16) t[k] = Math.hypot(x - 10, y - 8) < 2.6 ? '#FFFFFF' : x + y > 31 ? shade(col, -.2) : x + y < 15 ? shade(col, .22) : col;
    else t[k] = y === 16 ? shade('#FFF6E5', -.18) : x + y > 41 ? '#DCCFB6' : '#FFF6E5';
  }
  return (balls[col] = { top: toPNG(top, n), bot: toPNG(bot, n) });
}
const ballHTML = col => `<span class="gc-ball"><img class="b" src="${ball(col).bot}" alt=""><img class="t" src="${ball(col).top}" alt=""></span>`;

/* 扭蛋機本體 */
let machinePNG;
function machine() {
  if (machinePNG) return machinePNG;
  const w = 56, H = 76, g = {}, set = (x, y, c) => { if (x >= 0 && y >= 0 && x < w && y < H) g[y * w + x] = c; };
  const box = (x0, y0, x1, y1, c, sh) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, x === x0 || x === x1 || y === y0 || y === y1 ? OUT : sh && x > x1 - 5 ? sh : c); };
  const disc = (cx, cy, r, f) => { for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) { const d = Math.hypot(x - cx, y - cy); if (d <= r) { const c = typeof f === 'function' ? f(x, y, d) : f; if (c) set(x, y, c); } } };
  box(18, 0, 37, 5, '#D2495A', '#A93546');
  disc(27.5, 23, 21.5, (x, y, d) => d > 20.4 ? OUT : '#E9F4F1');
  [[14, 33], [22, 36], [31, 36], [40, 33], [18, 26], [27, 28], [36, 26], [44, 26], [11, 25], [23, 19], [33, 19]].forEach(([cx, cy], i) => { const c = COLORS[i % 7]; disc(cx, cy, 4.4, (x, y, d) => Math.hypot(x - 27.5, y - 23) > 20 ? 0 : d > 3.5 ? OUT : y > cy ? '#FFF6E5' : x < cx - 1 && y < cy - 1 ? shade(c, .4) : c); });
  for (let i = 0; i < 9; i++) { set(13 + (i >> 1), 17 - i, '#FFFFFF'); set(14 + (i >> 1), 17 - i, '#FFFFFF'); }
  box(6, 40, 49, 45, '#F2C47D', '#C9963F'); box(9, 45, 46, 72, '#D2495A', '#A93546'); box(6, 71, 49, 75, '#F2C47D', '#C9963F');
  disc(20, 56, 7, (x, y, d) => d > 6 ? OUT : '#FFF1D2');
  box(31, 57, 43, 69, '#2B2230'); box(32, 49, 42, 53, '#FFF1D2'); for (let y = 50; y < 53; y++) set(37, y, OUT);
  return (machinePNG = toPNG(g, w, H));
}
let knobPNG;
const knob = () => knobPNG ??= (() => { const g = {}; for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) if (y > 3 && y < 8) g[y * 12 + x] = x === 0 || x === 11 || y === 4 || y === 7 ? OUT : '#D2495A'; return toPNG(g, 12); })();

/* draw(first) 回傳 { code, left }；first=true 時已經有角色就直接拿回來。cur 是目前的角色代碼
   完成後 resolve 角色代碼；抽不到（網路或還沒開放）且選擇略過時 resolve null */
export function playGacha({ nick = '', cur = null, draw }) {
  return new Promise(done => {
    const el = h(`<div class="gc" role="dialog" aria-modal="true" aria-label="扭蛋抽角色"><div class="gc-in"><h2 id="gcT" tabindex="-1"></h2><p id="gcS"></p><div class="gc-stage" id="gcStage"></div><div class="gc-act" id="gcAct"></div></div></div>`);
    document.body.append(el); document.documentElement.classList.add('gc-lock');
    const t = $('#gcT', el), s = $('#gcS', el), stage = $('#gcStage', el), act = $('#gcAct', el);
    const say = (a, b = '') => { t.textContent = a; s.textContent = b; };
    const close = v => { el.remove(); document.documentElement.classList.remove('gc-lock'); done(v); };

    async function spin(first) {
      act.innerHTML = ''; say(first ? `${nick}，歡迎回來` : '再轉一顆', '這次你會是誰？');
      stage.innerHTML = `<div class="gc-mach"><img src="${machine()}" alt="扭蛋機"><img class="gc-knob" src="${knob()}" alt=""></div>`;
      t.focus({ preventScroll: true });
      let res, err;
      await Promise.all([draw(first).then(r => { res = r; }, e => { err = e; }), wait(1500)]);
      const c = charById(res?.code);
      if (!c) return fail(err, first);
      cur = c.id;
      const col = COLORS[Math.floor(Math.random() * COLORS.length)];
      stage.insertAdjacentHTML('beforeend', `<div class="gc-drop">${ballHTML(col)}</div>`);
      await wait(650);
      say('扭蛋掉出來了！', '點一下打開它');
      stage.innerHTML = `<button class="gc-open" aria-label="打開扭蛋">${ballHTML(col)}</button>`;
      const b = $('.gc-open', stage); b.focus({ preventScroll: true });
      b.onclick = async () => { b.onclick = null; b.classList.add('go'); await wait(620); reveal(c, res.left); };
    }
    function reveal(c, left) {
      say(c.name, c.say);
      stage.innerHTML = `<div class="gc-char" style="--bg:${c.bg}"><img src="${charPNG(c)}" alt="${esc(c.name)}"></div>`;
      confetti({ host: el, count: 90, duration: 2000 });
      act.innerHTML = `<button class="qz-btn" id="gcOk">就是我！</button>${left > 0 ? '<button class="ghost" id="gcRe">不像我，換一顆</button>' : ''}<p class="small">這個角色現在只屬於你，換一顆就會放回扭蛋機。</p>`;
      $('#gcOk', el).onclick = () => close(c.id);
      if (left > 0) $('#gcRe', el).onclick = () => spin(false);
      $('#gcOk', el).focus({ preventScroll: true });
    }
    function fail(err, first) {
      const empty = /GACHA_EMPTY/.test(err?.message || ''), old = charById(cur);
      say(empty ? '扭蛋都被抽完了' : '扭蛋機卡住了', empty ? '目前沒有別的角色可以換。' : '網路不太穩，再試一次看看。');
      stage.innerHTML = old ? `<div class="gc-char" style="--bg:${old.bg}"><img src="${charPNG(old)}" alt="${esc(old.name)}"></div>` : `<div class="gc-mach still"><img src="${machine()}" alt="扭蛋機"><img class="gc-knob" src="${knob()}" alt=""></div>`;
      act.innerHTML = `${empty ? '' : '<button class="qz-btn" id="gcTry">再試一次</button>'}<button class="ghost" id="gcSkip">${old ? '維持原本的角色' : '先進去，等一下再抽'}</button>`;
      $('#gcTry', el) && ($('#gcTry', el).onclick = () => spin(first));
      $('#gcSkip', el).onclick = () => close(cur);
    }
    spin(!cur);
  });
}
export { CHARS };
