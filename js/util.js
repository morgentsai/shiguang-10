export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
const MSG = {
  AUTH: '登入狀態失效，請重新加入。', HOST_AUTH: '主辦密碼不正確。', SCREEN_AUTH: '投影連結不正確。', NO_EVENT: '找不到這個活動。',
  BAD_ENTRY: '入場碼不正確，請向工作人員確認。', BAD_NICK: '名字需為 1–12 個字。', NICK_TAKEN: '這個名字已有人使用，可以加個字區分，例如「小美3」。',
  JOIN_PAUSED: '目前暫停新加入，請找工作人員協助。', BAD_RECOVER: '恢復碼不正確或已過期。', CLOSED: '這一區目前沒有開放投稿。',
  BAD_LENGTH: '字數不符合規定。', BAD_TITLE: '自由分享要下一個標題（20 字以內）。', RATE: '送出太頻繁，請稍等一下。', LOCKED: '已經鎖定，不能再修改。', NOT_PICKING: '目前不是選卡時間。',
  BAD_CARD: '卡片格式錯誤。', BAD_TOPIC: '主題不在本場詞庫。', DUP_TOPIC: '同一張卡不能重複選詞。', INCOMPLETE: '要選滿 16 格才能鎖定。',
  NOT_YOUR_TURN: '還沒輪到你。', ALREADY_SHARING: '主持人已開始計時，不能再改選。', NOT_ON_CARD: '這個詞不在你的卡上。',
  NOT_OPEN: '這題已經截止。', PAUSED: '目前暫停中。', TOO_LATE: '時間到了，這題來不及作答。', NOT_JOINED: '請先加入挑戰。',
  JOINED_LATE: '你是中途加入的，從下一題開始作答。', BAD_CHOICE: '選項無效。', QUOTA: '每人最多上傳 30 張照片。',
  GAME_RUNNING: '遊戲進行中，請先結束本局。', TOPICS_INVALID: '詞庫至少要 16 個不重複的詞。', THRESHOLD_INVALID: '結算門檻需介於 1 和詞數之間。',
  NO_LOCKED_CARD: '至少要有一張已鎖定的卡才能開始。', BAD_PHASE: '目前階段不能做這個操作。', NO_CANDIDATE: '沒有可抽的人選（都分享過、離線或當聽眾）。',
  NO_CHOICE: '分享者還沒選詞。', UNDO_FREE_FIRST: '請先撤銷自由分享的紀錄。', NOTHING: '沒有可撤銷的紀錄。', NO_MAIN_QUESTION: '至少要有一題啟用的正式題。',
  NO_MORE: '已經是最後一題。', LOCK_FIRST: '請先鎖定文字雲。', NO_GAME: '目前還沒有開場。'
};
export function errMsg(e) {
  const m = (e && (e.message || e.error_description || e.msg)) || String(e);
  if (MSG[m]) return MSG[m];
  for (const k of Object.keys(MSG)) if (new RegExp(`(^|[^A-Z_])${k}([^A-Z_]|$)`).test(m)) return MSG[k];
  if (/Failed to fetch|NetworkError|network|Load failed|abort/i.test(m)) return '網路不穩，請稍後再試。';
  return '發生錯誤：' + m;
}
let toastTimer;
export function toast(text, kind = '') {
  let t = $('#toast');
  if (!t) { t = h('<div id="toast" role="status" aria-live="polite"></div>'); document.body.append(t); }
  t.textContent = text; t.className = 'show ' + kind;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = ''), 3200);
}
export function fmtTime(iso) {
  try { return new Date(iso).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; }
}
export function uid() { return crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2)); }
export function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // 防公式注入
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
export function downloadText(name, text, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob(['\ufeff' + text], { type: mime });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^\ufeff/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}
export const BINGO_LINES = [[0,1,2,3],[4,5,6,7],[8,9,10,11],[12,13,14,15],[0,4,8,12],[1,5,9,13],[2,6,10,14],[3,7,11,15],[0,5,10,15],[3,6,9,12]];
export function bingoScore(cells, called) {
  const set = new Set(called || []);
  const hits = cells.map(id => !!id && set.has(id));
  const completed = BINGO_LINES.filter(l => l.every(i => hits[i]));
  return { hits, completed, count: completed.length };
}

// 畫布用的中文字型：字型是分段下載的，要給實際會用到的字才會真的載入。網路慢時最多等 ms 毫秒，之後改用內建字型
export async function loadFonts(list, ms = 5000) {
  try { await Promise.race([new Promise(r => setTimeout(r, ms)), Promise.all(list.map(([font, text]) => document.fonts.load(font, text || '10')))]); } catch {}
}
