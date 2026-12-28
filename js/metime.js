// Me Time：所有內容只在這支手機處理，不上傳、不送出、不記錄。
import { $, $$, esc, toast } from './util.js?v=202612281456';

const STYLES = [
  { key: 'youth', name: '青春如昨', ink: '#2B3A2F' },
  { key: 'letter', name: '時光的信', ink: '#4A3426' },
  { key: 'sunset', name: '溫柔歲月', ink: '#fff' },
  { key: 'mount', name: '繼續前行', ink: '#1E2E33' },
  { key: 'plant', name: '靜靜長大', ink: '#3A3A30' },
  { key: 'photo', name: '我的青春', ink: '#fff' },
];
const RATIOS = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080] };
const IDEAS = ['看見現在的你，我最想稱讚你的是……', '原來這十年，我們真的做到了……', '有一件事，希望你永遠不要忘記……', '如果現在的你有點累了，我想告訴你……', '謝謝你一直以來……', '希望未來的你，依然保有……'];
const DKEY = 'shiguang-metime-draft';
const NO_START = '，。、；：？！」』）》〉,.;:?!)%…—';
const SERIF = '"Noto Serif TC","Songti TC",serif';

function drawBg(ctx, W, H, style, photo, dark) {
  const g = (stops, x1 = 0, y1 = 0, x2 = 0, y2 = H) => { const gr = ctx.createLinearGradient(x1, y1, x2, y2); stops.forEach(([o, c]) => gr.addColorStop(o, c)); return gr; };
  ctx.save();
  if (style === 'youth') {
    ctx.fillStyle = g([[0, '#F6EBC8'], [0.55, '#E9EFD7'], [1, '#CFE0C6']]); ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.18; ctx.fillStyle = '#4E7A4A';
    for (let i = 0; i < 26; i++) { const x = (i * 197) % W, y = (i * 131) % (H * 0.5); ctx.beginPath(); ctx.ellipse(x, y, 90 + (i % 5) * 30, 50 + (i % 3) * 20, i, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 0.35; ctx.fillStyle = '#FFF7D6'; ctx.beginPath(); ctx.arc(W * 0.82, H * 0.12, W * 0.12, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'letter') {
    ctx.fillStyle = '#F7F0E1'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(160,120,80,.18)'; ctx.lineWidth = 2;
    for (let y = H * 0.2; y < H * 0.9; y += 64) { ctx.beginPath(); ctx.moveTo(W * 0.08, y); ctx.lineTo(W * 0.92, y); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(162,70,41,.55)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(W * 0.82, H * 0.1, 70, 0, Math.PI * 2); ctx.stroke();
    ctx.font = `700 26px ${SERIF}`; ctx.fillStyle = 'rgba(162,70,41,.6)'; ctx.textAlign = 'center'; ctx.fillText('拾光', W * 0.82, H * 0.1 + 9);
  } else if (style === 'sunset') {
    ctx.fillStyle = g([[0, '#F3A26B'], [0.45, '#E9785A'], [0.62, '#B35B5E'], [1, '#3D4E75']]); ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,230,180,.75)'; ctx.beginPath(); ctx.arc(W / 2, H * 0.6, W * 0.2, Math.PI, 0); ctx.fill();
    ctx.fillStyle = 'rgba(40,55,95,.55)'; ctx.fillRect(0, H * 0.6, W, H * 0.4);
    ctx.strokeStyle = 'rgba(255,220,180,.35)'; ctx.lineWidth = 3; for (let i = 1; i < 9; i++) { ctx.beginPath(); ctx.moveTo(W * 0.3 + i * 8, H * 0.6 + i * 34); ctx.lineTo(W * 0.7 - i * 8, H * 0.6 + i * 34); ctx.stroke(); }
  } else if (style === 'mount') {
    ctx.fillStyle = g([[0, '#E7EEF0'], [1, '#C6D6DA']]); ctx.fillRect(0, 0, W, H);
    const ridge = (y, amp, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += 20) ctx.lineTo(x, y + Math.sin(x / 140 + amp) * 50 + Math.sin(x / 47) * 18); ctx.lineTo(W, H); ctx.fill(); };
    ridge(H * 0.62, 1, 'rgba(120,150,160,.45)'); ridge(H * 0.72, 3, 'rgba(70,100,110,.55)'); ridge(H * 0.82, 5, 'rgba(40,65,72,.7)');
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(W * 0.5, H); ctx.quadraticCurveTo(W * 0.42, H * 0.9, W * 0.52, H * 0.84); ctx.stroke();
  } else if (style === 'plant') {
    ctx.fillStyle = '#FBF6EB'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(80,100,70,.35)'; ctx.fillStyle = 'rgba(80,100,70,.18)'; ctx.lineWidth = 4;
    const stem = (x, y, h, d) => { ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + d * 40, y - h / 2, x + d * 10, y - h); ctx.stroke(); for (let i = 1; i < 6; i++) { const yy = y - (h * i) / 6; ctx.beginPath(); ctx.ellipse(x + d * 20 + (i % 2 ? 30 : -30), yy, 34, 14, (i % 2 ? -0.6 : 0.6), 0, Math.PI * 2); ctx.fill(); } };
    stem(W * 0.12, H, H * 0.35, 1); stem(W * 0.9, H, H * 0.28, -1);
  } else if (style === 'photo') {
    ctx.fillStyle = '#333'; ctx.fillRect(0, 0, W, H);
    if (photo) {
      const s = Math.max(W / photo.width, H / photo.height) * (photo._zoom || 1);
      const w = photo.width * s, h = photo.height * s;
      ctx.drawImage(photo, (W - w) / 2 + (photo._dx || 0) * W, (H - h) / 2 + (photo._dy || 0) * H, w, h);
    }
    ctx.fillStyle = 'rgba(0,0,0,.38)'; ctx.fillRect(0, 0, W, H);
  }
  if (dark) { ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(0, 0, W, H); }
  ctx.restore();
}

// 中文斷行：逐字換行，標點不放行首
function wrap(ctx, text, maxW) {
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const ch of [...para]) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxW && line) {
        if (NO_START.includes(ch)) { line = test; continue; }
        lines.push(line); line = ch;
      } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

function layout(ctx, W, H, o) {
  const pad = W * 0.1, top = o.ratio === '9:16' ? H * 0.22 : H * 0.12, bottom = H * (o.ratio === '9:16' ? 0.86 : 0.88);
  const maxW = W - pad * 2, avail = bottom - top;
  const base = { s: 38, m: 46, l: 54 }[o.fontSize];
  const head = o.head.trim(), sign = o.sign.trim();
  for (let size = base; size >= 26; size -= 2) {
    const lh = size * 1.75;
    ctx.font = `500 ${size}px ${SERIF}`;
    const body = wrap(ctx, o.body.trim(), maxW);
    const headLines = head ? wrap(ctx, head, maxW) : [];
    const total = (headLines.length + body.length) * lh + (head ? lh * 0.6 : 0) + 220;
    if (total <= avail) return { size, lh, body, headLines, pad, top, bottom, maxW, total };
  }
  return null;
}

export function renderMeTime(view, ctxInfo) {
  let st = { step: 'intro', style: 'letter', ratio: '9:16', fontSize: 'm', pos: 'center', dark: false, head: '親愛的自己，我是十年前的你。', body: '', sign: '來自十年前的我', nick: ctxInfo.nickname || '', showNick: false, showDate: true, persist: false };
  let photo = null;
  try { const d = JSON.parse(localStorage.getItem(DKEY) || 'null'); if (d && d.exp > Date.now()) Object.assign(st, d.st, { step: 'write', persist: true }); else localStorage.removeItem(DKEY); } catch {}
  const save = () => { if (st.persist) localStorage.setItem(DKEY, JSON.stringify({ exp: Date.now() + 24 * 3600e3, st: { ...st, step: undefined } })); };
  const before = e => { if (st.body.trim()) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', before);
  document.body.classList.add('quiet');

  function draw() {
    if (st.step === 'intro') {
      view.innerHTML = `<div class="stack center" style="padding-top:24px">
        <div class="en" style="font-family:var(--serif);font-style:italic;color:var(--orange)">A Message From My Younger Self</div>
        <h1>來自十年前的我</h1>
        <p style="font-family:var(--serif);line-height:2.2;color:var(--green2)">先把時間留給自己。<br>試著回想十年前，那個還在通識的你。<br>那時候的你喜歡什麼？相信什麼？對未來有什麼想像？<br>如果那個你能走過這十年，看見你一路經歷的事，<br>你覺得，當年的自己會想對現在的你說些什麼？</p>
        <button id="go" class="warm">開始與自己對話</button>
        <p class="small muted">這封信不用交，也不會投影。所有內容只在你的手機上，不會上傳。</p>
        <button class="ghost small" id="skip">略過引導</button></div>`;
      $('#go').onclick = $('#skip').onclick = () => { st.step = 'write'; draw(); };
      return;
    }
    if (st.step === 'write') {
      view.innerHTML = `<h1>寫給今天的自己</h1>
      <div class="card stack">
        <label for="mh">信首（可修改或清空）</label><input id="mh" value="${esc(st.head)}">
        <label for="mb">正文（建議 60–180 字）</label><textarea id="mb" class="letter">${esc(st.body)}</textarea>
        <div class="row small muted" style="justify-content:space-between"><span id="mc"></span><button type="button" class="small ghost" id="idea">給我一點靈感</button></div>
        <div id="ideaBox"></div>
        <label for="ms">落款</label><input id="ms" value="${esc(st.sign)}">
        <label class="check"><input type="checkbox" id="mn" ${st.showNick ? 'checked' : ''}> 在卡上署名</label>
        <input id="mnick" value="${esc(st.nick)}" placeholder="署名（選填）" class="${st.showNick ? '' : 'hidden'}">
        <label class="check"><input type="checkbox" id="mp" ${st.persist ? 'checked' : ''}> 在這台裝置暫存文字 24 小時（共用手機請勿勾選）</label>
        <div class="row"><button id="next" class="grow">挑選卡面風格 →</button><button class="ghost small" id="clr">清除草稿</button></div>
        <p class="small muted">預設只存在記憶體，離開頁面會遺失。</p>
      </div>`;
      const cnt = () => { const n = [...$('#mb').value.trim()].length; $('#mc').textContent = `${n} 字${n > 0 && n < 60 ? '（可以再多寫一點）' : n > 180 ? '（字數較多，會自動縮小字級或建議分頁）' : ''}`; };
      const sync = () => { st.head = $('#mh').value; st.body = $('#mb').value; st.sign = $('#ms').value; st.nick = $('#mnick').value; st.showNick = $('#mn').checked; save(); };
      $$('input,textarea', view).forEach(i => i.addEventListener('input', () => { sync(); cnt(); }));
      $('#mn').onchange = () => { sync(); $('#mnick').classList.toggle('hidden', !st.showNick); };
      $('#mp').onchange = () => { st.persist = $('#mp').checked; if (st.persist) save(); else localStorage.removeItem(DKEY); };
      cnt();
      $('#idea').onclick = () => {
        const s = IDEAS[Math.floor(Math.random() * IDEAS.length)];
        $('#ideaBox').innerHTML = `<div class="note"><div class="body">${esc(s)}</div><button class="small" id="ins">插入到正文</button></div>`;
        $('#ins').onclick = () => { const t = $('#mb'); const p = t.selectionStart ?? t.value.length; t.value = t.value.slice(0, p) + s.replace('……', '') + t.value.slice(p); sync(); cnt(); $('#ideaBox').innerHTML = ''; t.focus(); };
      };
      $('#clr').onclick = () => { if (!confirm('清除草稿？已下載的圖片不受影響。')) return; st.body = ''; st.head = '親愛的自己，我是十年前的你。'; st.sign = '來自十年前的我'; photo = null; localStorage.removeItem(DKEY); draw(); };
      $('#next').onclick = () => { sync(); if (!st.body.trim()) { toast('先寫幾句話吧'); return; } st.step = 'style'; draw(); };
      return;
    }
    if (st.step === 'style') {
      view.innerHTML = `<h1>挑選風格</h1>
        <div class="styles">${STYLES.map(s => `<button data-s="${s.key}" class="${st.style === s.key ? 'on' : ''}"><canvas width="180" height="240" data-th="${s.key}"></canvas><span class="small">${s.name}</span></button>`).join('')}</div>
        <div id="photoBox" class="card stack ${st.style === 'photo' ? '' : 'hidden'}" style="margin-top:10px">
          <p class="small">從你的手機選一張照片當背景，只在本機處理，不會上傳。</p><input type="file" accept="image/*" id="mf">
          <div class="row small"><label>縮放 <input type="range" id="zm" min="1" max="2.5" step="0.05" value="${photo?._zoom || 1}"></label><label>左右 <input type="range" id="dx" min="-0.4" max="0.4" step="0.01" value="${photo?._dx || 0}"></label><label>上下 <input type="range" id="dy" min="-0.4" max="0.4" step="0.01" value="${photo?._dy || 0}"></label></div></div>
        <div class="card stack" style="margin-top:10px">
          <div class="row"><span class="small">比例</span><div class="seg">${Object.keys(RATIOS).map(r => `<button data-r="${r}" class="${st.ratio === r ? 'on' : ''}">${r}</button>`).join('')}</div></div>
          <div class="row"><span class="small">字級</span><div class="seg">${[['s', '小'], ['m', '中'], ['l', '大']].map(([k, t]) => `<button data-f="${k}" class="${st.fontSize === k ? 'on' : ''}">${t}</button>`).join('')}</div>
            <span class="small">位置</span><div class="seg">${[['top', '上'], ['center', '中'], ['bottom', '下']].map(([k, t]) => `<button data-p="${k}" class="${st.pos === k ? 'on' : ''}">${t}</button>`).join('')}</div></div>
          <label class="check"><input type="checkbox" id="dk" ${st.dark ? 'checked' : ''}> 背景調暗</label>
          <label class="check"><input type="checkbox" id="sd" ${st.showDate ? 'checked' : ''}> 顯示活動日期與紀念標誌</label>
        </div>
        <div class="preview-box" style="margin-top:12px"><canvas id="pv"></canvas></div>
        <p class="small muted center" id="pvmsg"></p>
        <div class="row" style="margin-top:12px"><button class="ghost" id="back">← 重新編輯</button><button id="dl" class="warm grow">下載紀念卡</button></div>
        <div id="dlmore"></div>`;
      $$('[data-th]').forEach(c => { const x = c.getContext('2d'); drawBg(x, 180, 240, c.dataset.th, photo, false); if (c.dataset.th === 'photo' && !photo) { x.fillStyle = '#fff'; x.font = '16px sans-serif'; x.textAlign = 'center'; x.fillText('選自己的照片', 90, 125); } });
      $$('[data-s]').forEach(b => b.onclick = () => { st.style = b.dataset.s; save(); draw(); });
      $$('[data-r]').forEach(b => b.onclick = () => { st.ratio = b.dataset.r; save(); draw(); });
      $$('[data-f]').forEach(b => b.onclick = () => { st.fontSize = b.dataset.f; save(); draw(); });
      $$('[data-p]').forEach(b => b.onclick = () => { st.pos = b.dataset.p; save(); draw(); });
      $('#dk').onchange = e => { st.dark = e.target.checked; preview(); };
      $('#sd').onchange = e => { st.showDate = e.target.checked; preview(); };
      $('#mf').onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        try { photo = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { photo = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(f); }).catch(() => null); }
        if (!photo) toast('這張照片無法讀取，請換一張', 'err'); draw();
      };
      ['zm', 'dx', 'dy'].forEach(id => { const el = $('#' + id); el.oninput = () => { if (!photo) return; photo['_' + (id === 'zm' ? 'zoom' : id)] = +el.value; preview(); }; });
      $('#back').onclick = () => { st.step = 'write'; draw(); };
      $('#dl').onclick = download;
      preview();
    }
  }
  async function render(page = null) {
    try { await document.fonts.load(`500 40px "Noto Serif TC"`); await document.fonts.load(`700 40px "Noto Serif TC"`); } catch {}
    const [W, H] = RATIOS[st.ratio];
    const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
    const sty = STYLES.find(s => s.key === st.style);
    drawBg(ctx, W, H, st.style, photo, st.dark);
    const ink = st.dark && sty.ink !== '#fff' ? '#fff' : sty.ink;
    let L = layout(ctx, W, H, { ...st, body: page ?? st.body });
    if (!L) return { canvas: null };
    ctx.fillStyle = ink; ctx.textBaseline = 'top';
    let y = st.pos === 'top' ? L.top : st.pos === 'bottom' ? L.bottom - L.total + 160 : L.top + (L.bottom - L.top - L.total) / 2 + 80;
    ctx.font = `700 ${Math.round(L.size * 1.05)}px ${SERIF}`; ctx.textAlign = 'left';
    for (const l of L.headLines) { ctx.fillText(l, L.pad, y); y += L.lh; }
    if (L.headLines.length) y += L.lh * 0.6;
    ctx.font = `500 ${L.size}px ${SERIF}`;
    for (const l of L.body) { ctx.fillText(l, L.pad, y); y += L.lh; }
    y += L.lh * 0.6; ctx.textAlign = 'right';
    const sign = [st.sign.trim(), st.showNick && st.nick.trim() ? st.nick.trim() : ''].filter(Boolean).join('　');
    if (sign) { ctx.font = `500 ${Math.round(L.size * 0.9)}px ${SERIF}`; ctx.fillText(sign, W - L.pad, y); }
    ctx.textAlign = 'center'; ctx.globalAlpha = 0.8;
    ctx.font = `italic 500 28px ${SERIF}`; ctx.fillText('A Message From My Younger Self', W / 2, H * (st.ratio === '9:16' ? 0.9 : 0.92));
    if (st.showDate) { ctx.font = `500 24px ${SERIF}`; ctx.fillText(['拾光｜我們的十年', ctxInfo.dateText].filter(Boolean).join('・'), W / 2, H * (st.ratio === '9:16' ? 0.93 : 0.955)); }
    ctx.globalAlpha = 1;
    return { canvas: c };
  }
  function splitPages() {
    // 文字太長時，依段落/句號分成多張
    const parts = st.body.trim().split(/(?<=[。！？\n])/); const pages = []; let cur = '';
    const [W, H] = RATIOS[st.ratio]; const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
    for (const p of parts) { const t = cur + p; if (layout(ctx, W, H, { ...st, body: t })) cur = t; else { if (cur) pages.push(cur); cur = p; } }
    if (cur) pages.push(cur);
    return pages;
  }
  async function preview() {
    const r = await render(); const pv = $('#pv'); if (!pv) return;
    if (r.canvas) { pv.width = r.canvas.width; pv.height = r.canvas.height; pv.getContext('2d').drawImage(r.canvas, 0, 0); $('#pvmsg').textContent = '預覽與下載的圖片完全相同。'; }
    else { const pages = splitPages(); $('#pvmsg').textContent = `文字較長，已達可讀的最小字級。下載時會分成 ${pages.length} 張，不會截掉任何字。`; const r2 = await render(pages[0]); if (r2.canvas) { pv.width = r2.canvas.width; pv.height = r2.canvas.height; pv.getContext('2d').drawImage(r2.canvas, 0, 0); } }
  }
  async function download() {
    let r = await render(); let list = [];
    if (r.canvas) list = [r.canvas]; else { for (const p of splitPages()) { const x = await render(p); if (x.canvas) list.push(x.canvas); } }
    const box = $('#dlmore'); box.innerHTML = '';
    for (let i = 0; i < list.length; i++) {
      const blob = await new Promise(res => list[i].toBlob(res, 'image/png'));
      const url = URL.createObjectURL(blob); const name = `來自十年前的我_${st.ratio.replace(':', 'x')}${list.length > 1 ? '_' + (i + 1) : ''}.png`;
      try { const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); } catch {}
      box.insertAdjacentHTML('beforeend', `<p class="small">如果沒有自動下載：<a href="${url}" target="_blank" rel="noopener">開啟第 ${i + 1} 張原尺寸圖</a>，長按圖片選「儲存」。</p>`);
    }
    box.insertAdjacentHTML('beforeend', '<p class="small muted">LINE、Messenger 等 App 內建瀏覽器若無法下載，請改用 Safari 或 Chrome 開啟。下載成功後請先到相簿確認，再按「重新編輯 → 清除草稿」。</p>');
    toast('紀念卡已產生');
  }
  draw();
  return () => { window.removeEventListener('beforeunload', before); document.body.classList.remove('quiet'); };
}
