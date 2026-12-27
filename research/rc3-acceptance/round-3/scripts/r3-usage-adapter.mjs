// Round-3 acceptance-only local Provider Usage v2 adapter for provider r3mock. No network.
export const version = 2;
export const name = 'r3-usage-local';
export const label = 'R3 本地用量样例';
export const providers = ['r3mock'];
export async function fetchData({ apiEndpoint, staticPath, apiKey, signal, timeoutMs }) {
  return { visits: 42, quota: 100, used: 42, updatedAt: new Date().toISOString(), note: 'R3 local adapter data (no network)' };
}
export function formatCapsule({ data, status, esc }) {
  return `<span>${esc(data.visits)} 次</span>`;
}
export function formatPanel({ entries, range, truncated, esc, utils }) {
  const rows = entries.slice(-60).map((e) => `<tr><td>${esc(new Date(e.time).toLocaleString('zh-CN'))}</td><td>${esc(e.data && e.data.visits)}</td></tr>`).join('');
  return `<div class="r3-adapter-panel"><h4>R3 本地适配器</h4><p>coverage ${esc(entries.length)} entries; truncated=${esc(String(truncated))}; range=${esc(JSON.stringify(range))}</p><table>${rows}</table></div>`;
}