import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY, DEFAULT_EVENT } from './config.js?v=202612281229';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
export const EVENT = new URLSearchParams(location.search).get('e') || DEFAULT_EVENT;
export const BUCKET = 'photos';

export async function rpc(fn, args = {}) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(error.message || error.code);
  return data;
}
export function publicUrl(path) { return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl; }

// 伺服器時間差
let clockOffset = 0;
export function syncClock(serverNow) { if (serverNow) clockOffset = new Date(serverNow).getTime() - Date.now(); }
export function serverNow() { return Date.now() + clockOffset; }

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
  let n = 0;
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
