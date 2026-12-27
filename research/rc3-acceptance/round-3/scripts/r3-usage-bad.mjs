// Round-3 acceptance only: adapter whose fetchData always fails.
export const version = 2;
export const name = 'r3-usage-bad';
export const label = 'R3 故障样例';
export const providers = ['r3mock'];
export async function fetchData() { throw new Error('R3_INTENTIONAL_ADAPTER_FAILURE'); }
export function formatCapsule({ esc }) { return '<span>bad</span>'; }
export function formatPanel({ esc }) { return '<div>bad</div>'; }