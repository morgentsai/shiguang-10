import { rpc, EVENT, publicUrl, startRealtime, onPulse, gate, syncClock, serverNow } from './api.js?v=202612301244';
import { $, $$, esc, toast, errMsg, fmtTime, uid, csvCell, downloadText, parseCSV } from './util.js?v=202612301244';
import { drawCloud10 } from './cloud10.js?v=202612301244';

const view = $('#view');
const KK = 'shiguang-host:' + EVENT;
let key = sessionStorage.getItem(KK), ev = null, tab = location.hash.slice(1) || 'ov', off = null, tick = null;
const H = extra => ({ p_code: EVENT, p_key: key, ...extra });
const base = location.href.replace(/host\.html.*$/, '');
const playerUrl = () => base + (EVENT === 'shiguang' ? '' : '?e=' + EVENT);
const screenUrl = () => base + 'screen.html?' + (EVENT === 'shiguang' ? '' : 'e=' + EVENT + '&') + 'k=' + ev.screen_key;
const SEC = [['wall', '那些年，我們的故事'], ['quiz', '拾光回憶大挑戰'], ['metime', '來自十年前的我'], ['cloud', '我們的十年']];
const MODES = [['title', '歡迎／標題'], ['slides', '照片留言輪播'], ['quiz', '回憶大挑戰'], ['metime', '安靜書寫'], ['cloud', '文字雲進度'], ['photo_call', '文字雲揭曉＋合照'], ['farewell', '散場']];
const TABS = [['ov', '總覽與投影'], ['review', '照片與留言'], ['quiz', '回憶大挑戰'], ['cloud', '數字 10'], ['members', '成員'], ['settings', '活動設定']];
const DEFAULT_TOPICS = `第一次出隊\n熬夜開會\n慶功宴\n吃宵夜\t當時最常去哪裡吃？\n練舞\n感動到哭\n畢業典禮\n通識旅行\n隊輔\n夜教\n活動背心\t你還記得背心的顏色嗎？\n社辦\n大合照\n迎新活動\n團康遊戲\n搬器材\n第一次見面\n當年的綽號\n趕工做道具\n場地布置\n活動主題曲\n臨時改流程\n集合遲到\n深夜談心\n難忘的便當\n一起淋雨\n活動彩排\n經典口頭禪\n意外的小插曲\n最後一次活動\n營火晚會\n熬夜趕報告\n最難忘的老師\n生日驚喜\n一起迷路\n第一次上台`;

function qrImg(text, cell = 5) { try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createImgTag(cell, 8); } catch { return ''; } }
// 按鈕按到一半時不要重畫，否則那一下會落空
let down = false, gen = 0;
addEventListener('pointerdown', () => { down = true; }, true);
['pointerup', 'pointercancel'].forEach(t => addEventListener(t, () => setTimeout(() => { down = false; }, 60), true));
const idle = async () => { while (down) await new Promise(r => setTimeout(r, 40)); };
const typing = () => !!document.activeElement?.closest('#tb') && document.activeElement.matches('input:not([type=checkbox]),select,textarea');
// 設定類的更新一個接一個送，避免連續切換時後面的蓋掉前面的
let chain = Promise.resolve();
const inOrder = fn => (chain = chain.then(fn, fn));
async function act(fn, args, okMsg) { try { const r = await rpc(fn, H(args)); if (okMsg) toast(okMsg); return r ?? true; } catch (e) { toast(errMsg(e), 'err'); return null; } }

async function boot() {
  if (!key) return login();
  try { ev = await rpc('host_login', H()); } catch (e) { sessionStorage.removeItem(KK); key = null; return login(errMsg(e)); }
  startRealtime(ev.id, ok => $('#conn').classList.toggle('on', ok));
  window.addEventListener('hashchange', () => { tab = location.hash.slice(1) || 'ov'; route(); });
  $('#logout').onclick = () => { sessionStorage.removeItem(KK); location.reload(); };
  route();
}
function login(msg = '') {
  view.innerHTML = `<form class="card stack" id="lf" style="max-width:420px;margin:40px auto"><h2>主辦登入</h2>${msg ? `<p class="pill later">${esc(msg)}</p>` : ''}
    <label for="pk">主辦密碼</label><input id="pk" type="password" autocomplete="current-password" required><button>登入</button>
    <p class="small muted">密碼只存在這個分頁，關閉分頁後需重新輸入。</p></form>`;
  $('#lf').onsubmit = async e => { e.preventDefault(); key = $('#pk').value.trim(); sessionStorage.setItem(KK, key); boot(); };
}
function route() {
  gen++; if (off) off(); off = null; clearInterval(tick); tick = null;
  view.innerHTML = `<nav class="tabs" style="flex-wrap:wrap">${TABS.map(([k, t]) => `<a class="btn small ${k === tab ? '' : 'ghost'}" href="#${k}">${t}</a>`).join('')}</nav><div id="tb"></div>`;
  ({ ov: tOverview, review: tReview, bingo: tBingo, quiz: tQuiz, cloud: tCloud, members: tMembers, settings: tSettings }[tab] || tOverview)();
}
const sub = (topics, fn, min = 1200) => { const ask = gate(fn, min, 0); off = onPulse(t => { if (topics.includes(t) || t === '*' || t === 'tick') ask(); }); return ask; };

/* ===== 總覽 ===== */
function tOverview() {
  const g = gen; let seq = 0, sig = '';
  const touch = () => { seq++; };   // 剛改過設定：丟掉更早送出的讀取結果
  async function load(quiet = false) {
    const n = ++seq;
    const [o, e] = await Promise.all([rpc('host_overview', H()), rpc('host_login', H())]).catch(x => { if (!quiet) toast(errMsg(x), 'err'); return []; });
    if (!o) return; await idle(); if (g !== gen || n !== seq) return;
    const s = JSON.stringify(e);
    if (quiet && $('.stat') && (s === sig || typing())) { $$('.stat b').forEach((b, i) => { b.textContent = [o.members, o.online, o.cloud][i]; }); return; }
    ev = e; sig = s;
    $('#tb').innerHTML = `<div class="grid2">
      <div class="card stack"><h2>大螢幕現在顯示</h2>
        <div class="modes">${MODES.map(([k, t]) => `<button data-m="${k}" class="${ev.screen_mode === k ? 'on' : ''}">${t}</button>`).join('')}</div>
        <div class="row"><span class="small">輪播內容</span><div class="seg">${[['mix', '全部'], ['photo', '只放有照片的'], ['wall', '只放純文字']].map(([k, t]) => `<button data-so="${k}" class="${(ev.screen_opts?.slides || 'mix') === k ? 'on' : ''}">${t}</button>`).join('')}</div>
        <label class="small">每張秒數 <input type="number" id="secs" min="4" max="30" value="${ev.screen_opts?.secs || 8}" style="width:80px"></label></div>
        <p class="small muted">切換投影只改大螢幕和首頁推薦，不會切走大家手機上的畫面。</p>
        <button class="ghost small" data-m="title">一鍵切回安全的標題頁</button></div>
      <div class="card stack"><h2>現場狀況</h2>
        <div class="stat"><div class="s"><span class="small">已加入</span><b>${o.members}</b></div><div class="s"><span class="small">在線</span><b>${o.online}</b></div><div class="s"><span class="small">文字雲</span><b>${o.cloud}</b></div></div>
</div>
      <div class="card stack"><h2>給大家的入口</h2><div class="qr">${qrImg(playerUrl(), 6)}</div><p><a href="${esc(playerUrl())}" target="_blank" rel="noopener">${esc(playerUrl())}</a></p>
        <p class="small muted">${ev.entry_code ? `入場碼：<b>${esc(ev.entry_code)}</b>` : '不需要入場碼，掃碼後輸入名字即可加入。'}</p></div>
      <div class="card stack"><h2>投影電腦開這個</h2><p class="small">投影頁只能看、不能操作。請只在投影電腦上開，不要分享給參加者。</p>
        <p><a href="${esc(screenUrl())}" target="_blank" rel="noopener">開啟投影頁</a></p><button class="small ghost" id="cp">複製投影網址</button></div>
      <div class="card stack"><h2>各區開放狀態</h2>${SEC.map(([k, t]) => `<div class="row"><span class="grow">${t}</span><select data-sec="${k}" style="width:auto">${[['open', '現在開放'], ['later', '稍後開放'], ['view', '只供瀏覽']].map(([v, l]) => `<option value="${v}" ${(ev.sections[k] || 'open') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`).join('')}
        <label class="check"><input type="checkbox" id="jp" ${ev.join_paused ? 'checked' : ''}> 暫停新成員加入</label></div>
    </div>`;
    $$('[data-m]').forEach(b => b.onclick = () => { touch(); ev.screen_mode = b.dataset.m; inOrder(async () => { await act('host_set_screen', { p_mode: b.dataset.m, p_opts: { ...ev.screen_opts } }, '大螢幕已切換'); load(); }); });
    $$('[data-so]').forEach(b => b.onclick = () => { touch(); ev.screen_opts = { ...ev.screen_opts, slides: b.dataset.so }; inOrder(async () => { await act('host_set_screen', { p_mode: ev.screen_mode, p_opts: ev.screen_opts }); load(); }); });
    $('#secs').onchange = e => { touch(); const v = Math.min(30, Math.max(4, Math.round(+e.target.value) || 8)); e.target.value = v; ev.screen_opts = { ...ev.screen_opts, secs: v }; inOrder(async () => { await act('host_set_screen', { p_mode: ev.screen_mode, p_opts: ev.screen_opts }, '已更新'); load(true); }); };
    $$('[data-sec]').forEach(s => s.onchange = () => { touch(); ev.sections = { ...ev.sections, [s.dataset.sec]: s.value }; inOrder(async () => { await act('host_event_update', { p: { sections: ev.sections } }, '已更新'); load(); }); });
    $('#jp').onchange = e => { touch(); const v = ev.join_paused = e.target.checked; inOrder(() => act('host_event_update', { p: { join_paused: v } }, '已更新')); };
    $('#cp').onclick = () => navigator.clipboard.writeText(screenUrl()).then(() => toast('已複製'));
  }
  load(); sub(['members', 'wall', 'album', 'cloud', 'host', 'event'], () => load(true), 1500);
}

/* ===== 審核 ===== */
function tReview() {
  const g = gen; let sub2 = 'wall', shown = '', sig = '';
  async function load(quiet = false) {
    const box = $('#tb');
    if (shown !== sub2) { shown = sub2; sig = ''; box.innerHTML = `<div class="tabs"><button data-s="wall" class="${sub2 === 'wall' ? 'on' : ''}">照片與留言</button><button data-s="qs" class="${sub2 === 'qs' ? 'on' : ''}">留言題目</button></div><div id="rb"><p class="muted">載入中…</p></div>`; }
    $$('[data-s]', box).forEach(b => b.onclick = () => { sub2 = b.dataset.s; load(); });
    const rb = $('#rb');
    if (sub2 === 'wall') {
      const [posts, qs] = await Promise.all([rpc('host_wall_list', H()), rpc('wall_questions_list', { p_code: EVENT })]).catch(e => (toast(errMsg(e), 'err'), []));
      if (!posts) return; await idle(); if (g !== gen || sub2 !== 'wall') return;
      const s = JSON.stringify([posts, qs]); if (quiet && s === sig) return; sig = s;
      const qt = id => qs.find(q => q.id === id)?.title || '';
      rb.innerHTML = `<p class="small muted">留言送出即上牆，這裡不顯示作者；看到不適合的按「撤下」即可。投影只放作者同意「可投影」的留言。</p>` + (posts.length ? posts.map(p => `<div class="rv"><div class="grow">
        <div class="row small"><span class="pill ${p.status}">${{ pending: '待審', approved: '已通過', rejected: '已退回' }[p.status]}</span><span class="muted">${esc(qt(p.question_id))}${p.title ? `・「${esc(p.title)}」` : ""}・${fmtTime(p.at)}・${p.allow_screen ? '可投影' : '不投影'}・${p.allow_book ? '收錄紀念冊' : '不收錄'}</span>${p.pinned ? '<span class="pill">📌 置頂</span>' : ''}</div>
        ${p.thumb ? `<a href="${esc(publicUrl(p.photo))}" target="_blank" rel="noopener"><img src="${esc(publicUrl(p.thumb))}" alt="" style="width:120px;max-height:120px;object-fit:cover;border-radius:6px;margin-top:6px"></a>` : ''}<div style="white-space:pre-wrap">${esc(p.body)}</div></div>
        <div class="stack" style="min-width:110px">${p.status !== 'approved' ? `<button class="small" data-a="approved" data-id="${p.id}">通過</button>` : `<button class="small ghost" data-a="rejected" data-id="${p.id}">撤下</button>`}
        ${p.status === 'pending' ? `<button class="small ghost" data-a="rejected" data-id="${p.id}">退回</button>` : ''}
        ${p.status === 'approved' ? `<button class="small ghost" data-pin="${p.pinned ? 0 : 1}" data-id="${p.id}">${p.pinned ? '取消置頂' : '置頂'}</button>` : ''}</div></div>`).join('') : '<p class="muted">目前沒有投稿。</p>');
      $$('[data-a]', rb).forEach(b => b.onclick = async () => { await act('host_wall_set', { p_post: b.dataset.id, p_status: b.dataset.a }); load(); });
      $$('[data-pin]', rb).forEach(b => b.onclick = async () => { await act('host_wall_set', { p_post: b.dataset.id, p_status: null, p_pinned: b.dataset.pin === '1' }); load(); });
    } else if (sub2 === 'photo') {
      const ps = await rpc('host_photo_list', H()).catch(e => (toast(errMsg(e), 'err'), []));
      rb.innerHTML = ps.length ? ps.map(p => `<div class="rv"><a href="${esc(publicUrl(p.path))}" target="_blank" rel="noopener"><img src="${esc(publicUrl(p.thumb))}" alt=""></a><div class="grow">
        <div class="row small"><span class="pill ${p.status}">${{ pending: '待審', approved: '已通過', rejected: '已退回', removed: '已下架' }[p.status]}</span>${p.reports ? `<span class="pill later">被回報 ${p.reports} 次</span>` : ''}</div>
        <div class="small">${p.year || '年份未填'}・${esc(p.category)}・${esc(p.caption)}${p.nick ? `・署名 ${esc(p.nick)}` : '・匿名'}</div>
        <div class="small muted">${p.allow_screen ? '可投影' : '不投影'}・${p.download ? '可下載' : '不開放下載'}・${p.allow_book ? '收錄紀念冊' : '不收錄'}</div></div>
        <div class="stack" style="min-width:110px">${p.status !== 'approved' ? `<button class="small" data-p="approved" data-id="${p.id}">通過</button>` : ''}
        ${p.status === 'pending' ? `<button class="small ghost" data-p="rejected" data-id="${p.id}">退回</button>` : ''}
        ${p.status === 'approved' ? `<button class="small warm" data-p="removed" data-id="${p.id}">立即下架</button>` : ''}</div></div>`).join('') : '<p class="muted">目前沒有照片。</p>';
      $$('[data-p]', rb).forEach(b => b.onclick = async () => { await act('host_photo_set', { p_id: b.dataset.id, p_status: b.dataset.p }); load(); });
    } else {
      const qs = await rpc('wall_questions_list', { p_code: EVENT }).catch(e => (toast(errMsg(e), 'err'), null));
      if (!qs || g !== gen || sub2 !== 'qs') return;
      rb.innerHTML = `<div class="card stack"><p class="small muted">停用後停止收新稿，舊稿保留原題。</p>${qs.map((q, i) => `<div class="row" data-q="${q.id}"><input value="${esc(q.title)}" data-t style="max-width:140px"><input class="grow" value="${esc(q.prompt)}" data-p><label class="check"><input type="checkbox" data-a ${q.active ? 'checked' : ''}> 啟用</label></div>`).join('')}
        <div class="row" data-q=""><input placeholder="新題目名稱" data-t style="max-width:140px"><input class="grow" placeholder="題目內容" data-p><label class="check"><input type="checkbox" data-a checked> 啟用</label></div>
        <button id="qsave">儲存題目</button></div>`;
      $('#qsave').onclick = async () => {
        const list = $$('[data-q]', rb).map(r => ({ id: r.dataset.q, title: $('[data-t]', r).value.trim(), prompt: $('[data-p]', r).value.trim(), active: $('[data-a]', r).checked })).filter(x => x.id || (x.title && x.prompt));
        await act('host_wall_questions_save', { p_qs: list }, '已儲存'); load();
      };
    }
  }
  load(); sub(['wall', 'album', 'host'], async () => { if (sub2 !== 'qs') await load(true); });
}

/* ===== 回憶賓果 ===== */
function parseTopics(text) {
  const seen = new Set(), out = [], errs = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const [t, hint = ''] = line.split('\t').map(s => s.trim());
    if (!t) return;
    if (seen.has(t)) { errs.push(`第 ${i + 1} 行「${t}」重複`); return; }
    seen.add(t); out.push({ id: 'T' + String(out.length + 1).padStart(2, '0'), title: t, hint });
  });
  return { topics: out, errs };
}
function tBingo() {
  let d = null, assignSel = '';
  async function load() {
    try { d = await rpc('host_bingo_detail', H()); syncClock(d?.now); } catch (e) { toast(errMsg(e), 'err'); return; }
    draw();
  }
  function draw() {
    const box = $('#tb');
    if (!d || d.status === 'ended') return drawNew(box);
    const T = Object.fromEntries(d.topics.map(t => [t.id, t]));
    const t = d.turn_full; const remain = t?.deadline ? Math.max(0, Math.ceil((Date.parse(t.deadline) - serverNow()) / 1000)) : null;
    const players = d.players;
    const P = { picking: '選卡中', prep: '準備中', playing: '競賽中', settled: '已結算', free: '自由分享', ended: '已結束' };
    let ctl = '';
    if (d.status === 'prep') ctl = `<div class="card stack"><h2>${esc(d.label)}：準備中</h2>${cfgForm(d)}<div class="row"><button id="savecfg" class="ghost">儲存設定</button><button id="open" class="warm">開放選卡（鎖定詞庫）</button></div></div>`;
    else if (d.status === 'picking') ctl = `<div class="card stack"><h2>選卡中</h2><p>已鎖卡 <b>${d.locked_count}</b> 人／已加入 ${players.length} 人</p>
      <p class="small muted">未完成：${players.filter(p => !p.locked).map(p => esc(p.nick) + `(${p.filled}/16)`).join('、') || '無'}。開始後未鎖卡者轉為旁觀者。</p>
      <div class="row"><button id="start" class="warm">正式開始</button></div>
      <details><summary class="small">修改秒數與獎名</summary>${cfgForm(d, true)}<button id="savecfg" class="ghost small">儲存</button></details></div>`;
    else {
      const cands = players.filter(p => !p.shared && p.flag !== 'listener');
      ctl = `<div class="card stack"><div class="row"><h2 class="grow">${P[d.status]}${d.paused ? '（暫停中）' : ''}</h2><button class="small ghost" id="pause">${d.paused ? '▶ 繼續' : '⏸ 暫停'}</button></div>
        <div class="stat"><div class="s"><span class="small">已說故事</span><b>${d.shared_count}／${players.length} 人</b></div><div class="s"><span class="small">${d.threshold ? '有效主題' : '亮過的主題'}</span><b>${d.distinct}${d.threshold ? '／' + d.threshold : ''} 個</b></div>${d.threshold ? '' : `<div class="s"><span class="small">還沒講（講完自動結算）</span><b>${d.remaining}</b></div>`}<div class="s"><span class="small">尚未分享（可點名）</span><b>${cands.length}</b></div></div>
        ${t ? `<div class="card" style="background:#FFF6E8"><div class="small muted">本輪分享者</div><h2>${esc(t.nick)}</h2>
            ${t.topic_id ? `<div class="bigtopic">${esc(T[t.topic_id]?.title)}</div>${d.status === 'playing' && d.called.includes(t.topic_id) ? '<p class="small">（重複主題，不加分）</p>' : ''}` : '<p class="muted">等待對方選詞…</p>'}
            ${remain != null ? `<p>倒數 <b>${remain}</b> 秒</p>` : ''}
            <div class="row">${t.topic_id && t.state !== 'sharing' ? '<button id="go" class="warm">啟動倒數</button>' : ''}
              ${t.topic_id ? '<button id="confirm">確認分享，點亮全場</button>' : ''}
              ${t.state === 'sharing' ? '<button class="ghost small" id="ext">+10 秒</button>' : ''}
              ${t.topic_id ? '<button class="ghost small" id="cancel">取消這個選擇</button>' : ''}
              <button class="ghost small" id="tskip">跳過（進待補名單）</button></div>
            <details class="small"><summary>手機故障？經本人同意代選</summary><div class="topics">${(players.find(p => p.member_id === t.member_id)?.card || d.topics.map(x => x.id)).filter(Boolean).map(id => `<button data-for="${esc(id)}" class="small">${esc(T[id]?.title)}</button>`).join('')}</div></details></div>`
          : `<div class="row"><select id="who" class="grow"><option value="">— 指定下一位 —</option>${players.filter(p => p.flag !== 'listener').map(p => `<option value="${p.member_id}" ${assignSel === p.member_id ? 'selected' : ''}>${esc(p.nick)}${p.shared ? '（已分享）' : p.flag === 'later' ? '（待補）' : ''}${p.online ? '' : '（離線）'}</option>`).join('')}</select>
             <button id="assign">指定</button><button id="rand" class="warm">隨機抽一位</button></div>`}
        <div class="row">${d.status === 'playing' ? '<button class="ghost small" id="settle">以目前成績提早結算</button>' : ''}
          ${d.status === 'settled' ? '<button class="small" id="free">進入自由分享</button>' : ''}
          ${['settled', 'free'].includes(d.status) ? '<button class="ghost small" id="unsettle">取消結算回到競賽</button><button class="ghost small" id="end">結束本場</button>' : ''}
          <button class="ghost small" id="undo">撤銷最後一次公布</button><button class="ghost small" id="csv">匯出成績 CSV</button></div>
        ${d.settle ? `<div class="card" style="background:#F4EBD6"><b>結算${d.settle.early ? `（提早，${d.settle.count} 題）` : ''}</b><br>${d.award_names.map((n, i) => `${esc(n)}：${(d.settle[['fast', 'master', 'king'][i]] || []).map(x => esc(x.nick)).join('、') || '本場未達成'}`).join('<br>')}</div>` : ''}
      </div>`;
    }
    box.innerHTML = `<div class="grid2">${ctl}<div class="card"><h3>玩家（${players.length}）</h3><div class="plist"><table><tr><th>名字</th><th>卡片</th><th>狀態</th><th>線</th><th></th></tr>
      ${players.map(p => `<tr><td>${p.online ? '🟢' : '⚪'} ${esc(p.nick)}</td><td>${p.locked ? '已鎖' : p.filled + '/16'}</td><td class="small">${p.shared ? '已分享' : ''}${p.flag === 'later' ? '待補' : p.flag === 'listener' ? '聽眾' : ''}</td><td>${p.lines}</td>
        <td>${p.locked && ['prep', 'picking'].includes(d.status) ? `<button class="small ghost" data-unlock="${p.member_id}">解鎖</button>` : ''}</td></tr>`).join('')}</table></div>
      <h3>公布紀錄</h3><ol class="small">${d.events.map(e => `<li style="${e.undone ? 'text-decoration:line-through;opacity:.5' : ''}">${esc(e.nick || '')}：${esc(T[e.topic_id]?.title)}${e.phase === 'free' ? '（自由分享）' : ''}</li>`).join('')}</ol>
      <p><button class="ghost small" id="newgame">另開新局</button></p></div></div>`;
    const on = (id, fn) => { const el = $('#' + id); if (el) el.onclick = fn; };
    on('savecfg', saveCfg); on('open', async () => { if (await saveCfg(true) && confirm('開放選卡後就不能再改詞庫與門檻。確定？')) { await act('host_bingo_phase', { p_action: 'open' }, '已開放選卡'); load(); } });
    on('start', async () => { if (confirm(`正式開始？目前 ${d.locked_count} 人已鎖卡，其餘轉為旁觀者。`)) { await act('host_bingo_phase', { p_action: 'start' }, '開始！'); load(); } });
    on('pause', async () => { await act('host_bingo_phase', { p_action: 'pause' }); load(); });
    on('assign', async () => { const v = $('#who').value; if (!v) return toast('請先選一位'); assignSel = ''; await act('host_bingo_assign', { p_member: v }); load(); });
    $('#who') && ($('#who').onchange = e => assignSel = e.target.value);
    on('rand', async () => { const r = await act('host_bingo_assign', { p_member: null }); if (r) toast('抽到 ' + r.nick); load(); });
    on('go', async () => { await act('host_bingo_turn', { p_action: 'start' }); load(); });
    on('ext', async () => { await act('host_bingo_turn', { p_action: 'extend' }); load(); });
    on('cancel', async () => { await act('host_bingo_turn', { p_action: 'cancel_choice' }); load(); });
    on('tskip', async () => { await act('host_bingo_turn', { p_action: 'skip' }); load(); });
    on('confirm', async () => { const b = $('#confirm'); b.disabled = true; const r = await act('host_bingo_confirm', { p_op: uid() }); if (r && !r.dup) toast(r.new ? '已點亮全場' : '重複主題，已記錄發言'); load(); });
    $$('[data-for]').forEach(b => b.onclick = async () => { await act('host_bingo_turn', { p_action: 'choose_for', p_topic: b.dataset.for }); load(); });
    on('undo', async () => { const last = [...d.events].reverse().find(e => !e.undone); if (!last) return toast('沒有可撤銷的紀錄'); if (confirm(`撤銷「${last.nick}：${T[last.topic_id]?.title}」？分數與獎項會重算。`)) { await act('host_bingo_undo', {}, '已撤銷'); load(); } });
    on('settle', async () => { if (confirm(`以目前 ${d.distinct} 個主題提早結算？`)) { await act('host_bingo_phase', { p_action: 'settle_now' }, '已結算'); load(); } });
    on('unsettle', async () => { if (confirm('取消結算，回到競賽？')) { await act('host_bingo_phase', { p_action: 'unsettle' }); load(); } });
    on('free', async () => { await act('host_bingo_phase', { p_action: 'free' }); load(); });
    on('end', async () => { if (confirm('結束本場？成績會保留。')) { await act('host_bingo_phase', { p_action: 'end' }); load(); } });
    on('csv', () => exportBingo(d));
    on('newgame', () => { if (['playing', 'settled'].includes(d.status)) return toast('請先結束本場', 'err'); if (confirm('另開新局？上一局紀錄會保留但不再顯示。')) drawNew(box); });
    $$('[data-unlock]').forEach(b => b.onclick = async () => { await act('host_bingo_unlock', { p_member: b.dataset.unlock }, '已解鎖'); load(); });
  }
  function cfgForm(g, lite = false) {
    return `${lite ? '' : `<label>詞庫（一行一個；可用「主題 Tab 提示」）</label><textarea id="topics" class="code">${esc(g.topics.map(t => t.title + (t.hint ? '\t' + t.hint : '')).join('\n'))}</textarea><p class="small muted" id="tcount">主題數建議比人數多 6 個左右（30 人約 36 個）。</p>
      <label>結算方式</label><select id="thr">${[0, ...Array.from({ length: Math.max(g.topics.length, 16) }, (_, i) => i + 1).filter(x => x >= 10)].map(x => `<option value="${x}" ${x === g.threshold ? 'selected' : ''}>${x ? `第 ${x} 個不同主題結算` : '每個人講完一輪才結算（建議）'}</option>`).join('')}</select>`}
      <label>每人分享秒數</label><input id="secs" type="number" min="5" value="${g.seconds}">
      <label>三個獎名</label><div class="row">${g.award_names.map((n, i) => `<input data-aw="${i}" value="${esc(n)}" class="grow">`).join('')}</div>`;
  }
  async function saveCfg(silent) {
    const aw = $$('[data-aw]').map(i => i.value.trim() || '獎項');
    let topics = null, thr = null;
    if ($('#topics')) {
      const r = parseTopics($('#topics').value); if (r.errs.length) { toast(r.errs[0], 'err'); return false; }
      if (r.topics.length < 16) { toast(`詞庫只有 ${r.topics.length} 個，至少要 16 個`, 'err'); return false; }
      thr = +$('#thr').value; if (!(thr >= 0 && thr <= r.topics.length)) { toast(`結算門檻需介於 1 和 ${r.topics.length}`, 'err'); return false; }
      topics = r.topics;
    }
    const ok = await act('host_bingo_config', { p_topics: topics, p_threshold: thr, p_seconds: +$('#secs').value, p_awards: aw }, silent === true ? null : '已儲存');
    if (ok && silent !== true) load();
    return !!ok;
  }
  function drawNew(box) {
    box.innerHTML = `<div class="card stack"><h2>建立回憶賓果</h2>
      <label>詞庫（一行一個；可用「主題 Tab 提示」）</label><textarea id="ntopics" class="code">${esc(DEFAULT_TOPICS)}</textarea>
      <div class="row"><div class="grow"><label>結算方式</label><select id="nthr"><option value="0" selected>每個人講完一輪才結算（建議）</option><option value="15">第 15 個不同主題結算</option><option value="20">第 20 個不同主題結算</option></select></div><div class="grow"><label>每人秒數</label><input id="nsec" type="number" value="30"></div></div>
      <label class="check"><input type="checkbox" id="ntest"> 這是試玩場（之後再開正式場）</label>
      <button id="ncreate" class="warm">建立（先進入準備階段）</button></div>`;
    $('#ncreate').onclick = async () => {
      const r = parseTopics($('#ntopics').value); if (r.errs.length) return toast(r.errs[0], 'err');
      if (r.topics.length < 16) return toast('至少 16 個詞', 'err');
      const thr = +$('#nthr').value; if (!(thr >= 0 && thr <= r.topics.length)) return toast('門檻需介於 1 和詞數之間', 'err');
      await act('host_bingo_new', { p_topics: r.topics, p_threshold: thr, p_seconds: +$('#nsec').value, p_awards: null, p_test: $('#ntest').checked }, '已建立'); load();
    };
  }
  function exportBingo(d) {
    const aw = d.settle || {}; const has = (k, id) => (aw[k] || []).some(x => x.member_id === id);
    const rows = [['名字', '有效亮格數', '連線數', '名次', '得獎項目', '是否分享']];
    const st = (d.settle_full?.standings) || [];
    d.players.forEach(p => { const s = st.find(x => x.member_id === p.member_id); rows.push([p.nick, s?.hits ?? p.hits, s?.lines ?? p.lines, s?.rank ?? '', ['fast', 'master', 'king'].map((k, i) => has(k, p.member_id) ? d.award_names[i] : '').filter(Boolean).join('、'), p.shared ? '是' : '否']); });
    downloadText('回憶賓果成績.csv', rows.map(r => r.map(csvCell).join(',')).join('\r\n'));
  }
  load(); sub(['bingo', 'members'], load);
  tick = setInterval(() => { if (d?.turn_full?.deadline && !document.activeElement?.matches('select,input,textarea')) draw(); }, 1000);
}

/* ===== 回憶大挑戰 ===== */
const QHEAD = ['question_id', 'usage', 'type', 'prompt', 'A', 'B', 'C', 'D', 'correct', 'seconds', 'image_url', 'alt', 'story'];
function bankToCSV(bank) {
  return [QHEAD, ...bank.map(q => { const o = Object.fromEntries(q.options.map(x => [x.id, x.text])); return [q.qkey, q.usage, q.qtype, q.prompt, o.A || '', o.B || '', o.C || '', o.D || '', q.correct, q.seconds, q.image_url || '', q.alt || '', q.story || '']; })]
    .map(r => r.map(csvCell).join(',')).join('\r\n');
}
function csvToBank(text) {
  const rows = parseCSV(text); if (!rows.length) return { bank: [], errs: ['沒有內容'] };
  const head = rows[0].map(h => h.trim()); const idx = k => head.indexOf(k);
  const errs = [], bank = [];
  rows.slice(1).forEach((r, i) => {
    const g = k => (r[idx(k)] ?? '').replace(/^'(?=[=+\-@])/, '').trim();
    const type = g('type') || 'single';
    const options = type === 'boolean' ? [{ id: 'A', text: g('A') || '是' }, { id: 'B', text: g('B') || '否' }] : ['A', 'B', 'C', 'D'].filter(k => g(k)).map(k => ({ id: k, text: g(k) }));
    const q = { qkey: g('question_id'), usage: g('usage') || 'main', qtype: type, prompt: g('prompt'), options, correct: g('correct').toUpperCase(), seconds: +(g('seconds') || 15), image_url: g('image_url'), alt: g('alt'), story: g('story') };
    if (!q.qkey) errs.push(`第 ${i + 2} 列缺題號`); else if (!q.prompt) errs.push(`第 ${i + 2} 列缺題幹`);
    else if (!options.some(o => o.id === q.correct)) errs.push(`第 ${i + 2} 列正解 ${q.correct || '(空)'} 不在選項中`);
    else if (!['practice', 'main', 'reserve'].includes(q.usage)) errs.push(`第 ${i + 2} 列 usage 需為 practice/main/reserve`);
    if (q.image_url && !/^https:\/\//.test(q.image_url)) errs.push(`第 ${i + 2} 列圖片網址需為 https`);
    bank.push(q);
  });
  const ids = bank.map(b => b.qkey); const dup = ids.find((x, i) => x && ids.indexOf(x) !== i); if (dup) errs.push(`題號 ${dup} 重複`);
  return { bank, errs };
}
function tQuiz() {
  const g = gen; let d = null, bank = null, mode = 'run', seq = 0, sig = '';
  async function load(quiet = false) {
    const n = ++seq; let r;
    try { r = await Promise.all([rpc('host_quiz_detail2', H()), quiet && bank ? bank : rpc('host_quiz_bank', H())]); } catch (e) { if (!quiet) toast(errMsg(e), 'err'); return; }
    await idle(); if (g !== gen || n !== seq) return;
    [d, bank] = r; syncClock(d?.now);
    if (quiet && (mode === 'bank' || typing())) return;   // 編輯題庫時不要重畫，否則還沒儲存的內容會不見
    const s = JSON.stringify([{ ...d, now: 0, answered: 0, dist_live: 0 }, bank]);
    if (quiet && s === sig && $('#qrem')) return patch();
    sig = s; draw();
  }
  const remainNow = () => Math.max(0, Math.ceil((Date.parse(d.deadline) - serverNow()) / 1000));
  function patch() {
    if ($('#qrem')) $('#qrem').textContent = remainNow();
    if ($('#qans')) $('#qans').textContent = `${d.answered}/${d.players}`;
    $$('[data-dist]').forEach(x => { x.textContent = `${d.dist_live?.[x.dataset.dist] || 0} 人`; });
  }
  function draw() {
    const box = $('#tb');
    const main = bank.filter(q => q.usage === 'main' && q.active).length;
    const est = Math.round(5 + bank.filter(q => q.usage !== 'reserve' && q.active).reduce((a, q) => a + q.seconds + 45, 0) / 60);
    box.innerHTML = `<div class="tabs"><button data-m="run" class="${mode === 'run' ? 'on' : ''}">進行控場</button><button data-m="bank" class="${mode === 'bank' ? 'on' : ''}">題庫管理（${main} 題正式題）</button></div><div id="qb"></div>`;
    $$('[data-m]', box).forEach(b => b.onclick = () => { mode = b.dataset.m; draw(); });
    const qb = $('#qb');
    if (mode === 'bank') {
      qb.innerHTML = `<div class="card stack"><p class="small">用 CSV 編輯題庫（可貼到 Google 試算表編輯後再貼回）。usage：practice 練習／main 正式／reserve 備題。type：single 單選／boolean 是非。預估 ${est} 分鐘${est > 25 ? '，<b style="color:var(--orange)">超過 25 分鐘排程</b>' : ''}。</p>
        <textarea id="csv" class="code" style="min-height:320px">${esc(bankToCSV(bank))}</textarea>
        <div class="row"><button id="qsave" class="warm">檢查並儲存</button><button class="ghost" id="qdl">下載 CSV</button><label class="btn ghost">匯入 CSV 檔<input type="file" id="qf" accept=".csv,text/csv" class="hidden"></label></div>
        <div id="qerr" class="small"></div>
        <h3>預覽</h3><ol class="small">${bank.map(q => `<li>[${q.usage}] ${esc(q.prompt)} <span class="muted">（${q.options.map(o => (o.id === q.correct ? '✓' : '') + esc(o.text)).join(' / ')}，${q.seconds} 秒）</span></li>`).join('')}</ol>
        <p class="small muted">題目含正解，請勿把這頁或 CSV 給參加者或投影。進行中的場次不受修改影響（開場時已鎖定題目版本）。</p></div>`;
      $('#qdl').onclick = () => downloadText('拾光回憶大挑戰_題庫.csv', $('#csv').value);
      $('#qf').onchange = async e => { const f = e.target.files[0]; if (f) $('#csv').value = (await f.text()).replace(/^\ufeff/, ''); };
      $('#qsave').onclick = async () => {
        const { bank: nb, errs } = csvToBank($('#csv').value);
        if (errs.length) { $('#qerr').innerHTML = errs.map(e => `<p class="pill later">${esc(e)}</p>`).join(' '); return; }
        const r = await act('host_quiz_save_bank', { p_bank: nb });
        if (r && r.ok === false) { $('#qerr').innerHTML = r.errors.map(e => `<p class="pill later">第 ${e.row} 列：${esc(e.msg)}</p>`).join(' '); return; }
        if (r) { toast(`已儲存 ${r.count} 題`); load(); }
      };
      return;
    }
    if (!d || d.status === 'ended') {
      qb.innerHTML = `${d ? `<div class="card"><h3>上一場最終排名</h3>${rank(d.standings)}<button class="ghost small" id="qcsv">匯出成績 CSV</button></div>` : ''}
        <div class="card stack" style="margin-top:12px"><h2>開一場挑戰</h2><p>題庫目前 ${main} 題正式題、${bank.filter(q => q.usage === 'practice').length} 題練習題，預估 ${est} 分鐘。</p>
        <label class="check"><input type="checkbox" id="streak"> 開啟連對獎勵（連對第 3 題起每題 +50）</label>
        <label class="check"><input type="checkbox" id="qtest"> 試玩場</label>
        <button id="qnew" class="warm">建立並鎖定題目</button></div>`;
      $('#qnew').onclick = async () => { await act('host_quiz_new', { p_streak: $('#streak').checked, p_test: $('#qtest').checked }, '已建立，大家可以加入了'); load(); };
      $('#qcsv') && ($('#qcsv').onclick = () => exportQuiz(d));
      return;
    }
    const q = d.current_full; const remain = d.status === 'open' && d.deadline ? Math.max(0, Math.ceil((Date.parse(d.deadline) - serverNow()) / 1000)) : null;
    const reserves = bank.filter(x => x.usage === 'reserve' && x.active && !(d.sequence_titles || []).some(s => s.qkey === x.qkey));
    qb.innerHTML = `<div class="grid2"><div class="card stack">
      <div class="row"><h2 class="grow">${d.is_test ? '（試玩）' : ''}${{ lobby: '等待開始', open: '作答中', closed: '已截止', revealed: '已揭曉' }[d.status]}</h2><span class="pill">已加入 ${d.players} 人</span></div>
      ${q ? `<p class="small muted">${q.usage === 'practice' ? '練習題' : `第 ${d.question?.number}／${d.main_q} 題`}${d.voided.includes(q.qkey) ? '・已作廢' : ''}</p><h3>${esc(q.prompt)}</h3>
        <ul>${q.options.map(o => `<li>${o.id === q.correct ? '✓ ' : ''}${esc(o.id)}. ${esc(o.text)}　<span class="muted" data-dist="${esc(o.id)}">${d.dist_live?.[o.id] || 0} 人</span></li>`).join('')}</ul>
        ${remain != null ? `<p>剩 <b id="qrem">${remain}</b> 秒${d.paused ? '（暫停中）' : ''}・已答 <span id="qans">${d.answered}/${d.players}</span></p>` : ''}
        ${q.story ? `<p class="small">揭曉補充：${esc(q.story)}</p>` : ''}` : '<p>還沒出題。先讓大家從首頁按「加入挑戰」。</p>'}
      <div class="row">${['lobby', 'revealed'].includes(d.status) && d.has_next ? `<button id="next" class="warm">${d.idx < 0 ? '出第一題' : '下一題'}</button>` : ''}
        ${d.status === 'open' ? `<button id="reveal" class="warm">截止並揭曉</button><button class="ghost small" id="close">只截止</button><button class="ghost small" id="pause">${d.paused ? '▶ 繼續' : '⏸ 暫停'}</button><button class="ghost small" id="ext15">＋再給 15 秒</button>` : ''}
        ${d.status === 'closed' ? '<button id="reveal" class="warm">揭曉答案</button>' : ''}
        ${q && !d.voided.includes(q.qkey) && d.status !== 'lobby' ? '<button class="ghost small" id="void">作廢此題</button>' : ''}
        ${reserves.length && ['lobby', 'revealed'].includes(d.status) ? `<select id="rsv" style="width:auto"><option value="">插入備題…</option>${reserves.map(r => `<option value="${esc(r.qkey)}">${esc(r.prompt.slice(0, 20))}</option>`).join('')}</select>` : ''}
        <button class="ghost small" id="end">結束挑戰</button></div></div>
      <div class="card"><h3>即時排名</h3>${rank(d.standings)}<button class="ghost small" id="qcsv">匯出成績 CSV</button>
        <h3>題目順序</h3><ol class="small">${(d.sequence_titles || []).map((s, i) => `<li style="${i === d.idx ? 'font-weight:700' : ''}${d.voided.includes(s.qkey) ? ';text-decoration:line-through' : ''}">[${s.usage === 'practice' ? '練習' : '正式'}] ${esc(s.prompt)}</li>`).join('')}</ol></div></div>`;
    const on = (id, fn) => { const el = $('#' + id); if (el) el.onclick = fn; };
    on('next', async () => { await act('host_quiz_action', { p_action: 'next' }); load(); });
    on('reveal', async () => { await act('host_quiz_action', { p_action: 'reveal' }); load(); });
    on('close', async () => { await act('host_quiz_action', { p_action: 'close' }); load(); });
    on('pause', async () => { await act('host_quiz_action', { p_action: 'pause' }); load(); });
    on('ext15', async () => { const b = $('#ext15'); b.disabled = true; const r = await act('host_quiz_extend', { p_idx: d.idx }, '已多給 15 秒'); b.disabled = false; if (r) load(); });
    on('void', async () => { const why = prompt('作廢原因（會記在紀錄中）'); if (why == null) return; await act('host_quiz_action', { p_action: 'void', p_arg: why }, '已作廢並重算'); load(); });
    on('end', async () => { if (confirm('結束挑戰並公布最終排名？')) { await act('host_quiz_action', { p_action: 'end' }); load(); } });
    on('qcsv', () => exportQuiz(d));
    $('#rsv') && ($('#rsv').onchange = async e => { if (!e.target.value) return; await act('host_quiz_action', { p_action: 'use_reserve', p_arg: e.target.value }, '已插入為下一題'); load(); });
  }
  const rank = s => s && s.length ? `<ol class="rank">${s.slice(0, 40).map(r => `<li><b>${r.rank}</b><span class="grow">${esc(r.nick)}</span><span>${r.total}</span></li>`).join('')}</ol>` : '<p class="muted small">尚無成績</p>';
  const exportQuiz = d => downloadText('拾光回憶大挑戰_成績.csv', [['名字', '總分', '名次'], ...d.standings.map(r => [r.nick, r.total, r.rank])].map(r => r.map(csvCell).join(',')).join('\r\n'));
  load(); const ask = sub(['quiz', 'quiz_join'], () => load(true), 500);
  tick = setInterval(() => { if (mode === 'run' && d?.status === 'open') { if (!d.paused) patch(); ask(1000); } }, 500);
}

/* ===== 數字 10 ===== */
function tCloud() {
  const g = gen; let seq = 0, sig = '';
  async function load(quiet = false) {
    const n = ++seq;
    let c; try { c = await rpc('host_cloud', H({ p_action: 'list' })); } catch (e) { return quiet || toast(errMsg(e), 'err'); }
    await idle(); if (g !== gen || n !== seq) return;
    const s = JSON.stringify(c); if (quiet && s === sig) return; sig = s;
    $('#tb').innerHTML = `<div class="grid2"><div class="card stack"><h2>我們的十年</h2><p>${esc(c.question)}</p>
      <p>已收 <b>${c.count}</b> 位　狀態：${c.locked ? '已鎖定' : '收件中'}${c.revealed ? '・已揭曉' : ''}</p>
      <div class="row">${c.locked ? '<button class="ghost" data-c="unlock">重新開放填寫</button>' : '<button class="warm" data-c="lock">截止並鎖定</button>'}
        ${c.locked && !c.revealed ? '<button class="warm" data-c="reveal">揭曉（手機與投影同步）</button>' : ''}${c.revealed ? '<button class="ghost" data-c="hide_reveal">收回揭曉</button>' : ''}
        ${c.locked ? '<button class="ghost small" data-c="reshuffle">重新排版</button>' : ''}</div>
      <p class="small muted">鎖定後大家看到的都是同一份詞頻與排版。揭曉前大螢幕只顯示「已有 N 位夥伴留下一個詞」。</p>
      <h3>所有詞（可隱藏不適合的詞）</h3><table>${c.all.map(w => `<tr><td>${esc(w.w)}</td><td>${w.n}</td><td>${w.hidden ? '<button class="small ghost" data-un="' + esc(w.norm) + '">恢復</button>' : '<button class="small ghost" data-hide="' + esc(w.norm) + '">隱藏</button>'}</td></tr>`).join('') || '<tr><td class="muted">還沒有人填</td></tr>'}</table></div>
      <div class="card"><h3>預覽（4:5 海報）</h3><div class="cloudbox"><canvas id="cv" width="1080" height="1350"></canvas></div></div></div>`;
    drawCloud10($('#cv'), c.words, { seed: c.seed, title: ev.name, footer: ev.date_text });
    $$('[data-c]').forEach(b => b.onclick = async () => { await act('host_cloud', { p_action: b.dataset.c }); load(); });
    $$('[data-hide]').forEach(b => b.onclick = async () => { await act('host_cloud', { p_action: 'hide', p_norm: b.dataset.hide }); load(); });
    $$('[data-un]').forEach(b => b.onclick = async () => { await act('host_cloud', { p_action: 'unhide', p_norm: b.dataset.un }); load(); });
  }
  load(); sub(['cloud'], () => load(true), 2000);
}

/* ===== 成員 ===== */
function tMembers() {
  const g = gen; let seq = 0, sig = '';
  async function load(quiet = false) {
    const n = ++seq, ms = await rpc('host_members', H()).catch(e => (quiet || toast(errMsg(e), 'err'), null));
    if (!ms) return; await idle(); if (g !== gen || n !== seq) return;
    const s = JSON.stringify(ms); if (quiet && s === sig) return; sig = s;
    $('#tb').innerHTML = `<div class="card"><p class="small muted">換手機：按「發恢復碼」，請本人在新手機的加入頁輸入（15 分鐘內有效，用過後舊手機自動登出）。</p>
      <table><tr><th>#</th><th>名字</th><th>在線</th><th>加入時間</th><th></th></tr>${ms.map(m => `<tr style="${m.revoked ? 'opacity:.5' : ''}"><td>${m.seq}</td><td>${esc(m.nick)}</td><td>${m.online ? '🟢' : ''}</td><td class="small">${fmtTime(m.joined)}</td>
      <td><button class="small ghost" data-rc="${m.id}">發恢復碼</button> ${m.revoked ? `<button class="small ghost" data-rs="${m.id}">恢復資格</button>` : `<button class="small ghost" data-rv="${m.id}">移除</button>`}</td></tr>`).join('')}</table></div>`;
    $$('[data-rc]').forEach(b => b.onclick = async () => { const r = await act('host_member_action', { p_member: b.dataset.rc, p_action: 'recover' }); if (r) alert('恢復碼：' + r.code + '\n15 分鐘內有效'); });
    $$('[data-rv]').forEach(b => b.onclick = async () => { if (confirm('移除這位成員？（誤入者用）')) { await act('host_member_action', { p_member: b.dataset.rv, p_action: 'revoke' }); load(); } });
    $$('[data-rs]').forEach(b => b.onclick = async () => { await act('host_member_action', { p_member: b.dataset.rs, p_action: 'restore' }); load(); });
  }
  load(); sub(['members'], () => load(true));
}

/* ===== 活動設定 ===== */
function tSettings() {
  $('#tb').innerHTML = `<form class="card stack" id="sf"><h2>活動首頁</h2>
    <label>活動名稱</label><input id="s1" value="${esc(ev.name)}"><label>副標</label><input id="s2" value="${esc(ev.subtitle)}">
    <label>日期時間（空白則隱藏）</label><input id="s3" value="${esc(ev.date_text)}"><label>地點（空白則隱藏）</label><input id="s4" value="${esc(ev.venue)}">
    <label>一段介紹（選填）</label><textarea id="s5">${esc(ev.intro)}</textarea>
    <label>入場碼（空白＝不需要，掃碼輸入名字即可）</label><input id="s6" value="${esc(ev.entry_code)}">
    <label>數字 10 的提問（收到第一個詞後不能改）</label><input id="s7" value="${esc(ev.cloud_question)}">
    <button>儲存</button></form>`;
  $('#sf').onsubmit = async e => { e.preventDefault(); const r = await act('host_event_update', { p: { name: $('#s1').value, subtitle: $('#s2').value, date_text: $('#s3').value, venue: $('#s4').value, intro: $('#s5').value, entry_code: $('#s6').value, cloud_question: $('#s7').value } }, '已儲存'); if (r) { const want = $('#s7').value.trim(); ev = r; if (want && want !== ev.cloud_question) { $('#s7').value = ev.cloud_question; toast('已儲存；但已經有人填詞，數字 10 的提問不能再改', 'err'); } } };
}

boot();
