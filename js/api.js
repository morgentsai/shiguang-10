import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY, DEFAULT_EVENT } from './config.js?v=202612290855';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
export const EVENT = new URLSearchParams(location.search).get('e') || DEFAULT_EVENT;
export const BUCKET = 'photos';

// 只讀取、或重送也不會重複的呼叫：12 秒沒回應就放棄，避免手機網路不穩時畫面一直卡住
const CAN_TIMEOUT = /^(event_info|whoami|gacha_me|gacha_draw|wall_questions_list|wall_list|wall_mine|quiz_state2|quiz_answer4|cloud_state|my_summary|screen_state2|host_login|host_overview|host_wall_list|host_quiz_detail2|host_quiz_bank|host_members)$/;
export async function rpc(fn, args = {}, ms = 12000) {
  let q = sb.rpc(fn, args), timer;
  if (CAN_TIMEOUT.test(fn)) { const c = new AbortController(); timer = setTimeout(() => c.abort(), ms); q = q.abortSignal(c.signal); }
  const { data, error } = await q; clearTimeout(timer);
  if (error) throw new Error(error.message || error.code);
  return data;
}
export function publicUrl(path) { return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl; }

// 伺服器時間差
let clockOffset = 0;
export function syncClock(serverNow) { if (serverNow) clockOffset = new Date(serverNow).getTime() - Date.now(); }
export function serverNow() { return Date.now() + clockOffset; }

// 節流：很多人同時操作時，把一連串通知合併成一次讀取；同時間只跑一個，並錯開每支手機的時間
export function gate(fn, min = 1500, jitter = 400) {
  let running = false, queued = null, last = 0, timer = null, due = 0;
  async function run() {
    timer = null; running = true; last = Date.now();
    try { await fn(); } catch (e) { console.error(e); }
    running = false;
    if (queued != null) { const m = queued; queued = null; ask(m); }
  }
  function ask(m = min) {
    if (running) { queued = queued == null ? m : Math.min(queued, m); return; }
    const at = Math.max(Date.now() + Math.random() * Math.min(jitter, m), last + m);
    if (timer) { if (due <= at) return; clearTimeout(timer); }
    due = at; timer = setTimeout(run, Math.max(0, at - Date.now()));
  }
  return ask;
}

// 即時通知：pulse 表變動 → 呼叫監聽者重新讀取；訂閱失敗時每 3 秒輪詢
const listeners = new Set();
let channel, pollTimer, eventId, connected = false;
export function onPulse(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function fire(topic) { for (const fn of listeners) try { fn(topic); } catch (e) { console.error(e); } }
export function startRealtime(evId, statusCb) {
  if (channel && eventId === evId) return;
  eventId = evId;
  channel = sb.channel('pulse-' + evId)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'pulse', filter: 'event_id=eq.' + evId },
      payload => fire(payload.new?.topic || '*'))
    .subscribe(status => {
      connected = status === 'SUBSCRIBED';
      statusCb && statusCb(connected);
      if (connected) { fire('*'); }
    });
  clearInterval(pollTimer);
  let n = Math.floor(Math.random() * 7);   // 每支手機的保險重抓時間錯開，避免 40 支同時讀取
  pollTimer = setInterval(() => {
    n++;
    if (!connected) fire('*');            // 訂閱失敗：每 3 秒輪詢
    else if (n % 7 === 0) fire('tick');   // 已連線：約 20 秒保險重抓一次
  }, 3000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') fire('*'); });
  window.addEventListener('online', () => fire('*'));
}
export function isConnected() { return connected; }

// 身分
const KEY = 'shiguang:' + EVENT;
export function getSession() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } }
export function setSession(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
export function clearSession() { localStorage.removeItem(KEY); }
