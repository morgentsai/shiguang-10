import { rpc, EVENT, publicUrl, startRealtime, onPulse, syncClock, serverNow } from './api.js?v=202612270749';
import { $, esc, shuffle } from './util.js?v=202612270749';
import { drawCloud10 } from './cloud10.js?v=202612270749';

const skey = new URLSearchParams(location.search).get('k') || '';
const F = $('#frame');
let st = null, slideTimer = null, tick = null, deck = [], lastMode = null, lastSig = '';
const playerUrl = location.href.replace(/screen\.html.*$/, '') + (EVENT === 'shiguang' ? '' : '?e=' + EVENT);
function qr(text) { try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return `<img src="${q.createDataURL(8, 2)}" alt="加入用 QR Code">`; } catch { return ''; } }
$('#fs').onclick = () => document.documentElement.requestFullscreen?.();

async function load() {
  try { st = await rpc('screen_state', { p_code: EVENT, p_skey: skey }); syncClock(st.now); $('#off').textContent = ''; }
  catch (e) { if (/SCREEN_AUTH/.test(e.message)) { F.innerHTML = `<div class="s-pad"><p class="s-mid">投影連結不正確，請從主辦後台重新開啟。</p></div>`; return; }
    $('#off').textContent = '連線中斷，重新連線中…'; titleView(); return; }
  if (!window.__rt) { window.__rt = true; startRealtime(st.event_id, ok => $('#off').textContent = ok ? '' : '即時連線中斷，改為定時更新'); }
  render();
}
function clearTimers() { clearInterval(slideTimer); slideTimer = null; clearInterval(tick); tick = null; }
function render() {
  const m = st.mode;
  if (m !== lastMode) { clearTimers(); deck = []; lastMode = m; lastSig = ''; }
  ({ title: titleView, slides: slidesView, bingo: bingoView, quiz: quizView, metime: meView, cloud: cloudView, photo_call: photoCallView, farewell: byeView }[m] || titleView)();
}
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
  if (!slideTimer) { show(next(items)); slideTimer = setInterval(() => show(next(items2())), secs); }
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
    if (it.t === 'p') F.innerHTML = `<div class="s-photo"><img src="${esc(publicUrl(it.path))}" alt="${esc(it.caption || '')}">${it.caption || it.year ? `<div class="s-cap">${it.year ? it.year + '　' : ''}${esc(it.caption)}${it.nick ? `　— ${esc(it.nick)}` : ''}</div>` : ''}</div>`;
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
function quizView() {
  const g = st.payload;
  if (!g) { F.innerHTML = `<div class="s-pad"><p class="s-mid" style="margin:auto">拾光回憶大挑戰即將開始</p></div>`; return; }
  const q = g.question;
  const top = n => g.top?.length ? `<ol class="s-rank">${g.top.filter(r => r.rank <= n).map(r => `<li><b>${r.rank}</b><span style="flex:1">${esc(r.nick)}</span><span>${r.total}</span></li>`).join('')}</ol>` : '<p class="muted">尚無得分</p>';
  let body;
  if (g.status === 'lobby' || !q) body = `<div class="s-row"><div style="flex:1"><h1 class="s-title">拾光回憶大挑戰</h1><p class="s-sub">從首頁點「拾光回憶大挑戰」→「加入挑戰」。</p><p style="font-size:1.4em">看完題目再選，送出後就不能改。越快答對分數越高。</p><p class="s-mid" style="text-align:left">已加入 <b>${g.players}</b> 人</p></div><div class="s-qr">${qr(playerUrl)}</div></div>`;
  else if (g.status === 'ended') body = `<h1 class="s-title center">最終排名</h1><div style="max-width:60%;margin:1em auto;width:100%">${top(3)}</div>`;
  else {
    const rev = g.status === 'revealed'; const tot = Object.values(q.dist || {}).reduce((a, b) => a + b, 0) || 1;
    body = `<p style="font-size:1.2em;color:var(--muted)">${q.usage === 'practice' ? '練習題' : `第 ${q.number}／${g.main_q} 題`}${q.voided ? '・此題作廢' : ''}</p>
      <h1 class="s-title" style="font-size:2.6em;font-family:var(--sans)">${esc(q.prompt)}</h1>
      <div style="display:flex;gap:2em;flex:1;min-height:0"><div style="flex:2">${q.image_url ? `<img src="${esc(q.image_url)}" alt="${esc(q.alt)}" style="max-height:14em;border-radius:.6em">` : ''}
        <div class="s-opts">${q.options.map(o => `<div class="${rev && o.id === q.correct ? 'ok' : ''}"><span class="k">${esc(o.id)}</span><span style="flex:1">${esc(o.text)}</span>${rev ? `<span>${q.dist?.[o.id] || 0} 人</span>` : ''}</div>`).join('')}</div>
        ${g.status === 'open' ? `<div style="margin-top:1.2em"><div class="s-bar"><i id="qbar"></i></div><p style="font-size:1.4em" id="qtxt"></p></div>` : ''}
        ${g.status === 'closed' ? '<p class="s-mid">時間到！</p>' : ''}
        ${rev && q.story ? `<p style="font-size:1.5em;font-family:var(--serif);margin-top:1em">${esc(q.story)}</p>` : ''}</div>
      ${rev ? `<div style="flex:1"><h2>目前排名</h2>${top(5)}</div>` : ''}</div>`;
  }
  F.innerHTML = `<div class="s-pad">${body}</div>${foot()}`;
  clearInterval(tick); tick = null;
  if (g.status === 'open' && g.deadline) tick = setInterval(() => {
    const r = Math.max(0, (Date.parse(g.deadline) - serverNow()) / 1000);
    const b = $('#qbar'); if (b) b.style.width = (r / q.seconds) * 100 + '%';
    const t = $('#qtxt'); if (t) t.textContent = g.paused ? '暫停中' : `剩 ${Math.ceil(r)} 秒・已作答 ${g.answered}／${g.players}`;
  }, 250);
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
else { load(); onPulse(() => load()); }
