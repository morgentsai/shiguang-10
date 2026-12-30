import { rpc, sb, EVENT, BUCKET, publicUrl, startRealtime, onPulse, gate, getSession, setSession, clearSession, syncClock, serverNow } from './api.js?v=202612301244';
import { $, $$, esc, h, toast, errMsg, fmtTime, uid, shuffle, bingoScore } from './util.js?v=202612301244';
import { renderMeTime } from './metime.js?v=202612301244';
import { drawCloud10 } from './cloud10.js?v=202612301244';
import { avatar, avatarSVG, QCOL } from './avatars.js?v=202612301244';
import { confetti, countUp } from './fx.js?v=202612301244';
import { playGacha } from './gacha.js?v=202612301244';
import { playHello } from './hello.js?v=202612301244';

const view = $('#view');
// 頁面底部的校園插畫：full 全景、low 較矮、mist 淡、none 不放
const scene = s => { document.body.dataset.scene = s; };
let ev = null, me = getSession(), cleanup = null, waiting = null;

export const SECTIONS = [
  { key: 'wall', icon: '📝', title: '那些年，我們的故事', desc: '放舊照片、寫一段回憶、按表情' },
  { key: 'quiz', icon: '⏱️', title: '拾光回憶大挑戰', desc: '限時搶答，公布答案後一起回顧' },
  { key: 'metime', icon: '✉️', title: '來自十年前的我', desc: 'Me Time：寫給今天的自己' },
  { key: 'cloud', icon: '🔟', title: '我們的十年', desc: '用一個詞說出通識的意義' },
];
const STATUS_TEXT = { open: '現在開放', later: '稍後開放', view: '只供瀏覽' };
const secStatus = k => (ev?.sections?.[k]) || 'open';
const P = extra => ({ p_code: EVENT, p_token: me?.token, ...extra });

async function boot() {
  try {
    ev = await rpc('event_info', { p_code: EVENT });
    syncClock(ev.now);
  } catch (e) { view.innerHTML = `<div class="card center"><h2>無法載入活動</h2><p>${esc(errMsg(e))}</p><button onclick="location.reload()">重試</button></div>`; return; }
  document.title = ev.name;
  if (me) {
    try { const g = await rpc('gacha_me', P()); if (g.code !== me.char) { me.char = g.code; setSession(me); } } catch (e) { if (/AUTH/.test(e.message)) { clearSession(); me = null; } }
  }
  startRealtime(ev.id, ok => $('#conn').classList.toggle('on', ok));
  const evSig = () => JSON.stringify({ ...ev, now: 0 });
  const refreshEvent = gate(async () => {
    const old = evSig(), next = await rpc('event_info', { p_code: EVENT });
    ev = next; syncClock(ev.now);
    if (waiting && secStatus(waiting) !== 'later') return route();   // 等待中的區域開放了
    if (evSig() === old) return;                                      // 沒有變動就不重畫，避免洗掉正在輸入的字
    if (!$('#jf') && location.hash && location.hash !== '#/') return;
    const typed = ['nk', 'ec', 'rc'].map(id => [id, $('#' + id)?.value]), focus = document.activeElement?.id;
    route();
    typed.forEach(([id, v]) => { const el = $('#' + id); if (el && v) el.value = v; });
    if (focus && $('#jf')) $('#' + focus)?.focus();
  }, 1500, 800);
  onPulse(t => { if (['event', '*', 'tick'].includes(t)) refreshEvent(); });
  window.addEventListener('hashchange', route);
  route();
}

function route() {
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  waiting = null;
  const name = (location.hash.replace(/^#\/?/, '').split(/[\/?]/)[0]) || '';
  drawMyLink();
  document.body.dataset.page = !me && name !== 'metime' ? 'join' : name || 'home';
  scene({ join: 'join', wall: 'none', album: 'none', my: 'low', quiz: 'low', cloud: 'mist' }[document.body.dataset.page] || 'full');
  window.scrollTo(0, 0);
  if (!me && name !== 'metime') return renderJoin();
  const r = { '': renderHome, wall: renderWall, album: renderWall, quiz: renderQuiz, metime: renderMe, cloud: renderCloud, my: renderMy }[name] || renderHome;
  const sec = SECTIONS.find(s => s.key === name);
  if (sec && secStatus(name) === 'later') {
    view.innerHTML = `<div class="center stack waitbox"><h1>${esc(sec.title)}</h1><p>這一區稍後開放，<br>主持人開放後會自動出現。</p><a class="btn ghost" href="#/">回首頁</a></div>`;
    waiting = name; return;
  }
  cleanup = r() || null;
  if (me && !me.char && !gachaSkip && name !== 'metime') openGacha();   // 進來的第一個畫面：抽角色
}

/* ---------- 扭蛋角色 ---------- */
let gachaBusy = false, gachaSkip = false;
function drawMyLink() {
  const a = $('#mylink'); a.classList.toggle('hidden', !me);
  a.innerHTML = `<span class="qz-ava">${me?.char ? avatarSVG(me.char) : ''}</span>`;
}
async function openGacha() {
  if (gachaBusy) return; gachaBusy = true;
  const code = await playGacha({ nick: me.nickname, cur: me.char || null, draw: async first => {
    const g = await rpc('gacha_draw', P({ p_new: !first })); me.char = g.code; setSession(me); return g;
  } });
  gachaBusy = false; if (!code) gachaSkip = true;
  route();
}

/* ---------- 入場 ---------- */
// 大標用「拾光｜我們的十年」這類有分隔號的名稱拆成兩行
function heroHTML() {
  const [a, b] = ((ev.subtitle || '').includes('｜') ? ev.subtitle : '拾光｜我們的十年').split('｜');
  return `<section class="hero"><h1>${esc(a)}</h1><i class="rule"></i><p class="sub">${esc(b)}</p><p class="uni">逢甲大學通識畢業十週年重聚</p>
    ${ev.date_text ? `<p class="when">${esc(ev.date_text)}${ev.venue ? '　' + esc(ev.venue) : ''}</p>` : ''}</section>`;
}
function renderJoin() {
  view.innerHTML = `${heroHTML()}
  <form class="card stack" id="jf">
    <div class="phone-note"><b>請一律使用手機填寫</b>
      <p>網站是認裝置的。請用活動當天會帶來的那支手機填寫，之後也用同一個瀏覽器打開，才能沿用你的名字、角色和投稿。</p></div>
    ${ev.needs_entry ? '<label for="ec">入場碼</label><input id="ec" autocomplete="off" required placeholder="工作人員提供的入場碼">' : ''}
    <label for="nk">你的名字</label><input id="nk" maxlength="12" required aria-describedby="nkh"><p class="small muted" id="nkh">大家認得出你就好，會顯示在排行榜上。</p>
    <button type="submit" style="width:100%">進入拾光</button>
    <details class="small"><summary>換手機了？我有恢復碼</summary>
      <div class="row" style="margin-top:8px"><input id="rc" placeholder="6 碼恢復碼" class="grow" autocomplete="off"><button type="button" class="ghost small" id="rcb">恢復身分</button></div>
      <p class="muted">恢復碼請找主辦取得，私人信卡不會跟著轉移。</p>
    </details>
  </form>
  <p class="center altlink"><a href="#/metime">不加入，只想安靜寫一封信給自己</a></p>`;
  if (ev.join_paused) $('#jf').insertAdjacentHTML('afterbegin', '<p class="pill later">目前暫停新加入，請找工作人員協助</p>');
  $('#jf').onsubmit = async e => {
    e.preventDefault(); const b = e.submitter; b.disabled = true;
    try { me = await rpc('join_event', { p_code: EVENT, p_entry: $('#ec')?.value || '', p_nick: $('#nk').value }); setSession(me); gachaSkip = false; location.hash = '#/'; route(); }
    catch (err) { toast(errMsg(err), 'err'); } finally { b.disabled = false; }
  };
  $('#rcb').onclick = async () => {
    try { me = await rpc('recover_member', { p_code: EVENT, p_rcode: $('#rc').value }); try { me.char = (await rpc('gacha_me', P())).code; } catch {} setSession(me); toast('身分已恢復'); location.hash = '#/'; route(); }
    catch (err) { toast(errMsg(err), 'err'); }
  };
}

/* ---------- 首頁 ---------- */
function recommended() {
  const map = { quiz: 'quiz', slides: 'wall', metime: 'metime', cloud: 'cloud', photo_call: 'cloud' };
  let k = map[ev.screen_mode];
  if (!k || secStatus(k) === 'later') k = SECTIONS.map(s => s.key).find(x => secStatus(x) === 'open');
  return SECTIONS.find(s => s.key === k);
}
function renderHome() {
  const rec = recommended();
  view.innerHTML = `${heroHTML()}
  ${ev.intro ? `<p class="small center">${esc(ev.intro)}</p>` : ''}
  <div class="doors">${SECTIONS.map(s => { const st = secStatus(s.key), now = rec?.key === s.key; return `
    <a class="door ${st === 'later' ? 'dim' : ''} ${now ? 'now' : ''}" href="#/${s.key}"><b>${esc(s.title)}</b><span>${now ? '現在推薦' : STATUS_TEXT[st]}</span></a>`; }).join('')}
  </div>`;
}

/* ---------- 匿名留言牆 ---------- */
const STARTERS = {
  '初次相遇': ['其實一開始是因為', '被朋友拉進來的，', '第一次來的時候，'],
  '難忘回憶': ['我會選那次', '最難忘的是', '到現在還記得'],
  '青春趣事': ['想到就笑的是', '那次有人', '我們居然'],
  '悄悄改變': ['通識讓我學會', '我變得更', '後來才發現'],
  '留給我們': ['謝謝當年的我們，', '想對大家說：', '十年後的我們，'],
};
const REACTS = [['same', '❤️', '我也有同感'], ['laugh', '😂', '我還記得'], ['miss', '🥹', '好懷念'], ['there', '🙋', '我也在場']];
function renderWall() {
  let qs = [], posts = [], mine = [], filter = '', sort = 'new', tab = 'wall', seed = Math.random();
  let cur = null, curFree = null, drafts = {}, opts = null, busy = false;
  const ro = secStatus('wall') === 'view';
  const dkey = 'shiguang-wall-drafts:' + EVENT;
  // 草稿：一般題用題目 id 當 key；自由分享每一則各有自己的 key（n:新草稿、p:已送出）
  try {
    const d = JSON.parse(localStorage.getItem(dkey) || '{}');
    Object.entries(d).forEach(([k, v]) => { drafts[k] = typeof v === 'string' ? { body: v } : { qid: v.qid, title: v.title || '', body: v.body || '' }; });
  } catch {}
  const saveLocal = () => {
    const o = {};
    Object.entries(drafts).forEach(([k, v]) => { if (v.post) return; if (v.qid) { if ((v.body || '').trim() || (v.title || '').trim()) o[k] = { qid: v.qid, title: v.title || '', body: v.body || '' }; } else if (v.body) o[k] = v.body; });
    localStorage.setItem(dkey, JSON.stringify(o));
  };
  view.innerHTML = `<div class="whead"><h1>那些年，我們的故事</h1><div class="treeband" aria-hidden="true"></div></div>
   <div class="tabs big-tabs"><button data-t="wall" class="on">故事牆</button>${ro ? '' : '<button data-t="write">投稿故事</button>'}</div><div id="wbody"></div>`;
  const setTab = t => { tab = t; $('.whead').classList.toggle('w', t === 'write'); window.scrollTo(0, 0); $$('.tabs.big-tabs button').forEach(x => x.classList.toggle('on', x.dataset.t === t)); draw(); };
  $$('.tabs.big-tabs button').forEach(b => b.onclick = () => setTab(b.dataset.t));
  let seq = 0, lastSig = '', loaded = false;
  const wbody = $('#wbody'); wbody.innerHTML = '<p class="muted">載入中…</p>';
  const editQ = new URLSearchParams(location.hash.split('?')[1] || '').get('edit');
  async function load(quiet = false) {
    const n = ++seq;
    try {
      const r = await Promise.all([rpc('wall_questions_list', { p_code: EVENT }), rpc('wall_list', P()), rpc('wall_mine', P())]);
      if (n !== seq) return;
      const sig = JSON.stringify(r);
      // 背景更新：內容沒變、已切到投稿頁、或正在選篩選時都不重畫
      if (quiet && loaded && (sig === lastSig || tab !== 'wall' || document.activeElement?.matches('#wf,#ws'))) return;
      lastSig = sig; [qs, posts, mine] = r;
      syncMine();
      const first = !loaded; loaded = true;
      if (first && editQ && mine.some(x => x.id === editQ)) { editPost(editQ); return setTab('write'); }
      draw();
    } catch (e) {
      if (!quiet) toast(errMsg(e), 'err');
      if (!loaded && n === seq) setTimeout(() => { if (!loaded && wbody.isConnected) load(true); }, 3000);   // 第一次就失敗：自動再試
    }
  }
  const isFree = q => !!q?.free;
  const qById = id => qs.find(q => q.id === id);
  const qOf = k => qById(drafts[k]?.qid || k);
  const freeKeys = q => Object.keys(drafts).filter(k => drafts[k].qid === q.id).sort((a, b) => (a[0] === 'p' ? 0 : 1) - (b[0] === 'p' ? 0 : 1));
  // 一般題對應自己最新的一則；自由分享每一則都保留。未修改的草稿跟著伺服器內容走
  function syncMine() {
    const byQ = {};
    mine.forEach(p => { if (!isFree(qById(p.question_id)) && !byQ[p.question_id]) byQ[p.question_id] = p; });
    if (!opts) { const p = mine[0]; opts = p ? { nick: !!p.show_nick, screen: !!p.allow_screen, book: !!p.allow_book } : { nick: false, screen: true, book: true }; }
    qs.forEach(q => {
      if (isFree(q)) return;
      const p = byQ[q.id], d = drafts[q.id];
      if (p) { if (d && d.post && d.post.id === p.id && dirty(q.id)) d.post = p; else drafts[q.id] = { body: p.body, post: p }; }
      else if (d && d.post) delete drafts[q.id];
    });
    const live = new Set();
    mine.forEach(p => {
      const q = qById(p.question_id); if (!isFree(q)) return;
      const k = 'p:' + p.id, d = drafts[k]; live.add(k);
      if (d && d.post && dirty(k)) d.post = p; else drafts[k] = { qid: q.id, title: p.title || '', body: p.body, post: p };
    });
    Object.keys(drafts).forEach(k => { if (k.startsWith('p:') && !live.has(k)) delete drafts[k]; });
  }
  function qTitle(id) { return qs.find(q => q.id === id)?.title || ''; }
  function draw() {
    const box = $('#wbody'); if (!box) return;
    if (!loaded) { box.innerHTML = '<p class="muted">載入中…</p>'; return; }   // 還沒讀到題目，不要誤顯示「沒有開放的題目」
    if (tab === 'write') return drawCompose(box);
    let list = posts.filter(p => !filter || (filter === '__photo' ? !!p.thumb : filter === '__mine' ? p.mine : p.question_id === filter));
    if (sort === 'random') list = list.map(p => [p, Math.sin(seed * 9999 + p.id.charCodeAt(0) * 31 + p.id.charCodeAt(5))]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
    if (sort === 'top') list = [...list].sort((a, b) => sum(b.counts) - sum(a.counts));
    box.innerHTML = `<div class="row" style="margin-bottom:12px">
      <select id="wf" class="grow" aria-label="篩選"><option value="">全部</option><option value="__photo">只看有照片的</option><option value="__mine">只看我投稿的</option>${qs.map(q => `<option value="${q.id}">${esc(q.title)}</option>`).join('')}</select>
      <select id="ws" style="width:auto" aria-label="排序"><option value="new">最新</option><option value="random">隨機</option><option value="top">最多共鳴</option></select></div>
      ${list.length ? `<div class="notes">${list.map(noteHTML).join('')}</div>` : `<div class="card center muted">${filter === '__mine' ? '你還沒有投稿。' : '牆上還沒有故事。'}${ro ? '' : '<br><button class="warm" id="goWrite" style="margin-top:10px">投稿故事</button>'}</div>`}`;
    $('#wf').value = filter; $('#ws').value = sort;
    $('#wf').onchange = e => { filter = e.target.value; draw(); };
    $('#ws').onchange = e => { sort = e.target.value; seed = Math.random(); draw(); };
    $('#goWrite') && ($('#goWrite').onclick = () => setTab('write'));
    $$('.reacts button', box).forEach(b => b.onclick = () => react(b.dataset.id, b.dataset.k));
    $$('.nphoto', box).forEach(b => b.onclick = () => openPhoto(b.dataset.full, b.querySelector('img').alt));
    $$('[data-edit]', box).forEach(b => b.onclick = () => { editPost(b.dataset.edit); setTab('write'); });
  }
  function editPost(id) {
    const p = mine.find(x => x.id === id) || posts.find(x => x.id === id); if (!p) return;
    cur = p.question_id; if (isFree(qById(p.question_id))) curFree = 'p:' + p.id;
  }
  const sum = c => Object.values(c || {}).reduce((a, b) => a + b, 0);
  const postLabel = p => p.title ? `${qTitle(p.question_id)}・${p.title}` : qTitle(p.question_id);
  function noteHTML(p) {
    return `<article class="note ${p.thumb ? 'has-photo' : ''} ${p.mine ? 'is-mine' : ''}">${p.thumb ? `<button class="nphoto" data-full="${esc(publicUrl(p.photo))}" aria-label="放大照片"><img loading="lazy" src="${esc(publicUrl(p.thumb))}" alt="${esc(p.body || '回憶照片')}"></button>` : ''}<div class="q">${p.pinned ? '📌 ' : ''}${esc(postLabel(p))}</div>${p.body ? `<div class="body">${esc(p.body)}</div>` : ''}
      <div class="row small muted" style="justify-content:space-between;margin:2px 0 6px"><span>— ${p.nick ? esc(p.nick) : '匿名'}</span>${p.mine && !ro ? `<button class="small ghost" data-edit="${p.id}">我的・編輯</button>` : ''}</div>
      <div class="reacts">${REACTS.map(([k, e, t]) => `<button data-id="${p.id}" data-k="${k}" class="${p.mine_reaction === k ? 'on' : ''}" aria-pressed="${p.mine_reaction === k}" title="${t}">${e} ${p.counts?.[k] || 0}</button>`).join('')}</div></article>`;
  }
  async function react(id, k) {
    const p = posts.find(x => x.id === id); if (!p) return;
    try { const r = await rpc('wall_react', P({ p_post: id, p_kind: p.mine_reaction === k ? null : k })); Object.assign(p, r); draw(); }
    catch (e) { toast(errMsg(e), 'err'); }
  }

  /* ---------- 投稿：各題分頁、選填、一次送出，送出後本人可再改；自由分享可以寫很多則 ---------- */
  const act = () => qs.filter(q => q.active || (isFree(q) ? freeKeys(q).some(k => drafts[k].post) : drafts[q.id]?.post));
  const allKeys = () => act().flatMap(q => isFree(q) ? freeKeys(q) : [q.id]);
  const filled = d => !!(d && ((d.body || '').trim() || d.photo || (d.post?.photo && !d.removePhoto)));
  const optsChanged = p => p && (!!p.show_nick !== opts.nick || !!p.allow_screen !== opts.screen || !!p.allow_book !== opts.book);
  function dirty(k) {
    const d = drafts[k]; if (!d) return false;
    if (!d.post) return filled(d) || (!!d.qid && !!(d.title || '').trim());
    return (d.body || '').trim() !== (d.post.body || '').trim() || (!!d.qid && (d.title || '').trim() !== (d.post.title || '')) || !!d.photo || !!d.removePhoto || optsChanged(d.post);
  }
  function state(k) {
    const d = drafts[k];
    if (d?.post) return dirty(k) ? 'edited' : 'sent';
    return dirty(k) ? 'draft' : 'empty';
  }
  function tabState(q) {
    if (!isFree(q)) return state(q.id);
    const ss = freeKeys(q).map(state);
    return ss.includes('edited') ? 'edited' : ss.includes('draft') ? 'draft' : ss.includes('sent') ? 'sent' : 'empty';
  }
  const newFree = q => { const k = 'n:' + uid(); drafts[k] = { qid: q.id, title: '', body: '' }; return k; };
  const STATE = { sent: '已送出', edited: '已修改，未送出', draft: '已填，未送出', empty: '' };
  const barText = () => { const n = allKeys().filter(dirty).length; return [n, n ? `有 <b>${n}</b> 則還沒送出` : (allKeys().some(k => drafts[k]?.post) ? '全部都送出了 ✓' : '寫好任何一題就能送出')]; };
  function drawCompose(box) {
    const list = act();
    if (!list.length) { box.innerHTML = `<div class="card center muted">目前沒有開放的題目。</div>`; return; }
    if (!cur || !list.some(q => q.id === cur)) cur = list[0].id;
    const i = list.findIndex(q => q.id === cur), q = list[i], free = isFree(q);
    let dk = q.id;
    if (free) {
      const ks = freeKeys(q);
      if (!curFree || !ks.includes(curFree)) curFree = ks.find(k => !drafts[k].post) || ks[0] || newFree(q);
      dk = curFree;
    }
    const d = drafts[dk] || (drafts[dk] = { body: '' });
    const fks = free ? freeKeys(q) : [];
    const starters = STARTERS[q.title] || [];
    const [pending, bar] = barText();
    const showPhoto = d.photo ? d.photo.thumbUrl : (d.post?.thumb && !d.removePhoto ? publicUrl(d.post.thumb) : null);
    const st = state(dk);
    box.innerHTML = `
      <div class="card stack">
        <div style="display:flex;flex-direction:column;align-items:flex-start;gap:6px"><b class="small">署名方式</b><div class="seg" role="group" aria-label="署名方式" style="margin-top:6px">
          <button type="button" data-nick="0" class="${opts.nick ? '' : 'on'}" aria-pressed="${!opts.nick}">匿名</button>
          <button type="button" data-nick="1" class="${opts.nick ? 'on' : ''}" aria-pressed="${opts.nick}">署名：${esc(me.nickname || '我')}</button></div></div>
        <p class="small muted">匿名時大家看不到你的名字，但故事本身仍可能被熟人認出。</p>
        <label class="check"><input type="checkbox" id="o1" ${opts.screen ? 'checked' : ''}> 可以在現場大螢幕播放</label>
        <label class="check"><input type="checkbox" id="o2" ${opts.book ? 'checked' : ''}> 可以收錄到會後紀念冊</label>
      </div>
      <p class="small muted" style="margin:14px 0 6px">每一題都是選填，挑想寫的就好。點上面的題目可以隨時切換、回來修改。</p>
      <div class="qtabs" role="tablist" aria-label="題目">${list.map((x, k) => { const s = tabState(x); return `<button role="tab" aria-selected="${x.id === cur}" data-q="${x.id}" class="qtab ${x.id === cur ? 'on' : ''} st-${s} ${isFree(x) ? 'free' : ''}"><span class="n">${isFree(x) ? '＋' : k + 1}</span>${esc(x.title)}${s !== 'empty' ? `<span class="dot" aria-label="${STATE[s]}"></span>` : ''}</button>`; }).join('')}</div>
      <form class="card stack" id="qform" style="margin-top:10px">
        <div class="row small"><span class="grow muted">${free ? '自由分享・想寫幾則都可以' : `第 ${i + 1} / ${list.filter(x => !isFree(x)).length} 題`}</span>${st !== 'empty' ? `<span class="pill ${st === 'sent' ? 'approved' : 'pending'}" id="stp">${STATE[st]}</span>` : ''}</div>
        <div><div class="note-q">${esc(q.title)}</div><h3 style="margin:4px 0 0">${esc(q.prompt)}</h3></div>
        ${free ? `<div class="chips free-list" role="group" aria-label="我的自由分享">${fks.map((k, n) => { const x = drafts[k], s = state(k); return `<button type="button" class="chip ${k === dk ? 'on' : ''}" data-fk="${k}">${esc((x.title || '').trim() || `第 ${n + 1} 則（未命名）`)}${s !== 'empty' ? `<span class="dot st-${s}"></span>` : ''}</button>`; }).join('')}<button type="button" class="chip add" id="fnew">＋ 再寫一則</button></div>
          <label class="stack" style="gap:4px"><span class="small"><b>標題</b>（必填，20 字以內）</span><input id="ftitle" maxlength="20" placeholder="例如：那年的宵夜、第一次出國" value="${esc(d.title || '')}"></label>` : ''}
        ${starters.length ? `<div class="chips" role="group" aria-label="點一句當開頭">${starters.map(t => `<button type="button" class="chip st">${esc(t)}</button>`).join('')}</div>` : ''}
        <div class="row"><label class="btn ghost small" for="qf">${showPhoto ? '換一張照片' : '加一張照片'}</label><input type="file" id="qf" accept="image/*" class="hidden">
          ${showPhoto ? `<img src="${esc(showPhoto)}" alt="已選的照片" class="qthumb"><button type="button" class="small ghost" id="qfrm" aria-label="移除照片">✕</button>` : `<span class="small muted">${q.min_len ? '照片選填' : '這題放照片就好，也可以補一句'}</span>`}</div>
        <textarea id="qt" maxlength="${q.max_len || 300}" aria-label="你的故事" placeholder="${showPhoto ? '說說這張照片（選填）' : free ? '想分享什麼都可以' : '一句話也可以'}" style="min-height:110px"></textarea>
        <div class="row"><button type="button" class="ghost small" id="prev" ${i === 0 ? 'disabled' : ''}>上一題</button><span class="grow"></span>
          <button type="button" class="ghost small" id="next">${i === list.length - 1 ? '回到第 1 題' : (filled(d) ? '下一題' : '略過這題')}</button></div>
        ${d.post ? `<div class="row small"><span class="muted grow">已送出的故事可以隨時修改，只有你自己能改。</span><button type="button" class="small ghost" id="wd">撤回這則</button></div>`
          : free && (fks.length > 1 || dirty(dk)) ? `<div class="row small"><span class="grow"></span><button type="button" class="small ghost" id="fdel">刪掉這則草稿</button></div>` : ''}
      </form>
      <div class="sendbar"><span class="small">${bar}</span>
        <button class="warm" id="sendAll" ${pending && !busy ? '' : 'disabled'}>${busy ? '送出中…' : `送出${pending ? ` ${pending} 則` : ''}`}</button></div>`;
    const t = $('#qt'); t.value = d.body || '';
    const refresh = () => drawCompose(box);
    t.oninput = () => { d.body = t.value; saveLocal(); updBar(); };
    $('#ftitle') && ($('#ftitle').oninput = e => { d.title = e.target.value; saveLocal(); updBar(); const c = $(`[data-fk="${dk}"]`); if (c) c.firstChild.textContent = d.title.trim() || '（未命名）'; });
    function updBar() {
      const [n, txt] = barText();
      $('.sendbar span').innerHTML = txt;
      const b = $('#sendAll'); b.disabled = !n || busy; b.textContent = busy ? '送出中…' : `送出${n ? ` ${n} 則` : ''}`;
      const tb = $(`.qtab[data-q="${q.id}"]`); if (tb) { const s = tabState(q); tb.classList.remove('st-sent', 'st-draft', 'st-edited', 'st-empty'); tb.classList.add('st-' + s); tb.querySelector('.dot')?.remove(); if (s !== 'empty') tb.insertAdjacentHTML('beforeend', `<span class="dot" aria-label="${STATE[s]}"></span>`); }
      $('#next').textContent = i === list.length - 1 ? '回到第 1 題' : (filled(d) ? '下一題' : '略過這題');
      const s2 = state(dk), pl = $('#stp');
      if (pl) { pl.textContent = STATE[s2]; pl.className = `pill ${s2 === 'sent' ? 'approved' : 'pending'}`; pl.hidden = s2 === 'empty'; }
      else if (s2 !== 'empty') $('#qform .row.small').insertAdjacentHTML('beforeend', `<span class="pill pending" id="stp">${STATE[s2]}</span>`);
      const fc = $(`[data-fk="${dk}"]`); if (fc) { fc.querySelector('.dot')?.remove(); if (s2 !== 'empty') fc.insertAdjacentHTML('beforeend', `<span class="dot st-${s2}"></span>`); }
    }
    $$('[data-nick]', box).forEach(b => b.onclick = () => { opts.nick = b.dataset.nick === '1'; refresh(); });
    $('#o1').onchange = e => { opts.screen = e.target.checked; updBar(); };
    $('#o2').onchange = e => { opts.book = e.target.checked; updBar(); };
    $$('.qtab', box).forEach(b => b.onclick = () => { cur = b.dataset.q; refresh(); });
    $$('[data-fk]', box).forEach(b => b.onclick = () => { curFree = b.dataset.fk; refresh(); });
    $('#fnew') && ($('#fnew').onclick = () => { const blank = fks.find(k => !drafts[k].post && !dirty(k)); curFree = blank || newFree(q); refresh(); setTimeout(() => $('#ftitle')?.focus(), 0); });
    $('#fdel') && ($('#fdel').onclick = () => { if (dirty(dk) && !confirm('刪掉這則還沒送出的草稿？')) return; delete drafts[dk]; curFree = null; saveLocal(); refresh(); });
    $('#prev').onclick = () => { cur = list[Math.max(0, i - 1)].id; refresh(); };
    $('#next').onclick = () => { cur = list[(i + 1) % list.length].id; refresh(); };
    $$('.chip.st', box).forEach(c => c.onclick = () => { const v = t.value.trim(); t.value = (v && !starters.includes(v)) ? v + c.textContent : c.textContent; d.body = t.value; saveLocal(); t.focus(); t.setSelectionRange(t.value.length, t.value.length); updBar(); });
    $('#qf').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { d.photo = await prepImage(f); d.removePhoto = false; refresh(); } catch { toast('這張無法讀取，請改用 JPEG 再試一次', 'err'); } };
    $('#qfrm') && ($('#qfrm').onclick = () => { if (d.photo) d.photo = null; else d.removePhoto = true; refresh(); });
    $('#qform').onsubmit = e => e.preventDefault();
    $('#wd') && ($('#wd').onclick = async () => {
      if (!confirm('撤回後這則故事會從牆上消失，確定嗎？')) return;
      try { await rpc('wall_withdraw', P({ p_post: d.post.id })); delete drafts[dk]; curFree = null; toast('已撤回'); await load(); } catch (err) { toast(errMsg(err), 'err'); }
    });
    $('#sendAll').onclick = sendAll;
  }
  function goTo(k) { const q = qOf(k); cur = q.id; if (isFree(q)) curFree = k; draw(); }
  async function sendAll() {
    const keys = allKeys().filter(dirty);
    for (const k of keys) {
      const q = qOf(k), d = drafts[k], starters = STARTERS[q.title] || [];
      let v = (d.body || '').trim(); if (starters.includes(v)) v = '';
      const hasPhoto = d.photo || (d.post?.photo && !d.removePhoto);
      if (isFree(q) && !(d.title || '').trim()) { goTo(k); return toast('自由分享要先下一個標題', 'err'); }
      if (!v && !hasPhoto) { goTo(k); return toast(`「${isFree(q) ? d.title.trim() : q.title}」再補幾個字，或先清空它`, 'err'); }
    }
    busy = true; draw();
    let ok = 0;
    try {
      for (const k of keys) {
        const q = qOf(k), d = drafts[k], starters = STARTERS[q.title] || [];
        let v = (d.body || '').trim(); if (starters.includes(v)) v = '';
        let ph = d.removePhoto ? { remove: true } : null;
        if (d.photo) {
          const base = `${me.event_id}/${me.member_id}/${uid()}`;
          const o1 = await sb.storage.from(BUCKET).upload(base + '.jpg', d.photo.big, { contentType: 'image/jpeg', upsert: false }); if (o1.error) throw o1.error;
          const o2 = await sb.storage.from(BUCKET).upload(base + '_t.jpg', d.photo.small, { contentType: 'image/jpeg', upsert: false }); if (o2.error) throw o2.error;
          ph = { path: base + '.jpg', thumb: base + '_t.jpg', w: d.photo.w, h: d.photo.h };
        }
        await rpc('wall_submit2', P({ p_question: q.id, p_body: v, p_screen: opts.screen, p_book: opts.book, p_post: d.post?.id || null, p_photo: ph, p_nick: opts.nick, p_title: isFree(q) ? (d.title || '').trim() : null }));
        d.photo = null; d.removePhoto = false; d.post = { id: '_pending' }; ok++;
      }
      toast(`已送出 ${ok} 則，故事牆上看得到了`);
    } catch (err) { toast(errMsg(err), 'err'); }
    finally {
      busy = false;
      Object.keys(drafts).forEach(k => { if (drafts[k].post?.id === '_pending') delete drafts[k]; });
      curFree = null; saveLocal(); await load();
    }
  }
  load();
  const ask = gate(() => load(true), 4000, 1500);
  return onPulse(t => { if (['wall', '*', 'tick'].includes(t) && (tab === 'wall' || !loaded)) ask(); });
}

function openPhoto(src, alt) {
  const lb = h(`<div class="lightbox" role="dialog" aria-modal="true" aria-label="照片"><img src="${esc(src)}" alt="${esc(alt || '')}" style="max-width:100%;max-height:90vh;object-fit:contain"><button class="ghost" style="position:absolute;top:12px;right:12px;background:#fff">關閉</button></div>`);
  document.body.append(lb);
  const close = () => { lb.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key); lb.onclick = close;
}

/* ---------- 共享相簿（已併入留言牆，保留備用） ---------- */
const CATS = ['迎新', '營隊', '聚餐', '畢業', '其他'];
const favKey = 'shiguang-fav:' + EVENT;
const getFav = () => new Set(JSON.parse(localStorage.getItem(favKey) || '[]'));
const setFav = s => localStorage.setItem(favKey, JSON.stringify([...s]));
function renderAlbum() {
  let photos = [], tab = 'wall', cat = '', shuffled = null, shown = new Set();
  const ro = secStatus('album') === 'view';
  view.innerHTML = `<h1>被定格的青春</h1>
   <div class="tabs">${[['wall', '拍立得牆'], ['time', '時光軸'], ['cat', '活動分類'], ['rand', '隨機回憶'], ['fav', '我的收藏'], ...(ro ? [] : [['up', '上傳照片']])].map(([k, t], i) => `<button data-t="${k}" class="${i ? '' : 'on'}">${t}</button>`).join('')}</div>
   <div id="abody"></div>`;
  $$('.tabs button').forEach(b => b.onclick = () => { tab = b.dataset.t; $$('.tabs button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  async function load() { try { photos = await rpc('photo_list', P()); if (tab !== 'up') draw(); } catch (e) { toast(errMsg(e), 'err'); } }
  function grid(list) {
    if (!list.length) return `<div class="card center muted">這裡還沒有照片。${ro ? '' : '帶一張舊照片來吧！'}</div>`;
    return `<div class="polaroids">${list.map(p => `<button class="pol" data-id="${p.id}"><img loading="lazy" src="${esc(publicUrl(p.thumb))}" alt="${esc(p.caption || '回憶照片')}">
      <div class="cap">${p.year ? `<b>${p.year}</b> ` : ''}${esc(p.caption)}${p.nick ? ` <span class="muted">— ${esc(p.nick)}</span>` : ''}</div></button>`).join('')}</div>`;
  }
  function draw() {
    const box = $('#abody'); if (!box) return;
    let list = photos;
    if (tab === 'up') return drawUpload(box);
    if (tab === 'wall') { box.innerHTML = grid(list); }
    else if (tab === 'time') {
      const by = {}; list.forEach(p => { const k = p.year || '記不得哪一年'; (by[k] = by[k] || []).push(p); });
      const keys = Object.keys(by).sort((a, b) => (a === '記不得哪一年') - (b === '記不得哪一年') || a - b);
      box.innerHTML = keys.length ? keys.map(k => `<h3>${esc(k)}</h3>${grid(by[k])}`).join('') : grid([]);
    } else if (tab === 'cat') {
      box.innerHTML = `<div class="tabs">${['', ...CATS].map(c => `<button data-c="${c}" class="small ${c === cat ? 'on' : ''}">${c || '全部'}</button>`).join('')}</div>${grid(list.filter(p => !cat || p.category === cat))}`;
      $$('[data-c]', box).forEach(b => b.onclick = () => { cat = b.dataset.c; draw(); });
    } else if (tab === 'rand') {
      if (!shuffled || shuffled.length !== list.length) shuffled = shuffle(list);
      let pool = list.filter(p => !shown.has(p.id)); if (!pool.length) { shown.clear(); pool = list; }
      const pick = pool[Math.floor(Math.random() * pool.length)];
      box.innerHTML = pick ? `<div class="stack center">${grid([pick])}<button id="again">再抽一張</button></div>` : grid([]);
      if (pick) shown.add(pick.id);
      $('#again') && ($('#again').onclick = draw);
    } else if (tab === 'fav') { const f = getFav(); box.innerHTML = `<p class="small muted">收藏只存在這支手機。</p>` + grid(list.filter(p => f.has(p.id))); }
    $$('.pol', box).forEach(b => b.onclick = () => openLightbox(b.dataset.id, $$('.pol', box).map(x => x.dataset.id)));
  }
  function openLightbox(id, ids) {
    let i = ids.indexOf(id);
    const lb = h(`<div class="lightbox" role="dialog" aria-modal="true" aria-label="照片"></div>`); document.body.append(lb);
    const close = () => { lb.remove(); document.removeEventListener('keydown', key); };
    const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
    document.addEventListener('keydown', key);
    let sx = null; lb.addEventListener('touchstart', e => { if (e.touches.length === 1) sx = e.touches[0].clientX; }); lb.addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); sx = null; });
    function go(d) { i = (i + d + ids.length) % ids.length; paint(); }
    function paint() {
      const p = photos.find(x => x.id === ids[i]); if (!p) return close();
      const f = getFav();
      lb.innerHTML = `<img src="${esc(publicUrl(p.path))}" alt="${esc(p.caption || '回憶照片')}">
       <p class="center">${p.year ? p.year + '・' : ''}${esc(p.category)}${p.caption ? '<br>' + esc(p.caption) : ''}${p.nick ? `<br><span class="small">— ${esc(p.nick)}</span>` : ''}</p>
       <div class="bar"><button class="small" data-a="prev">‹ 上一張</button><button class="small" data-a="fav">${f.has(p.id) ? '★ 已收藏' : '☆ 收藏'}</button>
       ${p.download ? `<a class="btn small" href="${esc(publicUrl(p.path))}" download target="_blank" rel="noopener">下載</a>` : ''}
       <button class="small" data-a="report">不希望曝光</button><button class="small" data-a="next">下一張 ›</button><button class="small" data-a="close">關閉</button></div>
       ${p.download ? '' : '<p class="small" style="opacity:.7">這張照片未開放下載。網站無法阻止他人截圖。</p>'}`;
      $$('[data-a]', lb).forEach(b => b.onclick = async () => {
        const a = b.dataset.a;
        if (a === 'close') close(); if (a === 'prev') go(-1); if (a === 'next') go(1);
        if (a === 'fav') { const s = getFav(); s.has(p.id) ? s.delete(p.id) : s.add(p.id); setFav(s); paint(); }
        if (a === 'report') { if (confirm('通知工作人員檢查並下架這張照片？')) { try { await rpc('photo_report', P({ p_id: p.id })); toast('已通知工作人員'); } catch (e) { toast(errMsg(e), 'err'); } } }
      });
    }
    paint();
  }
  function drawUpload(box) {
    const items = [];
    box.innerHTML = `<div class="card stack">
      <p class="small">一次最多 10 張（JPEG、PNG、WebP；iPhone 照片多數會自動轉檔）。照片會在你的手機先縮圖，並移除拍攝地點與裝置資訊。</p>
      <input type="file" id="files" accept="image/*" multiple>
      <div class="row"><div class="grow"><label for="ay">年份（整批）</label><input id="ay" type="number" inputmode="numeric" min="1990" max="2030" placeholder="記不得可空白"></div>
        <div class="grow"><label for="ac">分類（整批）</label><select id="ac">${CATS.map(c => `<option>${c}</option>`).join('')}</select></div></div>
      <label class="check"><input type="checkbox" id="an"> 顯示我的名字（預設匿名）</label>
      <fieldset class="card" style="padding:10px"><legend class="small">分享範圍（每張都會套用，可在下方逐張調整）</legend>
        <label class="check"><input type="checkbox" checked disabled> 受邀夥伴可在相簿瀏覽</label>
        <label class="check"><input type="checkbox" id="as"> 可在現場大螢幕投影</label>
        <label class="check"><input type="checkbox" id="ad"> 提供其他成員下載</label>
        <label class="check"><input type="checkbox" id="ab"> 收錄到會後紀念冊</label></fieldset>
      <label class="check"><input type="checkbox" id="aok"> 我有權分享這些照片，也尊重入鏡者的意願</label>
      <div id="qlist" class="stack"></div>
      <button id="go" disabled>上傳並送審</button>
    </div>`;
    const refresh = () => { $('#go').disabled = !items.some(x => x.state !== 'done') || !$('#aok').checked; };
    $('#aok').onchange = refresh;
    $('#files').onchange = async e => {
      const fs = [...e.target.files].slice(0, 10); if (e.target.files.length > 10) toast('一次最多 10 張，已取前 10 張');
      for (const f of fs) {
        const it = { id: uid(), file: f, caption: '', state: 'ready', msg: '' };
        try { Object.assign(it, await prepImage(f)); } catch { it.state = 'error'; it.msg = '這張無法讀取，請改用 JPEG 再試一次'; }
        items.push(it);
      }
      paintQ(); refresh();
    };
    function paintQ() {
      $('#qlist').innerHTML = items.map(it => `<div class="row card" style="padding:8px" data-id="${it.id}">
        ${it.thumbUrl ? `<img src="${it.thumbUrl}" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:6px">` : '<div style="width:64px;height:64px;background:#eee;border-radius:6px"></div>'}
        <div class="grow"><input placeholder="一句照片說明（選填）" maxlength="120" value="${esc(it.caption)}" data-cap>
        <div class="small ${it.state === 'error' ? '' : 'muted'}">${{ ready: '待上傳', up: '上傳中…', done: '✓ 已送審', error: '⚠ ' + esc(it.msg) }[it.state]}</div></div>
        ${it.state === 'error' && it.big ? '<button class="small ghost" data-retry>重試</button>' : ''}${it.state !== 'done' && it.state !== 'up' ? '<button class="small ghost" data-rm aria-label="移除">✕</button>' : ''}</div>`).join('');
      $$('[data-cap]').forEach(i => i.oninput = () => { items.find(x => x.id === i.closest('[data-id]').dataset.id).caption = i.value; });
      $$('[data-rm]').forEach(b => b.onclick = () => { items.splice(items.findIndex(x => x.id === b.closest('[data-id]').dataset.id), 1); paintQ(); refresh(); });
      $$('[data-retry]').forEach(b => b.onclick = () => { const it = items.find(x => x.id === b.closest('[data-id]').dataset.id); it.state = 'ready'; upload([it]); });
    }
    async function upload(list) {
      for (const it of list) {
        if (it.state === 'done' || !it.big) continue;
        it.state = 'up'; paintQ();
        try {
          const base = `${me.event_id}/${me.member_id}/${it.id}`;
          const o1 = await sb.storage.from(BUCKET).upload(base + '.jpg', it.big, { contentType: 'image/jpeg', upsert: false });
          if (o1.error && !/exists|Duplicate/i.test(o1.error.message)) throw o1.error;
          const o2 = await sb.storage.from(BUCKET).upload(base + '_t.jpg', it.small, { contentType: 'image/jpeg', upsert: false });
          if (o2.error && !/exists|Duplicate/i.test(o2.error.message)) throw o2.error;
          await rpc('photo_add', P({ p: { path: base + '.jpg', thumb_path: base + '_t.jpg', w: it.w, h: it.h, year: $('#ay').value, category: $('#ac').value, caption: it.caption,
            show_nick: $('#an').checked, allow_screen: $('#as').checked, allow_download: $('#ad').checked, allow_book: $('#ab').checked } }));
          it.state = 'done';
        } catch (e) { it.state = 'error'; it.msg = errMsg(e); }
        paintQ();
      }
      refresh();
      if (items.every(x => x.state === 'done')) toast('全部送出！審核通過後會出現在相簿');
    }
    $('#go').onclick = () => { $('#go').disabled = true; upload(items.filter(x => x.state === 'ready' || x.state === 'error')); };
  }
  load();
  return onPulse(t => { if (['album', '*', 'tick'].includes(t)) load(); });
}
async function prepImage(file) {
  const bmp = await loadBitmap(file);
  const enc = async (max, q) => {
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (!b) throw new Error('encode');
    return { b, w: c.width, h: c.height };
  };
  const big = await enc(1600, 0.85), small = await enc(480, 0.8);
  return { big: big.b, small: small.b, w: big.w, h: big.h, thumbUrl: URL.createObjectURL(small.b) };
}
async function loadBitmap(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    return await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  }
}

/* ---------- 回憶賓果 ---------- */
function renderBingo() {
  let st = null, draft = null, sel = null, lastLines = null, saving = null, pending = null;
  const dkey = 'shiguang-bingo-draft:' + EVENT;
  view.innerHTML = `<h1>回憶賓果</h1><div id="bbody"><p class="muted">載入中…</p></div>`;
  const tmap = () => Object.fromEntries((st?.topics || []).map(t => [t.id, t]));
  async function load() {
    try {
      const s = await rpc('bingo_state', P()); syncClock(s?.now); st = s;
      if (st?.card && (!draft || st.card.locked || draft.gid !== st.id)) {
        const local = JSON.parse(localStorage.getItem(dkey) || 'null');
        draft = { gid: st.id, cells: (local && local.gid === st.id && !st.card.locked && local.cells.some(Boolean) && local.t > Date.parse(st.now) - 864e5) ? local.cells : st.card.cells.map(x => x || '') };
      }
      if (st && !draft) draft = { gid: st.id, cells: Array(16).fill('') };
      if (st?.status === 'picking' && !st.card?.locked && !draft.cells.some(Boolean)) { dealCard(); }
      draw();
    } catch (e) { toast(errMsg(e), 'err'); }
  }
  function dealCard() { draft.cells = shuffle(st.topics.map(t => t.id)).slice(0, 16); sel = null; saveDraft(); }
  function saveDraft() {
    localStorage.setItem(dkey, JSON.stringify({ gid: st.id, cells: draft.cells, t: Date.now() }));
    clearTimeout(saving); saving = setTimeout(async () => { try { await rpc('bingo_save_card', P({ p_cells: draft.cells })); } catch (e) { if (!/NOT_PICKING|LOCKED/.test(e.message)) toast(errMsg(e), 'err'); } }, 600);
  }
  function draw() {
    const box = $('#bbody'); if (!box) return;
    if (!st) { box.innerHTML = `<div class="card center muted">主持人還沒建立賓果場次，請稍候。</div>`; return; }
    if (st.status === 'prep') { box.innerHTML = `<div class="card center muted">主持人正在準備詞庫，開放選卡後會自動出現。</div>`; return; }
    if (st.status === 'picking' && !st.card?.locked) return drawPicker(box);
    drawGame(box);
  }
  function cellHTML(id, i, cls = '') { const t = tmap()[id]; return `<button class="cell ${id ? '' : 'empty'} ${cls}" data-i="${i}" aria-label="第 ${i + 1} 格 ${t ? esc(t.title) : '空格'}">${t ? esc(t.title) : '＋'}</button>`; }
  function drawPicker(box) {
    const used = new Set(draft.cells.filter(Boolean)); const n = used.size;
    if (n < 16) { const rest = shuffle(st.topics.map(t => t.id).filter(id => !used.has(id))); draft.cells = draft.cells.map(x => x || rest.pop() || ''); saveDraft(); return drawPicker(box); }
    const T = tmap();
    box.innerHTML = `<div class="card stack" style="margin-bottom:10px"><b>這是系統隨機發給你的賓果卡</b>
        <span class="small">直接按「就這張」就好。有不想聊的主題，點那一格，再從下面挑一個換上。</span></div>
      <div class="bgrid" style="margin:10px auto">${draft.cells.map((id, i) => cellHTML(id, i, sel === i ? 'sel' : '')).join('')}</div>
      <button id="block" class="warm" style="width:100%">就這張，鎖定賓果卡</button>
      <div class="row" style="justify-content:center;margin:10px 0"><button class="small ghost" id="bdeal">整張重抽</button></div>
      ${sel != null ? `<div class="card stack" id="swap"><span class="small">把第 ${sel + 1} 格「<b>${esc(T[draft.cells[sel]]?.title)}</b>」換成：</span>
        <div class="topics">${st.topics.filter(t => !used.has(t.id)).map(t => `<button data-t="${esc(t.id)}" title="${esc(t.hint || '')}">${esc(t.title)}</button>`).join('')}</div>
        <button class="small ghost" id="bcancel">不換了</button></div>` : '<p class="small muted center">點任何一格就能換主題。</p>'}`;
    $$('.cell', box).forEach(c => c.onclick = () => { const k = +c.dataset.i; sel = sel === k ? null : k; drawPicker(box); if (sel != null) $('#swap')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
    $$('.topics button', box).forEach(b => b.onclick = () => { draft.cells[sel] = b.dataset.t; sel = null; saveDraft(); drawPicker(box); });
    $('#bcancel') && ($('#bcancel').onclick = () => { sel = null; drawPicker(box); });
    $('#bdeal').onclick = () => { dealCard(); drawPicker(box); };
    $('#block').onclick = async () => {
      if (!confirm('開始後不能換格，請確認排列。確定鎖定？')) return;
      try { clearTimeout(saving); await rpc('bingo_lock_card', P({ p_cells: draft.cells })); localStorage.removeItem(dkey); toast('已鎖定！等待開始'); load(); } catch (e) { toast(errMsg(e), 'err'); }
    };
  }
  function drawGame(box) {
    const T = tmap(); const playing = ['playing', 'settled', 'free', 'ended'].includes(st.status);
    const settledCalled = st.settle ? st.settle.called : st.called;
    const card = st.card?.locked ? st.card.cells : null;
    let cellsHtml = '';
    if (card) {
      const sc = bingoScore(card, settledCalled); const inLine = new Set(sc.completed.flat());
      const free = new Set(st.called_free || []);
      cellsHtml = `<div class="bgrid" style="margin:10px auto">${card.map((id, i) => {
        let cls = sc.hits[i] ? (inLine.has(i) ? 'hit line' : 'hit') : (free.has(id) ? 'free' : '');
        if (st.my_turn && pending === id) cls += ' pick';
        return cellHTML(id, i, cls);
      }).join('')}</div>`;
      if (lastLines != null && st.my_lines > lastLines) popBingo();
      lastLines = st.my_lines;
    }
    const t = st.turn; const remain = t?.deadline ? Math.max(0, Math.ceil((Date.parse(t.deadline) - serverNow()) / 1000)) : null;
    let turnHtml = '';
    if (st.paused) turnHtml = `<div class="card center"><b>⏸ 主持人暫停中</b></div>`;
    else if (st.my_turn) {
      const options = card || st.topics.map(x => x.id);
      turnHtml = `<div class="card stack" style="border-color:var(--orange)"><h2>輪到你了，選一段回憶吧</h2>
        <p class="small">先說你是誰，再用一句話帶大家回到那一天。${card ? '點你卡上的一格，再按「我要分享這個」。' : ''}</p>
        ${card ? '' : `<div class="topics">${options.map(id => `<button data-pick="${esc(id)}" class="${pending === id ? 'used' : ''}">${esc(T[id]?.title)}</button>`).join('')}</div>`}
        ${pending ? `<p>你選的是：<b>${esc(T[pending]?.title)}</b>${(st.called || []).includes(pending) && st.status === 'playing' ? '<br><span class="small muted">這個詞已經亮過，還是可以分享（不加分）</span>' : ''}</p>` : ''}
        ${t?.state === 'sharing' ? `<p class="pill open">主持人已開始計時：${remain} 秒</p>` : `<div class="row"><button id="share" class="warm grow" ${pending ? '' : 'disabled'}>我要分享這個</button><button id="skip" class="ghost">先跳過</button></div>`}
        ${st.my_choice && t?.state !== 'sharing' ? `<p class="small muted">已送出「${esc(T[st.my_choice]?.title)}」，主持人公布前都可以改選。</p>` : ''}</div>`;
    } else if (t) {
      turnHtml = `<div class="card center"><div class="small muted">目前分享者</div><h2>${esc(t.nick)}</h2>${t.state === 'sharing' && t.topic_id ? `<p>想起了 <b>${esc(T[t.topic_id]?.title)}</b>${remain != null ? `　<span class="pill">${remain} 秒</span>` : ''}</p>` : '<p class="muted small">正在選詞…</p>'}</div>`;
    } else if (st.status === 'picking') turnHtml = `<div class="card center"><b>已鎖卡 ✓</b><p class="small muted">等待主持人開始。目前 ${st.locked_count} 人已鎖卡。</p></div>`;
    else turnHtml = `<div class="card center muted small">等待主持人指定下一位…</div>`;
    const flags = playing && st.status !== 'ended' ? `<div class="row small" style="justify-content:center;margin-top:8px">
      ${st.my_flag === 'listener' ? '<span>你目前是聽眾，不會被點名。</span><button class="small ghost" data-flag="">我想分享</button>'
        : `<button class="small ghost" data-flag="listener">今天想當聽眾</button>${st.my_flag === 'later' ? '<span class="pill later">待補名單</span>' : ''}`}</div>` : '';
    const settled = st.settle;
    const award = (name, arr) => `<div class="s"><span class="small">${esc(name)}</span><b style="font-size:1rem">${arr && arr.length ? arr.map(x => esc(x.nick)).join('、') : '本場未達成'}</b></div>`;
    box.innerHTML = `
      ${settled ? `<div class="card" style="background:#F4EBD6"><b>成績已結算</b>${settled.early ? `（主持人提早結算，${settled.count} 個主題）` : ''}<div class="stat" style="margin-top:8px">${award(st.award_names[0], settled.fast)}${award(st.award_names[1], settled.master)}${award(st.award_names[2], settled.king)}</div></div>` : ''}
      ${turnHtml}
      ${card ? cellsHtml : `<div class="card small muted center" style="margin:10px 0">${st.status === 'picking' ? '' : '你這場是旁觀者（沒有鎖定卡片），仍可在自由分享時間分享。'}</div>`}
      ${card ? `<p class="center"><b>${st.my_lines}</b> 條線　<span class="small muted">（亮格 ${card.filter(id => settledCalled.includes(id)).length}）</span>${settled ? '<span class="small muted">　淡藍框＝自由分享時新亮的回憶</span>' : ''}</p>` : ''}
      ${flags}
      <div class="stat" style="margin:12px 0">${st.threshold ? `<div class="s"><span class="small">有效主題</span><b>${st.distinct}／${st.threshold}</b></div><div class="s"><span class="small">已說故事</span><b>${st.shared_count} 人</b></div>` : `<div class="s"><span class="small">已說故事</span><b>${st.players - st.remaining}／${st.players} 人</b></div><div class="s"><span class="small">亮過的主題</span><b>${st.distinct} 個</b></div>`}</div>
      ${!st.threshold && st.status === 'playing' ? '<p class="small muted center">每個人都講完一輪就結算。</p>' : ''}
      ${st.top && st.top.length ? `<h3>${settled ? '最終排名' : '目前前五名'}</h3><ol class="rank">${st.top.map(r => `<li><b>${r.rank}</b><span class="grow">${esc(r.nick)}</span><span>${r.lines} 線</span></li>`).join('')}</ol>` : ''}
      ${st.recent?.length ? `<h3>公布紀錄</h3><ul class="small">${st.recent.map(r => `<li>${esc(r.nick || '—')}：${esc(T[r.topic_id]?.title)}${r.new ? '' : '（重複，不加分）'}${r.phase === 'free' ? '（自由分享）' : ''}</li>`).join('')}</ul>` : ''}`;
    if (card && st.my_turn && t?.state !== 'sharing') $$('.cell', box).forEach(c => c.onclick = () => { pending = card[+c.dataset.i]; drawGame(box); });
    $$('[data-pick]', box).forEach(b => b.onclick = () => { pending = b.dataset.pick; drawGame(box); });
    $('#share') && ($('#share').onclick = async () => { try { await rpc('bingo_choose', P({ p_topic: pending })); toast('已送出，請開始分享！'); load(); } catch (e) { toast(errMsg(e), 'err'); } });
    $('#skip') && ($('#skip').onclick = async () => { if (!confirm('先跳過？你會進入待補名單，之後還有機會。')) return; try { await rpc('bingo_skip', P()); pending = null; load(); } catch (e) { toast(errMsg(e), 'err'); } });
    $$('[data-flag]', box).forEach(b => b.onclick = async () => { try { await rpc('bingo_set_flag', P({ p_flag: b.dataset.flag || null })); load(); } catch (e) { toast(errMsg(e), 'err'); } });
    if (!st.my_turn) pending = null; else if (!pending && st.my_choice) pending = st.my_choice;
  }
  load();
  const tick = setInterval(() => { if (st?.turn?.deadline && !$('.cell.sel')) drawGame($('#bbody')); }, 1000);
  const off = onPulse(t => { if (['bingo', '*', 'tick'].includes(t)) load(); });
  return () => { off(); clearInterval(tick); };
}
function popBingo() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { toast('BINGO！完成新的一條線'); return; }
  const p = $('#pop'); p.classList.add('show'); setTimeout(() => p.classList.remove('show'), 1400);
}

/* ---------- 拾光回憶大挑戰 ---------- */
function renderQuiz() {
  let st = null, sending = false, scene = '', editing = false, pickAv = null, pickNick = null, myChoice = null, failed = null, lost = '', shownAt = '';
  view.innerHTML = `<div id="qbody" class="qz"><p class="muted">載入中…</p></div>`;
  let seq = 0;
  async function load(quiet = false) {
    const n = ++seq;
    try { const r = await rpc('quiz_state2', P()); if (n !== seq) return; const old = st; st = r; syncClock(st?.now); extended(old); draw(); }
    catch (e) { if (!quiet) toast(errMsg(e), 'err'); }
  }
  // 主持人按了「再給 15 秒」：清掉「時間已經到了」的提示，還沒作答的人可以再按
  function extended(old) {
    if (!old || !st || old.id !== st.id || old.idx !== st.idx || old.status !== 'open' || st.status !== 'open' || old.paused || st.paused || Date.parse(st.deadline) - Date.parse(old.deadline) < 1000) return;
    failed = null; lost = ''; scene = '';
    if (st.can_answer && !chosen()) toast('主持人多給 15 秒，還可以作答！');
  }
  // 記住「哪一題」選了什麼，漏掉一次揭曉通知時，下一題才不會誤顯示成已作答
  const qid = () => st ? st.id + '|' + st.idx : '';
  const chosen = () => st?.my_answer?.choice || (myChoice?.q === qid() ? myChoice.c : '');
  // 伺服器確認收到才算「已鎖定」；送出中、送出失敗都要讓玩家看得到
  const confirmed = () => !!st?.my_answer || (myChoice?.q === qid() && myChoice.ok);
  const failMsg = () => failed?.q === qid() ? failed.text : '';
  const box = () => $('#qbody');
  function sceneKey() {
    if (!st) return 'none';
    if (!st.joined || editing) return 'join';
    return [st.status, st.idx, st.status === 'open' ? chosen() + (chosen() ? (confirmed() ? '!' : '?') : failMsg()) + (st.can_answer ? 'c' : '') : '', st.paused ? 'p' : ''].join('|');
  }
  function draw() {
    const b = box(); if (!b) return;
    const k = sceneKey();
    if (k === scene) return patch();
    scene = k;
    const at = st ? st.status + st.idx : ''; if (at !== shownAt) { shownAt = at; window.scrollTo(0, 0); }   // 換題、揭曉、頒獎時回到最上面
    const sh = (h, p) => `<div class="center waitbox"><h1>${h}</h1><p>${p}</p></div>`;
    if (!st) { b.innerHTML = sh('拾光回憶大挑戰', '挑戰還沒開始。<br>主持人開場後這裡會自動更新。'); return; }
    if (!st.joined || editing) return drawJoin(b);
    const q = st.question;
    if (st.status === 'lobby' || !q) return drawLobby(b);
    if (st.status === 'ended') return drawEnd(b);
    if (st.status === 'open') return drawOpen(b, q);
    if (st.status === 'closed') { b.innerHTML = head(q) + sh('時間到！', '看大螢幕，答案馬上揭曉。'); return; }
    if (st.status === 'revealed') return drawReveal(b, q);
  }
  function patch() {
    if (!st) return;
    const n = $('#qzPlayers'); if (n) n.textContent = st.players;
    const r = $('#qzRoster'); if (r && st.roster) r.innerHTML = rosterHTML(st.roster);
    const a = $('#qzAns'); if (a) a.textContent = st.answered;
  }
  const head = q => `<div class="qz-head"><span>${q ? (q.usage === 'practice' ? '練習題，不計分' : `第 ${q.number}／${st.main_q} 題`) : ''}</span><span>${(st.my_total || 0).toLocaleString()} 分</span></div>`;
  const rosterHTML = list => list.slice(0, 40).map(p => `<span class="qz-chip"><span class="qz-ava">${avatarSVG(p.avatar)}</span><span class="n">${esc(p.nick)}</span></span>`).join('') + (list.length > 40 ? `<span class="qz-chip">＋${list.length - 40}</span>` : '');

  function drawJoin(b) {
    pickAv = me.char || st.my_avatar || 'a1';
    pickNick = pickNick ?? (st.joined ? st.my_nick : st.default_nick || '');
    if (st.status === 'ended') { b.innerHTML = `<div class="center waitbox"><h1>這場挑戰已經結束</h1></div>`; return; }
    b.innerHTML = `<div class="qz-join">
      <h1>${editing ? '換暱稱或角色' : '拾光回憶大挑戰'}</h1>
      <div class="qz-preview"><span class="qz-ava xl pop">${avatarSVG(pickAv)}</span><div class="qz-pname">${esc(pickNick || '你的暱稱')}</div><div class="muted small">${esc(avatar(pickAv).name)}</div></div>
      <label for="qzNick">遊戲暱稱</label>
      <input id="qzNick" maxlength="12" value="${esc(pickNick)}" placeholder="例如：沙龍小天王">
      <button type="button" id="qzRoll" class="ghost" style="width:100%;margin-top:14px">${me.char ? '換一顆扭蛋' : '抽一顆扭蛋當角色'}</button>
      <button id="qzGo" class="qz-btn">${editing ? '儲存' : '就是我了，加入！'}</button>
      ${editing ? '<button id="qzCancel" class="ghost" style="width:100%;margin-top:8px">取消</button>' : ''}
      ${!st.joined && st.status !== 'lobby' && st.idx >= 0 ? '<p class="small muted center">遊戲進行中，加入後從下一題開始作答。</p>' : ''}
      <p class="small muted center">答對又越快，分數越高（每題 500～1000 分）。</p></div>`;
    $('#qzNick').oninput = e => { pickNick = e.target.value; $('.qz-pname').textContent = pickNick || '你的暱稱'; };
    $('#qzRoll').onclick = openGacha;
    $('#qzGo').onclick = async () => {
      const nk = ($('#qzNick').value || '').trim(); if (!nk) return toast('先取個暱稱吧', 'err');
      $('#qzGo').disabled = true;
      try { await rpc('quiz_join3', P({ p_nick: nk })); editing = false; scene = ''; await load(); }
      catch (e) { toast(errMsg(e), 'err'); $('#qzGo').disabled = false; }
    };
    $('#qzCancel') && ($('#qzCancel').onclick = () => { editing = false; scene = ''; draw(); });
  }
  function drawLobby(b) {
    b.innerHTML = `<div class="center qz-lobby">
      <div class="qz-ava xl">${avatarSVG(st.my_avatar)}</div>
      <h2>${esc(st.my_nick)}</h2>
      <p class="qz-ok">你已進入遊戲！</p>
      <div class="qz-count"><b id="qzPlayers">${st.players}</b><span>位玩家已加入</span></div></div>
      <div class="qz-roster" id="qzRoster">${rosterHTML(st.roster || [])}</div>
      <p class="qz-hint">看大螢幕，題目會出現在這裡。<button class="link" id="qzEdit">換暱稱或角色</button></p>`;
    $('#qzEdit').onclick = () => { editing = true; pickAv = st.my_avatar; pickNick = st.my_nick; scene = ''; draw(); };
  }
  function drawOpen(b, q) {
    const my = chosen();
    if (my) {
      const i = q.options.findIndex(o => o.id === my);
      if (!confirmed()) {
        b.innerHTML = head(q) + `<div class="qz-lock qz-sending" role="status" style="--c:${QCOL[i]?.[0] || '#333'}"><h1>送出中…</h1><div class="qz-locked"><div class="qz-shape">${QCOL[i]?.[1] || ''}</div><p class="${[...(q.options[i]?.text || '')].length > 7 ? 't' : ''}">${esc(q.options[i]?.text || '')}</p></div><p class="small" id="qzSlow"></p></div>`;
        return;
      }
      b.innerHTML = head(q) + `<div class="qz-lock" style="--c:${QCOL[i]?.[0] || '#333'}"><h1>答案已鎖定！</h1><div class="qz-locked"><div class="qz-shape">${QCOL[i]?.[1] || ''}</div><p class="${[...(q.options[i]?.text || '')].length > 7 ? 't' : ''}">${esc(q.options[i]?.text || '')}</p></div><p class="small muted">已作答 <span id="qzAns">${st.answered}</span>／${st.players} 人</p></div>`;
      return;
    }
    const remain = st.deadline ? Math.max(0, (Date.parse(st.deadline) - serverNow()) / 1000) : 0;
    b.innerHTML = head(q) + `<div class="qz-q"><h2>${q.voided ? '<span class="pill later">此題作廢</span><br>' : ''}${esc(q.prompt)}</h2>
        <div class="qz-ring" id="qzBar" style="--p:${Math.min(100, (remain / q.seconds) * 100)}"><span id="qzSec">${st.paused ? '暫停' : Math.ceil(remain)}</span></div></div>
      ${q.image_url ? `<img class="qz-img" src="${esc(q.image_url)}" alt="${esc(q.alt)}">` : ''}
      ${failMsg() ? `<div class="qz-fail" role="alert">${esc(failMsg())}</div>` : ''}
      ${st.can_answer ? `<div class="qz-opts n${q.options.length}${q.options.some(o => [...(o.text || '')].length > 7) ? ' long' : ''}">${q.options.map((o, i) => `<button data-o="${esc(o.id)}" style="--c:${QCOL[i][0]}"><span class="qz-shape">${QCOL[i][1]}</span><span>${esc(o.text)}</span></button>`).join('')}</div>`
        : `<div class="qz-card center">${remain <= 0 ? '時間到！看大螢幕，答案馬上揭曉。' : st.paused ? '主持人暫停中，請稍等。' : '你是中途加入的，從下一題開始作答。'}</div>`}
      <p class="center small muted">已作答 <span id="qzAns">${st.answered}</span>／${st.players} 人</p>`;
    $$('[data-o]', b).forEach(x => x.onclick = async () => {
      if (sending) return; sending = true;
      const c = x.dataset.o, key = qid(), end = Date.parse(st.deadline) + 12000;
      myChoice = { q: key, c, ok: false }; failed = null; navigator.vibrate?.(30); draw();
      const slow = setTimeout(() => { const el = $('#qzSlow'); if (el) el.textContent = '網路比較慢，正在自動重送，請不要離開這個畫面。'; }, 3500);
      let err = null;
      for (let n = 0; n < 3; n++) {
        // 帶題號，延遲的答案不會算到下一題；重送同一題只會算一次
        try { await rpc('quiz_answer4', P({ p_choice: c, p_qkey: q.qkey }), 6000); err = null; break; }
        catch (e) { err = e; }
        if (!/網路不穩/.test(errMsg(err)) || qid() !== key || st.status !== 'open' || serverNow() > end) break;
        await new Promise(res => setTimeout(res, 600));
        if (qid() === key && st.my_answer) { err = null; break; }   // 其實已經收到了，不用再送
      }
      clearTimeout(slow); sending = false;
      if (!err) { if (myChoice?.q === key) myChoice.ok = true; }
      else {
        if (myChoice?.q === key) myChoice = null;
        lost = key;
        const late = serverNow() > Date.parse(st?.deadline || 0) || /TOO_LATE|NOT_OPEN/.test(err.message);
        failed = { q: key, text: late ? '答案沒有送出成功，這題的時間已經到了。' : /PAUSED/.test(err.message) ? '主持人暫停中，答案沒有送出。恢復後請再按一次。' : '送出失敗，請再按一次答案。' };
        if (qid() === key) navigator.vibrate?.([80, 60, 80]);
      }
      draw(); load(true);
    });
  }
  function drawReveal(b, q) {
    myChoice = null;
    const a = st.my_answer, practice = q.usage === 'practice';
    const ok = a?.correct, pts = a?.points || 0;
    const move = st.my_prev_rank && st.my_rank ? st.my_prev_rank - st.my_rank : 0;
    const ci = q.options.findIndex(o => o.id === q.correct);
    b.innerHTML = head(q) + `<div class="qz-result ${a ? (ok ? 'ok' : 'no') : 'none'}">
        <h1>${a ? (ok ? '答對了！' : '差一點！') : lost === qid() ? '答案沒有送到' : '這題沒有作答'}</h1>${!a && lost === qid() ? '<p>剛才網路不穩，這題沒有收到你的答案。請跟主持人說一聲。</p>' : ''}
        ${ok && !practice ? `<div class="qz-plus">+<span id="qzPts">0</span></div>` : ''}
        ${practice ? '<p>練習題不計分，正式開始後就要搶快囉！</p>' : `<p class="qz-rank">${st.my_rank ? `目前第 <b>${st.my_rank}</b> 名` : ''}${move > 0 ? ` <span class="up">▲ ${move}</span>` : move < 0 ? ` <span class="down">▼ ${-move}</span>` : ''}</p>`}
      </div>
      <div class="qz-card"><div class="small muted">正確答案</div><div class="qz-correct" style="--c:${QCOL[ci]?.[0]}"><span class="qz-shape">${QCOL[ci]?.[1] || ''}</span>${esc(q.options[ci]?.text || '')}</div>
        ${q.story ? `<p class="qz-story">${esc(q.story)}</p>` : ''}</div>
      ${!practice && st.top?.length ? `<h3>本題後排行榜</h3><ol class="qz-board">${st.top.map(r => `<li class="${r.member_id === me.member_id ? 'me' : ''}"><b>${r.rank}</b><span class="qz-ava xs">${avatarSVG(r.avatar)}</span><span class="grow">${esc(r.nick)}</span><span>${r.total.toLocaleString()}</span></li>`).join('')}</ol>` : ''}`;
    if (ok && !practice) { countUp($('#qzPts'), 0, pts, 900); confetti({ count: 90 }); navigator.vibrate?.([40, 60, 40]); }
  }
  function drawEnd(b) {
    const r = st.my_rank; document.body.dataset.scene = 'full';
    b.innerHTML = `<div class="center qz-final"><div class="wreath"><span class="qz-ava">${avatarSVG(st.my_avatar)}</span></div>
      <h1>${r ? `第 ${r} 名` : '挑戰結束'}</h1><div class="qz-tot"><span id="qzTot">0</span> 分</div><p class="muted">謝謝你一起回到那些年！</p></div>
      ${st.top?.length ? `<h3>最終排行榜</h3><ol class="qz-board">${st.top.map(x => `<li><b>${x.rank}</b><span class="qz-ava xs">${avatarSVG(x.avatar)}</span><span class="grow">${esc(x.nick)}</span><span>${x.total.toLocaleString()}</span></li>`).join('')}</ol>` : ''}`;
    countUp($('#qzTot'), 0, st.my_total || 0, 1400);
    if (r && r <= 3) confetti({ count: 180, duration: 3200 });
  }
  load();
  const ask = gate(() => load(true), 300, 300);
  const tick = setInterval(() => {
    if (st?.status === 'open' && st.deadline && !st.paused) {
      const q = st.question; const remain = Math.max(0, (Date.parse(st.deadline) - serverNow()) / 1000);
      const bar = $('#qzBar'); if (bar) bar.style.setProperty('--p', Math.min(100, (remain / q.seconds) * 100));
      const s = $('#qzSec'); if (s) s.textContent = Math.ceil(remain);
      if (remain <= 0 && st.can_answer) { st.can_answer = false; scene = ''; draw(); }
      if (chosen() || remain <= 0) ask(5000);   // 作答後慢慢更新已作答人數，也避免漏掉揭曉
    }
  }, 200);
  const off = onPulse(t => { if (t === 'quiz_join') ask(4000); else if (['quiz', '*', 'tick'].includes(t)) ask(); });
  return () => { off(); clearInterval(tick); };
}

/* ---------- Me Time ---------- */
function renderMe() {
  return renderMeTime(view, { nickname: me?.nickname || '', dateText: ev?.date_text || '', eventName: ev?.name || '' });
}

/* ---------- 數字 10 文字雲 ---------- */
function renderCloud() {
  let st = null;
  const ro = secStatus('cloud') === 'view';
  view.innerHTML = `<h1>我們的十年</h1><div id="cbody"><p class="muted">載入中…</p></div>`;
  let seq = 0, sig = '';
  async function load(quiet = false) {
    const n = ++seq;
    try { const r = await rpc('cloud_state', P()); if (n !== seq) return; st = r; draw(); } catch (e) { if (!quiet) toast(errMsg(e), 'err'); }
  }
  function draw() {
    const box = $('#cbody'); if (!box) return;
    // 別人送出詞時只更新人數，不重畫表單，否則正在打的字會被清空
    const s2 = JSON.stringify({ ...st, count: 0 });
    if (s2 === sig && $('#ccount')) { $('#ccount').textContent = st.count; return; }
    sig = s2;
    const sugg = ['青春', '歸屬', '勇氣', '家', '成長', '陪伴'];
    box.innerHTML = `<div class="card stack">
      <h2 class="cq">${esc(st.question)}</h2>
      ${st.locked ? `<p>${st.mine ? `你留下的詞：<b>${esc(st.mine)}</b>` : '<span class="closed">這一輪已截止。</span>'}</p>` : ro ? '' : `
      <form id="cf" class="row"><input id="cw" class="grow" aria-describedby="cwn" placeholder="一個詞（1–8 字）" value="${esc(st.mine || '')}" aria-label="你的詞"><button>${st.mine ? '修改' : '送出'}</button></form>
      <p class="small muted" id="cwn" role="status"></p>
      <div class="topics">${sugg.map(s => `<button type="button" data-s="${s}" class="small">${s}</button>`).join('')}</div>
      <p class="small muted">你的詞會匿名用於投影、海報與電子紀念冊，不會顯示名字。截止前都可以修改。</p>
      ${st.mine ? `<p class="small">目前的詞：<b>${esc(st.mine)}</b>　<button type="button" class="small ghost" id="cdel">撤回</button></p>` : ''}`}
      <p class="center muted">已有 <span id="ccount">${st.count}</span> 位夥伴留下一個詞</p>
    </div>
    ${st.revealed ? `<div class="cloudbox"><canvas id="cv" width="1080" height="864" role="img" aria-label="數字 10 文字雲：${st.words.map(w => `${esc(w.w)} ${w.n} 人`).join('、')}"></canvas></div>
      <button id="cdl" class="big">下載紀念海報</button>` : `<p class="small muted center">文字雲會在活動最後一起揭曉。</p>`}`;
    // 超過 8 個字不截斷，直接提醒並擋下（算法和伺服器一致）
    const MAX = 8, clen = () => [...$('#cw').value.normalize('NFKC').trim().replace(/\s+/g, ' ')].length;
    const count = () => {
      const n = clen(), over = n > MAX, el = $('#cwn');
      el.textContent = over ? `最多 ${MAX} 個字，現在有 ${n} 個字，請刪掉 ${n - MAX} 個字再送出。` : `${n} / ${MAX} 個字`;
      el.classList.toggle('over', over); $('#cw').setAttribute('aria-invalid', over); $('#cf button').disabled = over;
    };
    if ($('#cf')) {
      $('#cw').oninput = count; count();
      $('#cf').onsubmit = async e => {
        e.preventDefault(); const n = clen();
        if (!n) return toast('先寫一個詞吧', 'err');
        if (n > MAX) { count(); return toast(`最多 ${MAX} 個字，請再縮短一點`, 'err'); }
        try { const r = await rpc('cloud_submit', P({ p_word: $('#cw').value })); toast(`已收到你的詞：${r?.word || ''}`); load(); } catch (err) { toast(errMsg(err), 'err'); }
      };
    }
    $$('[data-s]', box).forEach(b => b.onclick = () => { $('#cw').value = b.dataset.s; count(); $('#cw').focus(); });
    $('#cdel') && ($('#cdel').onclick = async () => { try { await rpc('cloud_withdraw', P()); load(); } catch (e) { toast(errMsg(e), 'err'); } });
    if (st.revealed) {
      scene('low'); drawCloud10($('#cv'), st.words, { seed: st.seed, bg: null, range: [0.01, 0.99] });
      $('#cdl').onclick = async e => {
        const btn = e.currentTarget; btn.disabled = true; btn.textContent = '製作中…';
        try {
          const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
          await drawCloud10(c, st.words, { seed: st.seed, title: ev.name, footer: ev.date_text, art: 'img/ui/wide.webp' });
          const b = await new Promise(r => c.toBlob(r, 'image/png')), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = '我們的十年_數字10海報.png'; a.click();
        } catch (err) { toast('海報製作失敗，請再試一次', 'err'); }
        btn.disabled = false; btn.textContent = '下載紀念海報';
      };
    }
  }
  load();
  const ask = gate(() => load(true), 2000, 800);
  return onPulse(t => { if (['cloud', '*', 'tick'].includes(t)) ask(); });
}

/* ---------- 我的拾光 ---------- */
function renderMy() {
  view.innerHTML = `<h1>我的拾光</h1><div id="mbody"><p class="muted">載入中…</p></div>`;
  const ST = { pending: '待審', approved: '已通過', rejected: '未通過', removed: '已下架' };
  async function load() {
    let d, qs;
    try { [d, qs] = await Promise.all([rpc('my_summary', P()), rpc('wall_questions_list', { p_code: EVENT })]); } catch (e) { toast(errMsg(e), 'err'); const b0 = $('#mbody'); if (b0 && !$('#logout')) setTimeout(() => { if (b0.isConnected && !$('#logout')) load(); }, 3000); return; }
    const qt = id => qs.find(q => q.id === id)?.title || '';
    if (!$('#mbody')) return;
    const b = d.bingo, q = d.quiz;
    $('#mbody').innerHTML = `<div class="mychar"><span class="qz-ava lg">${me.char ? avatarSVG(me.char) : ''}</span><div class="grow"><b>${esc(d.nickname)}</b><div class="small muted">${me.char ? esc(avatar(me.char).name) : '還沒抽扭蛋'}</div></div><button class="small ghost" id="myRoll">${me.char ? '換一顆' : '抽扭蛋'}</button></div>
      <div class="card stack" style="margin-top:12px"><h2>我的故事</h2>${d.wall.length ? d.wall.map(p => `<div class="mine">
        <div class="row small"><span class="pill ${p.status}">${ST[p.status] || p.status}</span><span class="muted">${esc(qt(p.question_id))}${p.title ? `・「${esc(p.title)}」` : ''}・${fmtTime(p.at)}</span></div>
        ${p.thumb ? `<img src="${esc(publicUrl(p.thumb))}" alt="" class="qthumb">` : ''}<div class="body">${esc(p.body)}</div>
        <div class="row small muted"><span class="grow">${p.allow_screen ? '可投影' : '不投影'}・${p.allow_book ? '收錄紀念冊' : '不收錄'}</span>
        <a href="#/wall?edit=${p.id}">修改</a><button class="small ghost" data-wd="${p.id}">撤回</button></div></div>`).join('') : '<p class="muted small">還沒有投稿。</p>'}</div>
      <div class="card" style="margin-top:12px"><h2>我的詞</h2><p>${d.word ? `<b class="word">${esc(d.word)}</b>` : '<span class="muted">還沒留下</span>'}</p></div>
      <div class="card" style="margin-top:12px"><h2>遊戲紀錄</h2>
        <p>拾光回憶大挑戰：${q ? `${q.total.toLocaleString()} 分${q.rank ? `，<span class="nb">第 ${q.rank} 名</span>` : ''}` : '尚未開場'}</p></div>
      <p class="small muted" style="margin-top:16px">其他人無法從這裡查出匿名作者。Me Time 的信只在你的手機，不在這裡。</p>
      <button class="ghost small" id="logout">在這台裝置登出</button>`;
    $$('[data-wd]').forEach(x => x.onclick = async () => { if (!confirm('撤回這則故事？投影與牆上都會立即移除。')) return; try { await rpc('wall_withdraw', P({ p_post: x.dataset.wd })); load(); } catch (e) { toast(errMsg(e), 'err'); } });
    $$('[data-pd]').forEach(x => x.onclick = async () => { if (!confirm('撤下這張照片？')) return; try { await rpc('photo_withdraw', P({ p_id: x.dataset.pd })); load(); } catch (e) { toast(errMsg(e), 'err'); } });
    $('#myRoll').onclick = openGacha;
    $('#logout').onclick = () => { if (confirm('登出後，原本的名字不能直接再用，要拿回投稿和分數需請主辦發恢復碼。確定要登出？')) { clearSession(); me = null; gachaSkip = false; location.hash = '#/'; route(); } };
  }
  load();
  const ask = gate(load, 4000, 1500);
  return onPulse(t => { if (['wall', 'album', 'cloud'].includes(t)) ask(); });
}

// 第一次進來先看到「好久不見」；直接點到某一區的連結、或還沒抽扭蛋的人不擋
if (/^#?\/?$/.test(location.hash) && (!me || me.char)) playHello();
boot();
