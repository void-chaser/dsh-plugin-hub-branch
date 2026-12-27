// Round-3 acceptance only: adapter whose fetchData waits until the host aborts (timeout probe).
export const version = 2;
export const name = 'r3-usage-hang';
export const label = 'R3 超时样例';
export const providers = ['r3mock'];
export async function fetchData({ signal }) {
  return await new Promise((_, reject) => {
    if (signal && signal.addEventListener) signal.addEventListener('abort', () => reject(new Error('R3_HANG_ABORTED_BY_SIGNAL')));
  });
}
export function formatCapsule({ esc }) { return '<span>hang</span>'; }
export function formatPanel({ esc }) { return '<div>hang</div>'; }