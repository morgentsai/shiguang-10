// Me Time：所有內容只在這支手機處理，不上傳、不送出、不記錄。
import { $, $$, esc, toast } from './util.js?v=202612281605';

const STYLES = [
  { key: 'campus', name: '校園時光', ink: '#3A2E25', img: 'bg1' },
  { key: 'grad', name: '畢業那天', ink: '#2C3440', img: 'bg2' },
  { key: 'banyan', name: '老樹下', ink: '#3D3122', img: 'bg3' },
  { key: 'night', name: '月光晚安', ink: '#2E2A3F', img: 'bg4' },
  { key: 'pond', name: '池畔午後', ink: '#2B3A2F', img: 'bg5' },
  { key: 'ride', name: '青春出發', ink: '#4A2C2C', img: 'bg6' },
  { key: 'photo', name: '我的青春', ink: '#fff' },
];
const IMGS = {};
const imgReady = Promise.all(STYLES.filter(s => s.img).map(s => new Promise(res => { const i = new Image(); i.onload = () => { IMGS[s.key] = i; res(); }; i.onerror = res; i.src = `img/metime/${s.img}.jpg`; })));
const RATIOS = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080] };
const IDEAS = ['看見現在的你，我最想稱讚你的是……', '原來這十年，我們真的做到了……', '有一件事，希望你永遠不要忘記……', '如果現在的你有點累了，我想告訴你……', '謝謝你一直以來……', '希望未來的你，依然保有……'];
const DKEY = 'shiguang-metime-draft';
const NO_START = '，。、；：？！」』）》〉,.;:?!)%…—';
const SERIF = '"Noto Serif TC","Songti TC",serif';

// 插畫背景：寬度貼齊；比例較矮時保留上下的插畫，從中間空白處接起來
function drawIllus(ctx, W, H, img) {
  const s = W / img.width, h = img.height * s;
  if (h <= H + 1) { const s2 = Math.max(W / img.width, H / img.height), w2 = img.width * s2, h2 = img.height * s2; ctx.drawImage(img, (W - w2) / 2, H - h2, w2, h2); return; }
  ctx.drawImage(img, 0, H - h, W, h);
  const topH = Math.round(H * 0.42), c = document.createElement('canvas'); c.width = W; c.height = topH;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, W, h);
  const m = x.createLinearGradient(0, topH * 0.45, 0, topH); m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
  x.globalCompositeOperation = 'destination-in'; x.fillStyle = m; x.fillRect(0, 0, W, topH);
  ctx.drawImage(c, 0, 0);
}
function drawBg(ctx, W, H, style, photo, dark) {
  const g = (stops, x1 = 0, y1 = 0, x2 = 0, y2 = H) => { const gr = ctx.createLinearGradient(x1, y1, x2, y2); stops.forEach(([o, c]) => gr.addColorStop(o, c)); return gr; };
  ctx.save();
  if (IMGS[style]) drawIllus(ctx, W, H, IMGS[style]);
  else if (style !== 'photo') { ctx.fillStyle = '#F7F0E1'; ctx.fillRect(0, 0, W, H); }
  if (style === 'photo') {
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
  const il = STYLES.find(x => x.key === o.style)?.img;
  const pad = W * 0.1, top = o.ratio === '9:16' ? H * (il ? 0.13 : 0.22) : H * 0.12, bottom = H * (o.ratio === '9:16' ? (il ? 0.74 : 0.86) : 0.88);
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
  let st = { step: 'intro', style: 'campus', ratio: '9:16', fontSize: 'm', pos: 'center', dark: false, head: '親愛的自己，我是十年前的你。', body: '', sign: '來自十年前的我', nick: ctxInfo.nickname || '', showNick: false, showDate: true, persist: false };
  let photo = null;
  try { const d = JSON.parse(localStorage.getItem(DKEY) || 'null'); if (d && d.exp > Date.now()) { Object.assign(st, d.st, { step: 'write', persist: true }); if (!STYLES.some(x => x.key === st.style)) st.style = 'campus'; } else localStorage.removeItem(DKEY); } catch {}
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
        <div class="styles">${STYLES.map(s => `<button data-s="${s.key}" class="${st.style === s.key ? 'on' : ''}"><canvas width="180" height="320" data-th="${s.key}"></canvas><span class="small">${s.name}</span></button>`).join('')}</div>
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
      const thumbs = () => $$('[data-th]').forEach(c => { const x = c.getContext('2d'); drawBg(x, 180, 320, c.dataset.th, photo, false); if (c.dataset.th === 'photo' && !photo) { x.fillStyle = '#fff'; x.font = '16px sans-serif'; x.textAlign = 'center'; x.fillText('選自己的照片', 90, 165); } });
      thumbs(); imgReady.then(thumbs);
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
    await imgReady;
    const [W, H] = RATIOS[st.ratio];
    const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
    const sty = STYLES.find(s => s.key === st.style);
    drawBg(ctx, W, H, st.style, photo, st.dark);
    const ink = st.dark && sty.ink !== '#fff' ? '#fff' : sty.ink;
    let L = layout(ctx, W, H, { ...st, body: page ?? st.body });
    if (!L) return { canvas: null };
    ctx.fillStyle = ink; ctx.textBaseline = 'top';
    let y = st.pos === 'top' ? L.top : st.pos === 'bottom' ? L.bottom - L.total + 160 : L.top + (L.bottom - L.top - L.total) / 2 + 80;
    if (sty.img && !st.dark) {
      const hh = (L.headLines.length + L.body.length) * L.lh + (L.headLines.length ? L.lh * 0.6 : 0) + L.lh * 1.6;
      ctx.save(); ctx.fillStyle = 'rgba(255,252,244,.82)'; ctx.shadowColor = 'rgba(60,40,20,.12)'; ctx.shadowBlur = 30;
      ctx.beginPath(); ctx.roundRect(L.pad - 44, y - 48, W - L.pad * 2 + 88, hh + 70, 36); ctx.fill(); ctx.restore();
    }
    ctx.font = `700 ${Math.round(L.size * 1.05)}px ${SERIF}`; ctx.textAlign = 'left';
    for (const l of L.headLines) { ctx.fillText(l, L.pad, y); y += L.lh; }
    if (L.headLines.length) y += L.lh * 0.6;
    ctx.font = `500 ${L.size}px ${SERIF}`;
    for (const l of L.body) { ctx.fillText(l, L.pad, y); y += L.lh; }
    y += L.lh * 0.6; ctx.textAlign = 'right';
    const sign = [st.sign.trim(), st.showNick && st.nick.trim() ? st.nick.trim() : ''].filter(Boolean).join('　');
    if (sign) { ctx.font = `500 ${Math.round(L.size * 0.9)}px ${SERIF}`; ctx.fillText(sign, W - L.pad, y); }
    ctx.textAlign = 'center';
    if (sty.img && !st.dark) { const fy = H * (st.ratio === '9:16' ? 0.9 : 0.92) - 26, fh = st.showDate ? H * (st.ratio === '9:16' ? 0.03 : 0.035) + 52 : 52; ctx.save(); ctx.fillStyle = 'rgba(255,252,244,.8)'; ctx.beginPath(); ctx.roundRect(W * 0.18, fy, W * 0.64, fh, 26); ctx.fill(); ctx.restore(); }
    ctx.globalAlpha = 0.8;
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
