// 扭蛋動畫：轉扭蛋機 → 掉出一顆 → 點開看是誰 → 就是我／換一顆
import { $, h } from './util.js?v=202612301304';
import { CHARS, charById, charSVG } from './chars.js?v=202612301304';
import { confetti } from './fx.js?v=202612301304';

const wait = ms => new Promise(r => setTimeout(r, ms));
const COLORS = ['#7D3040', '#3F5A3C', '#9A7B4F', '#3F6675', '#9A4A35', '#6F7F6E'];
const HI = '<path d="M27 40a27 27 0 0 1 20-19" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".75"/>';

/* 扭蛋：上半彩色、下半米白，分成兩片才能打開 */
const half = (d, c, x = '') => `<svg viewBox="0 0 100 100"><path d="${d}" fill="${c}"/>${x}</svg>`;
const ballHTML = col => `<span class="gc-ball"><span class="b">${half('M4 52a46 46 0 0 0 92 0z', '#FFF6E5', '<path d="M96 52a46 46 0 0 1-46 46a70 70 0 0 0 30-46z" fill="#E6D6B8"/>')}</span><span class="t">${half('M4 50a46 46 0 0 1 92 0z', col, `<path d="M50 4a46 46 0 0 1 46 46H80A70 70 0 0 0 50 4z" fill="#15212a" opacity=".12"/>${HI}<rect x="1" y="46" width="98" height="9" rx="4.5" fill="#fff"/>`)}</span></span>`;

/* 扭蛋機：校園插畫整張當場景，扭蛋機去背另疊一層，只有它會搖 */
const machine = () => `<div class="gc-scene"><img src="img/ui/gacha-bg.webp" alt="榕樹下的扭蛋機"><img class="gc-shake" src="img/ui/gacha-mach.webp" alt=""></div>`;

/* draw(first) 回傳 { code, left }；first=true 時已經有角色就直接拿回來。cur 是目前的角色代碼
   完成後 resolve 角色代碼；抽不到（網路或還沒開放）且選擇略過時 resolve null */
export function playGacha({ nick = '', cur = null, draw }) {
  return new Promise(done => {
    const el = h(`<div class="gc" role="dialog" aria-modal="true" aria-label="扭蛋抽角色">${machine()}<div class="gc-leaves"></div><div class="gc-in"><h2 id="gcT" tabindex="-1"></h2><p id="gcS"></p><div class="gc-stage" id="gcStage"></div><div class="gc-act" id="gcAct"></div></div></div>`);
    document.body.append(el); document.documentElement.classList.add('gc-lock');
    const t = $('#gcT', el), s = $('#gcS', el), stage = $('#gcStage', el), act = $('#gcAct', el);
    const step = k => { el.dataset.step = k; };
    const say = (a, b = '') => { t.textContent = a; s.textContent = b; };
    const close = v => { el.remove(); document.documentElement.classList.remove('gc-lock'); done(v); };

    async function spin(first) {
      act.innerHTML = ''; say(first ? `${nick}，歡迎回來` : '再轉一顆', '這次你會是誰？');
      step('spin'); stage.innerHTML = '';
      t.focus({ preventScroll: true });
      let res, err;
      await Promise.all([draw(first).then(r => { res = r; }, e => { err = e; }), wait(1500)]);
      const c = charById(res?.code);
      if (!c) return fail(err, first);
      cur = c.id;
      const col = COLORS[Math.floor(Math.random() * COLORS.length)];
      step('drop'); say('扭蛋掉出來了！', '點一下打開它');
      stage.innerHTML = `<button class="gc-open" aria-label="打開扭蛋">${ballHTML(col)}</button>`;
      const b = $('.gc-open', stage); b.focus({ preventScroll: true });
      b.onclick = async () => { b.onclick = null; b.classList.add('go'); await wait(620); reveal(c, res.left); };
    }
    function reveal(c, left) {
      step('done'); say(c.name, c.say);
      stage.innerHTML = `<div class="gc-char">${charSVG(c)}</div>`;
      confetti({ host: el, count: 90, duration: 2000 });
      act.innerHTML = `<button class="qz-btn" id="gcOk">就是我！</button>${left > 0 ? '<button class="ghost" id="gcRe">不像我，換一顆</button>' : ''}<p class="small">這個角色現在只屬於你，換一顆就會放回扭蛋機。</p>`;
      $('#gcOk', el).onclick = () => close(c.id);
      if (left > 0) $('#gcRe', el).onclick = () => spin(false);
      $('#gcOk', el).focus({ preventScroll: true });
    }
    function fail(err, first) {
      const empty = /GACHA_EMPTY/.test(err?.message || ''), old = charById(cur);
      say(empty ? '扭蛋都被抽完了' : '扭蛋機卡住了', empty ? '目前沒有別的角色可以換。' : '網路不太穩，再試一次看看。');
      stage.innerHTML = old ? `<div class="gc-char">${charSVG(old)}</div>` : ''; step(old ? 'done' : 'drop');
      act.innerHTML = `${empty ? '' : '<button class="qz-btn" id="gcTry">再試一次</button>'}<button class="ghost" id="gcSkip">${old ? '維持原本的角色' : '先進去，等一下再抽'}</button>`;
      $('#gcTry', el) && ($('#gcTry', el).onclick = () => spin(first));
      $('#gcSkip', el).onclick = () => close(cur);
    }
    spin(!cur);
  });
}
export { CHARS };
