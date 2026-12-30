import { rpc, EVENT, publicUrl, startRealtime, onPulse, gate, syncClock, serverNow } from './api.js?v=202612300249';
import { $, $$, esc, shuffle } from './util.js?v=202612300249';
import { avatarSVG } from './avatars.js?v=202612300249';
import { confetti, countUp } from './fx.js?v=202612300249';
import { drawCloud10 } from './cloud10.js?v=202612300249';

const skey = new URLSearchParams(location.search).get('k') || '';
const F = $('#frame');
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
  F.innerHTML = `<div class="s-pad"><div class="s-row"><div style="flex:1"><div class="s-en">Ten Years, Still Us.</div><h1 class="s-title">${esc(st?.name || '拾光')}</h1>
    ${st?.subtitle ? `<p class="s-sub">${esc(st.subtitle)}</p>` : ''}${st?.date_text ? `<p class="s-sub" style="font-size:1.2em">${esc(st.date_text)}</p>` : ''}
    <p style="font-family:var(--serif);font-size:1.4em;line-height:2;color:var(--green2);margin-top:1.5em">有些日子，我們已經記不清楚。<br>有些人，我們很久沒有見面。<br>但那些一起走過的時光，依然留在我們身上。</p></div>
    <div class="center"><div class="s-qr">${qr(playerUrl)}</div><p style="font-size:1.3em;margin-top:.8em">手機掃碼，輸入名字就能加入</p></div></div></div>`;
}

/* 照片／留言輪播：看完一輪再重洗，不連續重複 */
function slidesView() {
  const p = st.payload || { photos: [], wall: [] }; const kind = st.opts?.slides || 'mix'; const secs = Math.max(4, st.opts?.secs || 8) * 1000;
  const items = pick(p, kind);
  const ids = new Set(items.map(i => i.t + i.id));
  deck = deck.filter(i => ids.has(i.t + i.id)); // 撤下的立即移除
  const sig = [...ids].sort().join();
  if (!items.length) { clearTimers(); F.innerHTML = `<div class="s-pad"><div class="s-row"><div style="flex:1"><h1 class="s-title">那些年，我們的故事</h1><p class="s-sub">還沒有可投影的照片和故事。<br>打開手機，放一張舊照片、寫一段回憶吧！</p></div><div class="s-qr">${qr(playerUrl)}</div></div></div>`; lastSig = sig; return; }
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
      const by = `— ${esc(it.nick || '匿名')}`;
      F.innerHTML = `<div class="s-photo2 ${cap ? 'with-cap' : ''}"><div class="sp-bg" style="background-image:url('${url}')"></div>
        <div class="sp-head"><span class="s-en">Ten Years, Still Us.</span><span class="sp-t">那些年，我們的故事</span></div>
        <figure class="sp-pol" style="--r:${rot}deg"><i class="tape"></i><img src="${url}" alt="${esc(cap || '回憶照片')}"><figcaption>${cap ? '' : `<span>${esc(it.q || '')}</span><span class="by">${by}</span>`}</figcaption></figure>
        ${cap ? `<div class="sp-cap ${[...cap].length > 70 ? 'long' : ''}"><div class="q">${esc(it.q || '')}</div><p>${esc(cap)}</p><div class="by">${by}</div></div>` : ''}</div>`;
    }
    else F.innerHTML = `<div class="s-pad" style="justify-content:center"><div class="s-note"><div class="q">${esc(it.q)}</div>${esc(it.body)}<div style="font-size:.55em;color:var(--muted);text-align:right;margin-top:1em">— ${esc(it.nick || '匿名')}</div></div></div>`;
  }
}

/* 回憶賓果 */
function bingoView() {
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
      ${g.status === 'ended' ? '<p class="s-mid" style="font-family:var(--serif)">下次見面，不用再等十年。</p>' : ''}`;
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
const QCOL = [['#E21B3C', '▲'], ['#1368CE', '◆'], ['#D89E00', '●'], ['#26890C', '■']];
let qzScene = '', qzSeen = new Set(), qzBoardTimer = null;
function quizView() {
  const g = st.payload;
  const key = g ? [g.id, g.status, g.idx, g.paused ? 'p' : ''].join('|') : 'none';
  if (key === qzScene && F.querySelector('.qzs')) return quizPatch(g);
  qzScene = key; clearTimeout(qzBoardTimer); clearInterval(tick); tick = null;
  if (!g) { F.innerHTML = `<div class="qzs"><div class="qzs-center"><h1 class="qzs-title">拾光回憶大挑戰</h1><p class="qzs-sub">即將開始</p></div></div>`; return; }
  const q = g.question;
  if (g.status === 'lobby' || !q) return qzLobby(g);
  if (g.status === 'ended') return qzEnd(g);
  if (g.status === 'revealed') return qzReveal(g, q);
  return qzQuestion(g, q);
}
function quizPatch(g) {
  const p = $('#qzsPlayers'); if (p) p.textContent = g.players;
  const a = $('#qzsAns'); if (a) a.textContent = g.answered;
  const r = $('#qzsRoster'); if (r) r.className = 'qzs-roster' + (g.players > 24 ? ' many' : g.players > 12 ? ' some' : '');
  if (r && g.roster) g.roster.slice().reverse().forEach(x => { const k = x.nick + '|' + x.avatar; if (qzSeen.has(k)) return; qzSeen.add(k);
    r.insertAdjacentHTML('beforeend', `<div class="qzs-pl pop"><span class="qz-ava md">${avatarSVG(x.avatar)}</span><span>${esc(x.nick)}</span></div>`); });
}
function qzLobby(g) {
  qzSeen = new Set();
  F.innerHTML = `<div class="qzs qzs-lobby"><div class="qzs-top"><div><div class="qzs-en">Ten Years, Still Us.</div><h1 class="qzs-title">拾光回憶大挑戰</h1>
      <p class="qzs-sub">手機掃碼 → 點「拾光回憶大挑戰」→ 確認暱稱就能加入</p></div>
      <div class="qzs-join"><div class="s-qr">${qr(playerUrl)}</div></div></div>
    <div class="qzs-countbar"><span class="qzs-count"><b id="qzsPlayers">${g.players}</b> 位玩家</span><span class="qzs-hint">答對又越快，分數越高</span></div>
    <div class="qzs-roster" id="qzsRoster"></div></div>`;
  quizPatch(g);
}
function qzQuestion(g, q) {
  const label = q.usage === 'practice' ? '練習題' : `第 ${q.number} / ${g.main_q} 題`;
  const longOpt = q.options.some(o => [...(o.text || '')].length > 10);
  F.innerHTML = `<div class="qzs qzs-q${q.image_url ? ' has-img' : ''}"><div class="qzs-qhead"><span class="qzs-tag">${label}</span>${q.voided ? '<span class="qzs-tag warn">此題作廢</span>' : ''}<span class="qzs-ansct">已作答 <b id="qzsAns">${g.answered}</b> / ${g.players}</span></div>
    <div class="qzs-prompt">${esc(q.prompt)}</div>
    <div class="qzs-mid">${q.image_url ? `<img class="qzs-img" src="${esc(q.image_url)}" alt="${esc(q.alt)}">` : ''}
      <div class="qzs-clock ${g.status === 'closed' ? 'done' : ''}"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="bg"/><circle cx="60" cy="60" r="52" class="fg" id="qzsRing"/></svg><span id="qzsSec">${g.status === 'closed' ? '0' : ''}</span></div></div>
    ${g.status === 'closed' ? '<div class="qzs-timeup">時間到！</div>' : ''}
    <div class="qzs-opts n${q.options.length}${longOpt ? ' long' : ''}">${q.options.map((o, i) => `<div class="qzs-opt in" style="--c:${QCOL[i][0]};animation-delay:${.08 * i}s"><span class="qz-shape">${QCOL[i][1]}</span><span>${esc(o.text)}</span></div>`).join('')}</div></div>`;
  if (g.status === 'open' && g.deadline) {
    const ring = $('#qzsRing'), C = 2 * Math.PI * 52; ring.style.strokeDasharray = C;
    const upd = () => { const now = st.payload?.id === g.id && st.payload.idx === g.idx && st.payload.deadline || g.deadline;   // 主持人再給 15 秒時，用最新的期限
      const r = Math.max(0, (Date.parse(now) - serverNow()) / 1000); ring.style.strokeDashoffset = C * (1 - Math.min(1, r / q.seconds));
      const s = $('#qzsSec'); if (s) s.textContent = g.paused ? '⏸' : Math.ceil(r); ring.classList.toggle('hurry', r <= 5); };
    upd(); if (!g.paused) tick = setInterval(upd, 100);
  }
}
function qzReveal(g, q) {
  const tot = Object.values(q.dist || {}).reduce((a, b) => a + b, 0), max = Math.max(1, ...Object.values(q.dist || {}));
  const practice = q.usage === 'practice';
  F.innerHTML = `<div class="qzs qzs-rev"><div class="qzs-qhead"><span class="qzs-tag">${practice ? '練習題' : `第 ${q.number} / ${g.main_q} 題`}</span><span class="qzs-ansct">答對 <b>${q.right_n || 0}</b> / ${tot} 人</span></div>
    <div class="qzs-prompt sm">${esc(q.prompt)}</div>
    <div class="qzs-bars">${q.options.map((o, i) => { const n = q.dist?.[o.id] || 0, ok = o.id === q.correct; return `<div class="qzs-barcol ${ok ? 'ok' : 'dim'}" style="--c:${QCOL[i][0]}">
      <div class="qzs-barwrap"><div class="qzs-barfill" style="--h:${(n / max) * 100}%"></div></div><div class="qzs-barn">${n}${ok ? ' ✓' : ''}</div>
      <div class="qzs-barlab"><span class="qz-shape">${QCOL[i][1]}</span>${esc(o.text)}</div></div>`; }).join('')}</div>
    ${q.story ? `<div class="qzs-story">${esc(q.story)}</div>` : ''}
    ${practice ? '' : '<div class="qzs-next">排行榜即將出現…</div>'}</div>`;
  if (!practice && g.top) qzBoardTimer = setTimeout(() => qzBoard(g, q), 6500);
}
function qzBoard(g, q) {
  const rows = g.top.slice(0, 5);
  const prev = [...rows].sort((a, b) => (a.prev_rank || 99) - (b.prev_rank || 99) || b.prev_total - a.prev_total);
  F.innerHTML = `<div class="qzs qzs-board"><h1 class="qzs-title center">排行榜</h1><p class="qzs-sub center">第 ${q.number} / ${g.main_q} 題後</p>
    <div class="qzs-rows">${rows.map((r, i) => { const mv = r.prev_rank ? r.prev_rank - r.rank : 0; return `<div class="qzs-row" data-i="${i}" style="--d:${i * .12}s">
      <b class="rk">${r.rank}</b><span class="qz-ava md">${avatarSVG(r.avatar)}</span><span class="nm">${esc(r.nick)}${mv > 0 ? `<span class="up">▲${mv}</span>` : ''}</span>
      ${r.gain ? `<span class="gain">+${r.gain}</span>` : ''}<span class="pts" data-from="${r.prev_total}" data-to="${r.total}">${r.prev_total.toLocaleString()}</span></div>`; }).join('')}</div></div>`;
  // 先依上一題的順序排，再滑到新名次（FLIP）
  const els = $$('.qzs-row'), h = els[0]?.offsetHeight + 14 || 0;
  els.forEach((el, i) => { const p = prev.indexOf(rows[i]); el.style.transform = `translateY(${(p - i) * h}px)`; });
  setTimeout(() => {
    els.forEach(el => { el.style.transition = 'transform .9s cubic-bezier(.2,.8,.2,1)'; el.style.transform = 'none'; });
    $$('.qzs-row .pts').forEach(el => countUp(el, +el.dataset.from, +el.dataset.to, 1100));
  }, 900);
}
function qzEnd(g) {
  const top = g.top || [], p = [top[1], top[0], top[2]];
  F.innerHTML = `<div class="qzs qzs-end"><h1 class="qzs-title center">最終頒獎台</h1>
    <div class="qzs-podium">${p.map((r, i) => r ? `<div class="pd pd${[2, 1, 3][i]}" style="--d:${[1.2, 2.4, .2][i]}s"><span class="qz-ava lg">${avatarSVG(r.avatar)}</span><div class="nm">${esc(r.nick)}</div><div class="pt">${r.total.toLocaleString()}</div><div class="blk">${['🥈', '🥇', '🥉'][i]}<b>${r.rank}</b></div></div>` : '<div class="pd empty"></div>').join('')}</div>
    ${top.length > 3 ? `<div class="qzs-rest">${top.slice(3, 10).map(r => `<span><b>${r.rank}</b><span class="qz-ava xs">${avatarSVG(r.avatar)}</span>${esc(r.nick)}・${r.total.toLocaleString()}</span>`).join('')}</div>` : ''}</div>`;
  setTimeout(() => confetti({ host: F, count: 220, duration: 4200 }), 2700);
}
function meView() {
  F.innerHTML = `<div class="s-pad" style="justify-content:center;align-items:center;text-align:center;background:#FFFEFA">
    <div class="s-en">A Message From My Younger Self</div><h1 class="s-title">來自十年前的我</h1>
    <p style="font-family:var(--serif);font-size:1.8em;line-height:2.1;color:var(--green2);margin-top:1em">接下來幾分鐘留給自己。<br>想像十年前的你走進這個房間，看見今天的你，<br>會想說些什麼？</p>
    <p style="font-size:1.2em;color:var(--muted)">這封信不用交，也不會投影。</p></div>`;
}
function cloudView() {
  const c = st.payload;
  if (c?.revealed) return photoCallView();
  F.innerHTML = `<div class="s-pad" style="justify-content:center;text-align:center"><div class="s-en">我們的十年</div>
    <h1 class="s-title" style="font-size:2.6em">${esc(c?.question || '')}</h1>
    <p class="s-big" style="font-size:5em;color:var(--green)">已有 ${c?.count || 0} 位夥伴</p><p class="s-mid">留下了一個詞</p></div>${foot()}`;
}
function photoCallView() {
  const c = st.payload;
  if (!c?.revealed) return cloudView();
  const sig = JSON.stringify([c.words, c.seed]);
  if (sig === lastSig && $('#cvs')) return; lastSig = sig;
  F.innerHTML = `<canvas id="cvs" width="1920" height="1080" style="width:100%;height:100%;display:block"></canvas>`;
  drawCloud10($('#cvs'), c.words, { seed: c.seed, title: st.mode === 'photo_call' ? '' : '', footer: '', fullscreen: true });
}
function byeView() {
  F.innerHTML = `<div class="s-pad" style="justify-content:center;text-align:center"><div class="s-en">Ten Years, Still Us.</div>
    <h1 class="s-title" style="font-size:4em">下次見面，不用再等十年。</h1>
    <p class="s-sub">紀念海報可在手機「我們的十年」下載。照片與留言開放瀏覽至會後，請留意主辦公告。</p></div>${foot()}`;
}

if (!skey) F.innerHTML = `<div class="s-pad"><p class="s-mid">請從主辦後台開啟投影頁。</p></div>`;
else {
  load(); onPulse(() => ask());
  setInterval(() => { if (st?.mode === 'quiz' && st.payload?.status === 'open') ask(1000); }, 500); // 作答中每秒更新已作答人數
}
