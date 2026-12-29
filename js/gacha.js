// 扭蛋動畫：轉扭蛋機 → 掉出一顆 → 點開看是誰 → 就是我／換一顆
import { $, h } from './util.js?v=202612290710';
import { CHARS, charById, charSVG } from './chars.js?v=202612290710';
import { confetti } from './fx.js?v=202612290710';

const wait = ms => new Promise(r => setTimeout(r, ms));
const COLORS = ['#D2495A', '#F2C47D', '#7CCBB0', '#6F86D6', '#B093D4', '#F6A6A0', '#E06B2E'];
const HI = '<path d="M27 40a27 27 0 0 1 20-19" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".75"/>';

/* 扭蛋：上半彩色、下半米白，分成兩片才能打開 */
const half = (d, c, x = '') => `<svg viewBox="0 0 100 100"><path d="${d}" fill="${c}"/>${x}</svg>`;
const ballHTML = col => `<span class="gc-ball"><span class="b">${half('M4 52a46 46 0 0 0 92 0z', '#FFF6E5', '<path d="M96 52a46 46 0 0 1-46 46a70 70 0 0 0 30-46z" fill="#E6D6B8"/>')}</span><span class="t">${half('M4 50a46 46 0 0 1 92 0z', col, `<path d="M50 4a46 46 0 0 1 46 46H80A70 70 0 0 0 50 4z" fill="#15212a" opacity=".12"/>${HI}<rect x="1" y="46" width="98" height="9" rx="4.5" fill="#fff"/>`)}</span></span>`;

/* 扭蛋機本體 */
const SPOT = [[58, 158], [96, 168], [136, 168], [174, 156], [76, 128], [116, 134], [156, 126], [186, 118], [46, 122], [98, 98], [138, 98]];
const machine = () => `<svg class="gc-body" viewBox="0 0 232 316" role="img" aria-label="扭蛋機">
  <rect x="82" y="0" width="68" height="30" rx="10" fill="#B93A4B"/><circle cx="116" cy="104" r="92" fill="#EAF5F2"/>
  ${SPOT.map(([x, y], i) => `<g transform="rotate(${i * 47} ${x} ${y})"><circle cx="${x}" cy="${y}" r="19" fill="#FFF6E5"/><path d="M${x - 19} ${y}a19 19 0 0 1 38 0z" fill="${COLORS[i % 7]}"/></g>`).join('')}
  <path d="M116 12a92 92 0 0 1 0 184a120 120 0 0 0 0-184" fill="#15212a" opacity=".06"/><path d="M44 84a76 76 0 0 1 42-50" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round"/>
  <path d="M36 196h160l10 104H26z" fill="#D2495A"/><path d="M160 196h36l10 104h-40z" fill="#B93A4B"/>
  <rect x="20" y="178" width="192" height="26" rx="13" fill="#F2C47D"/><rect x="14" y="292" width="204" height="24" rx="12" fill="#F2C47D"/>
  <circle cx="82" cy="244" r="28" fill="#FFF6E5"/><rect x="128" y="236" width="58" height="50" rx="14" fill="#5E1F2B"/><rect x="136" y="214" width="42" height="13" rx="6.5" fill="#FFF6E5"/></svg>
  <svg class="gc-knob" viewBox="0 0 56 56" aria-hidden="true"><rect x="5" y="19" width="46" height="18" rx="9" fill="#D2495A"/></svg>`;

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
      stage.innerHTML = `<div class="gc-mach">${machine()}</div>`;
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
      stage.innerHTML = old ? `<div class="gc-char">${charSVG(old)}</div>` : `<div class="gc-mach still">${machine()}</div>`;
      act.innerHTML = `${empty ? '' : '<button class="qz-btn" id="gcTry">再試一次</button>'}<button class="ghost" id="gcSkip">${old ? '維持原本的角色' : '先進去，等一下再抽'}</button>`;
      $('#gcTry', el) && ($('#gcTry', el).onclick = () => spin(first));
      $('#gcSkip', el).onclick = () => close(cur);
    }
    spin(!cur);
  });
}
export { CHARS };
