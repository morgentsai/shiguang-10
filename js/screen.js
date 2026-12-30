import { rpc, EVENT, publicUrl, startRealtime, onPulse, gate, syncClock, serverNow } from './api.js?v=202612300249';
import { $, $$, esc, shuffle } from './util.js?v=202612300249';
import { avatarSVG, QCOL } from './avatars.js?v=202612300249';
import { confetti, countUp } from './fx.js?v=202612300249';
import { drawCloud10 } from './cloud10.js?v=202612300249';

const skey = new URLSearchParams(location.search).get('k') || '';
const F = $('#frame');
const bg = k => { F.dataset.bg = k; };   // 每個模式的背景插畫，見 css/screen.css
let slideSecs = 0;
let st = null, slideTimer = null, tick = null, deck = [], lastMode = null, lastSig = '';
const playerUrl = location.href.replace(/screen\.html.*$/, '') + (EVENT === 'shiguang' ? '' : '?e=' + EVENT);
function qr(text) { try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return `<img src="${q.createDataURL(8, 2)}" alt="加入用 QR Code">`; } catch { return ''; } }
$('#fs').onclick = () => document.documentElement.requestFullscreen?.();

let fails = 0;
async function load() {
  try { st = await rpc('screen_state2', { p_code: EVENT, p_skey: skey }); syncClock(st.now); fails = 0; $('#off').textContent = ''; }
  catch (e) { if (/SCREEN_AUTH/.test(e.message)) { F.innerHTML = `<div class="s-pad"><p class="s-mid">投影連結不正確，請從主辦後台重新開啟。</p></div>`; return; }
    $('#off').textContent = '連線中斷，重新連線中…'; if (!st || ++fails >= 4) titleView(); setTimeout(() => ask(), 3000); return; } // 偶爾一次失敗就保留目前畫面
  if (!window.__rt) { window.__rt = true; startRealtime(st.event_id, ok => $('#off').textContent = ok ? '' : '即時連線中斷，改為定時更新'); }
  render();
}
function clearTimers() { clearInterval(slideTimer); slideTimer = null; clearInterval(tick); tick = null; }
function render() {
  const m = st.mode;
  if (m !== lastMode) { clearTimers(); deck = []; lastMode = m; lastSig = ''; }
  ({ title: titleView, slides: slidesView, bingo: bingoView, quiz: quizView, metime: meView, cloud: cloudView, photo_call: photoCallView, farewell: byeView }[m] || titleView)();
}
const ask = gate(load, 300, 0);
const foot = () => `<div class="s-foot"><span>${esc(st?.name || '')}</span><span>${esc(st?.date_text || '')}</span></div>`;
function titleView() {
  clearTimers();
  bg('title');
  const [a, b] = ((st?.subtitle || '').includes('｜') ? st.subtitle : '拾光｜我們的十年').split('｜');
  F.innerHTML = `<div class="t-main"><h1>${esc(a)}</h1><i></i><p>${esc(b)}</p></div>
    <div class="t-qr"><div class="s-qr">${qr(playerUrl)}</div><p>手機掃碼，<br>輸入名字就能加入</p></div>`;
}

/* 照片／留言輪播：看完一輪再重洗，不連續重複 */
function slidesView() {
  const p = st.payload || { photos: [], wall: [] }; const kind = st.opts?.slides || 'mix'; const secs = Math.max(4, st.opts?.secs || 8) * 1000;
  const items = pick(p, kind);
  const ids = new Set(items.map(i => i.t + i.id));
  deck = deck.filter(i => ids.has(i.t + i.id)); // 撤下的立即移除
  const sig = [...ids].sort().join();
  if (!items.length) { clearTimers(); bg('title'); F.innerHTML = `<div class="t-main"><h2>那些年，我們的故事</h2><i></i><p class="s">打開手機，放一張舊照片、<br>寫一段回憶吧！</p></div><div class="t-qr"><div class="s-qr">${qr(playerUrl)}</div><p>手機掃碼，<br>輸入名字就能加入</p></div>`; lastSig = sig; return; }
  const cur = F.dataset.cur;
  if (cur && !ids.has(cur)) show(next(items)); // 目前這張被撤下
  if (slideTimer && slideSecs !== secs) { clearInterval(slideTimer); slideTimer = setInterval(() => show(next(items2())), secs); slideSecs = secs; }
  if (!slideTimer) { slideSecs = secs; show(next(items)); slideTimer = setInterval(() => show(next(items2())), secs); }
  lastSig = sig;
  function items2() { return pick(st.payload || p, st.opts?.slides || 'mix'); }
  function pick(pp, k) { const w = pp.wall.map(x => x.photo ? { t: 'p', path: x.photo, caption: x.body, q: x.q, id: x.id, nick: x.nick } : { t: 'w', ...x }); return w.filter(x => k === 'mix' || (k === 'photo' ? x.t === 'p' : x.t === 'w')); }
  function next(list) {
    if (!deck.length) { deck = shuffle(list); if (deck.length > 1 && deck[0].t + deck[0].id === F.dataset.cur) deck.push(deck.shift()); }
    return deck.shift();
  }
  function show(it) {
    if (!it) return;
    F.dataset.cur = it.t + it.id;
    if (it.t === 'p') {
      const url = esc(publicUrl(it.path)), cap = (it.caption || '').trim(), rot = (Math.random() * 4 - 2).toFixed(1);
      const by = `<i></i>${esc(it.nick || '匿名')}`;
      bg('photo');
      F.innerHTML = `<div class="p-wrap ${cap ? '' : 'only'}"><figure class="p-pol" style="--r:${rot}deg"><img src="${url}" alt="${esc(cap || '回憶照片')}"></figure>
        <div class="p-cap ${[...cap].length > 70 ? 'long' : ''}"><div class="q">${esc(it.q || '')}</div>${cap ? `<p>${esc(cap)}</p>` : ''}<div class="by">${by}</div></div></div>`;
    }
    else { bg('text'); const n = [...(it.body || '')].length; F.innerHTML = `<div class="w-card ${n > 150 ? 'xl' : n > 70 ? 'long' : ''}"><div class="q">${esc(it.q)}</div><p>${esc(it.body)}</p><div class="by"><i></i>${esc(it.nick || '匿名')}</div></div>`; }
  }
}

/* 回憶賓果 */
function bingoView() {
  bg('photo');
  const g = st.payload;
  if (!g) { F.innerHTML = `<div class="s-pad"><p class="s-mid" style="margin:auto">回憶賓果即將開始</p></div>`; return; }
  const T = Object.fromEntries(g.topics.map(t => [t.id, t.title]));
  const top = g.top?.length ? `<ol class="s-rank">${g.top.map(r => `<li><b>${r.rank}</b><span style="flex:1">${esc(r.nick)}</span><span>${r.lines} 線</span></li>`).join('')}</ol>` : '<p class="muted" style="font-size:1.3em">還沒有人連線</p>';
  const progress = g.threshold ? `<p style="font-size:1.4em">第 <b>${g.distinct}</b>／${g.threshold} 個不同主題・已說故事 ${g.shared_count} 人</p>` : `<p style="font-size:1.4em">已說故事 <b>${g.players - g.remaining}</b>／${g.players} 人・亮過 ${g.distinct} 個主題</p>`;
  let body = '';
  if (g.status === 'prep' || g.status === 'picking') {
    body = `<div class="s-row"><div style="flex:1"><h1 class="s-title">回憶賓果</h1><p class="s-sub">手機上已經幫你隨機發好一張 4×4 賓果卡，不想聊的主題點一下就能換，然後按「就這張」。</p>
      <p style="font-size:1.4em">輪到你時，先說你是誰，再用一句話帶我們回到那一天。<br>別人選了你也有的詞，你的格子也會亮。</p>
      <p class="s-mid" style="text-align:left">已鎖卡 <b>${g.locked_count}</b> 人</p></div><div class="center"><div class="s-qr">${qr(playerUrl)}</div></div></div>`;
  } else if (g.status === 'settled' || g.status === 'ended' && g.settle) {
    const s = g.settle;
    body = `<h1 class="s-title center">回憶賓果・頒獎</h1><p class="center" style="font-size:1.2em">共亮起 ${s.count} 個主題</p>
      <div class="s-row" style="gap:1.5em">${g.award_names.map((n, i) => { const arr = s[['fast', 'master', 'king'][i]] || []; return `<div class="award"><div class="n">${esc(n)}</div><div class="w">${arr.length ? arr.map(x => esc(x.nick)).join('<br>') : '本場未達成'}</div></div>`; }).join('')}</div>
      ${g.status === 'ended' ? '<p class="s-mid" style="font-family:var(--serif)">識得彼此，是最好的通識。</p>' : ''}`;
  } else {
    const t = g.turn; const remain = t?.deadline ? Math.max(0, Math.ceil((Date.parse(t.deadline) - serverNow()) / 1000)) : null;
    const last = g.recent?.[0];
    const free = g.status === 'free';
    body = `<div class="s-row" style="align-items:stretch"><div style="flex:2;display:flex;flex-direction:column;justify-content:center">
      ${g.paused ? '<p class="s-mid">⏸ 暫停中</p>' : t ? (t.state === 'sharing' && t.topic_id ? `<p class="s-mid">${esc(t.nick)} 的回憶</p><div class="s-big">${esc(T[t.topic_id])}</div>${remain != null ? `<p class="s-mid" id="cd">${remain}</p>` : ''}` : `<p class="s-mid">輪到 <b>${esc(t.nick)}</b></p><p class="center" style="font-size:1.5em;color:var(--muted)">正在選一段回憶…</p>`)
        : last ? `<p class="s-mid">剛剛點亮</p><div class="s-big" style="font-size:4.5em">${esc(T[last.topic_id])}</div><p class="center" style="font-size:1.4em">${last.new ? `第 ${g.distinct} 個不同主題` : '重複主題，不加分'}</p>` : '<p class="s-mid">準備好你的故事</p>'}
      </div><div style="flex:1">${free ? '<h2>成績已結算</h2><p style="font-size:1.3em">自由分享時間，想講的都可以接著講。</p>' : `<h2>目前前五名</h2>${top}${progress}`}</div></div>`;
  }
  F.innerHTML = `<div class="s-pad">${body}</div>${foot()}`;
  clearInterval(tick); tick = null;
  if (g.turn?.deadline) tick = setInterval(() => { const el = $('#cd'); if (el) el.textContent = Math.max(0, Math.ceil((Date.parse(g.turn.deadline) - serverNow()) / 1000)); }, 500);
}

/* 回憶大挑戰 */
/* 拾光回憶大挑戰（Kahoot 風格）：只在場景改變時重畫，其餘只更新數字，避免動畫重播 */
let qzScene = '', qzSeen = new Set(), qzBoardTimer = null;
function quizView() {
  const g = st.payload;
  const key = g ? [g.id, g.status, g.idx, g.paused ? 'p' : ''].join('|') : 'none';
  if (key === qzScene && F.querySelector('.qzs')) return quizPatch(g);
  qzScene = key; clearTimeout(qzBoardTimer); clearInterval(tick); tick = null;
  if (!g) { bg('word'); F.innerHTML = `<div class="qzs"><div class="qzs-center"><h1 class="qzs-title">拾光回憶大挑戰</h1><p class="qzs-sub">即將開始</p></div></div>`; return; }
  const q = g.question;
  if (g.status === 'lobby' || !q) return qzLobby(g);
  if (g.status === 'ended') return qzEnd(g);
  if (g.status === 'revealed') return qzReveal(g, q);
  return qzQuestion(g, q);
}
function quizPatch(g) {
  const p = $('#qzsPlayers'); if (p) p.textContent = g.players;
  const a = $('#qzsAns'); if (a) a.textContent = g.answered;
  const r = $('#qzsRoster'); if (r) r.className = 'qzs-roster' + (g.players > 40 ? ' many' : g.players > 30 ? ' tight' : g.players <= 16 ? ' few' : '');
  if (r && g.roster) g.roster.slice().reverse().forEach(x => { const k = x.nick + '|' + x.avatar; if (qzSeen.has(k)) return; qzSeen.add(k);
    r.insertAdjacentHTML('beforeend', `<div class="qzs-pl pop"><span class="qz-ava md">${avatarSVG(x.avatar)}</span><span>${esc(x.nick)}</span></div>`); });
}
function qzLobby(g) {
  qzSeen = new Set();
  bg('lobby');
  F.innerHTML = `<div class="qzs qzs-lobby"><div class="qzs-top"><div><h1 class="qzs-title">拾光回憶大挑戰</h1>
      <p class="qzs-sub"><b id="qzsPlayers">${g.players}</b> 位玩家<span>掃碼後點「拾光回憶大挑戰」，確認暱稱就能加入</span></p></div><div class="s-qr">${qr(playerUrl)}</div></div>
    <div class="qzs-roster" id="qzsRoster"></div></div>`;
  quizPatch(g);
}
function qzQuestion(g, q) {
  const label = q.usage === 'practice' ? '練習題' : `第 ${q.number}／${g.main_q} 題`;
  const longOpt = q.options.some(o => [...(o.text || '')].length > 10);
  bg(q.image_url ? 'plain' : 'quiz');
  F.innerHTML = `<div class="qzs qzs-q${q.image_url ? ' has-img' : ''}"><div class="qzs-qtop"><div class="qzs-ask"><span class="qzs-tag">${label}${q.voided ? '，此題作廢' : ''}</span><div class="qzs-prompt${[...q.prompt].length > 22 ? ' long' : ''}">${esc(q.prompt)}</div></div>
      <div class="qzs-side"><div class="qzs-clock"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="bg"/><circle cx="60" cy="60" r="52" class="fg" id="qzsRing"/></svg><span id="qzsSec">${g.status === 'closed' ? '0' : ''}</span></div>
      <p>已作答 <span id="qzsAns">${g.answered}</span>／${g.players} 人</p></div></div>
    ${q.image_url ? `<div class="qzs-pic"><img src="${esc(q.image_url)}" alt="${esc(q.alt)}"></div>` : ''}
    <div class="qzs-opts n${q.options.length}${longOpt ? ' long' : ''}">${q.options.map((o, i) => `<div class="qzs-opt in" style="--c:${QCOL[i][0]};animation-delay:${.08 * i}s"><span class="qz-shape">${QCOL[i][1]}</span><span>${esc(o.text)}</span></div>`).join('')}</div>
    ${g.status === 'closed' ? '<div class="qzs-timeup">時間到！</div>' : ''}</div>`;
  if (g.status === 'open' && g.deadline) {
    const ring = $('#qzsRing'), C = 2 * Math.PI * 52; ring.style.strokeDasharray = C;
    const upd = () => { const now = st.payload?.id === g.id && st.payload.idx === g.idx && st.payload.deadline || g.deadline;   // 主持人再給 15 秒時，用最新的期限
      const r = Math.max(0, (Date.parse(now) - serverNow()) / 1000); ring.style.strokeDashoffset = C * (1 - Math.min(1, r / q.seconds));
      const s = $('#qzsSec'); if (s) s.textContent = g.paused ? '停' : Math.ceil(r); ring.classList.toggle('hurry', r <= 5); };
    upd(); if (!g.paused) tick = setInterval(upd, 100);
  }
}
function qzReveal(g, q) {
  const tot = Object.values(q.dist || {}).reduce((a, b) => a + b, 0), max = Math.max(1, ...Object.values(q.dist || {}));
  const practice = q.usage === 'practice';
  bg('reveal');
  F.innerHTML = `<div class="qzs qzs-rev"><div class="qzs-qtop"><div class="qzs-prompt${[...q.prompt].length > 22 ? ' long' : ''}">${esc(q.prompt)}</div><p class="qzs-right">答對 ${q.right_n || 0}／${tot} 人</p></div>
    <div class="qzs-bars">${q.options.map((o, i) => { const n = q.dist?.[o.id] || 0, ok = o.id === q.correct; return `<div class="qzs-barcol ${ok ? 'ok' : 'dim'}${n / max < .25 ? ' low' : ''}" style="--c:${QCOL[i][0]}">
      <div class="qzs-barwrap"><div class="qzs-barfill" style="--h:${(n / max) * 100}%">${ok ? '<em>正解</em>' : ''}<b>${n}</b></div></div><div class="qzs-barlab"><span class="qz-shape">${QCOL[i][1]}</span><span>${esc(o.text)}</span></div></div>`; }).join('')}</div>
    ${q.story ? `<div class="qzs-story${[...q.story].length > 46 ? ' long' : ''}"><b>小故事</b><span>${esc(q.story)}</span></div>` : ''}</div>`;
  if (!practice && g.top) qzBoardTimer = setTimeout(() => qzBoard(g, q), 6500);
}
function qzBoard(g, q) {
  const rows = g.top.slice(0, 5);
  const prev = [...rows].sort((a, b) => (a.prev_rank || 99) - (b.prev_rank || 99) || b.prev_total - a.prev_total);
  bg('board');
  F.innerHTML = `<div class="qzs qzs-board"><h1 class="qzs-title">排行榜</h1>
    <div class="qzs-rows">${rows.map((r, i) => { const mv = r.prev_rank ? r.prev_rank - r.rank : 0; return `<div class="qzs-row" data-i="${i}" style="--d:${i * .12}s">
      <b class="rk">${r.rank}</b><span class="qz-ava md">${avatarSVG(r.avatar)}</span><span class="nm">${esc(r.nick)}${mv > 0 ? `<span class="up">▲${mv}</span>` : ''}</span>
      ${r.gain ? `<span class="gain">+${r.gain}</span>` : ''}<span class="pts" data-from="${r.prev_total}" data-to="${r.total}">${r.prev_total.toLocaleString()}</span><span class="u">分</span></div>`; }).join('')}</div></div>`;
  // 先依上一題的順序排，再滑到新名次（FLIP）
  const els = $$('.qzs-row'), h = els[0]?.offsetHeight + 14 || 0;
  els.forEach((el, i) => { const p = prev.indexOf(rows[i]); el.style.transform = `translateY(${(p - i) * h}px)`; });
  setTimeout(() => {
    els.forEach(el => { el.style.transition = 'transform .9s cubic-bezier(.2,.8,.2,1)'; el.style.transform = 'none'; });
    $$('.qzs-row .pts').forEach(el => countUp(el, +el.dataset.from, +el.dataset.to, 1100));
  }, 900);
}
function qzEnd(g) {
  const top = g.top || [];
  bg('podium');
  F.innerHTML = `<div class="qzs qzs-end"><h1 class="qzs-title">最終頒獎台</h1>
    ${[0, 1, 2].map(i => { const r = top[i]; return `<div class="pd pd${i + 1}">${r ? `<div class="who" style="--d:${[2.4, 1.2, .2][i]}s"><div class="nm">${esc(r.nick)}</div><div class="pt">${r.total.toLocaleString()} 分</div><span class="qz-ava">${avatarSVG(r.avatar)}</span></div>` : ''}<b>${r?.rank || i + 1}</b></div>`; }).join('')}
    <div class="qzs-rest">${top.slice(3, 10).map(r => `<div><p><b>${r.rank}</b><span class="qz-ava">${avatarSVG(r.avatar)}</span><span class="nm">${esc(r.nick)}</span></p>${r.total.toLocaleString()} 分</div>`).join('')}</div></div>`;
  setTimeout(() => confetti({ host: F, count: 220, duration: 4200 }), 2700);
}
function meView() {
  bg('title');
  F.innerHTML = `<div class="t-main"><h2>來自十年前的我</h2><i></i><p class="s">接下來幾分鐘留給自己。<br>這封信不用交，也不會投影。</p></div>`;
}
function cloudView() {
  const c = st.payload;
  if (c?.revealed) return photoCallView();
  bg('word');
  F.innerHTML = `<div class="t-main word"><p class="ask">${esc(c?.question || '')}</p><h2>已有 ${c?.count || 0} 位夥伴</h2><p class="s">留下了一個詞</p></div>`;
}
function photoCallView() {
  const c = st.payload;
  if (!c?.revealed) return cloudView();
  const sig = JSON.stringify([c.words, c.seed]);
  if (sig === lastSig && $('#cvs')) return; lastSig = sig;
  bg('ten');
  F.innerHTML = `<canvas id="cvs" width="1920" height="1080" style="width:100%;height:100%;display:block"></canvas>`;
  drawCloud10($('#cvs'), c.words, { seed: c.seed, bg: null, range: [0.05, 0.84] });
}
function byeView() {
  bg('bye');
  F.innerHTML = `<div class="t-main bye"><h2>識得彼此，是最好的通識。</h2><p>以光陰為課，重逢是序，往後皆是好時光。</p></div>`;
}

if (!skey) F.innerHTML = `<div class="s-pad"><p class="s-mid">請從主辦後台開啟投影頁。</p></div>`;
else {
  load(); onPulse(() => ask());
  setInterval(() => { if (st?.mode === 'quiz' && st.payload?.status === 'open') ask(1000); }, 500); // 作答中每秒更新已作答人數
}
