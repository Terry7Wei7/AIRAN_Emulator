const BASE = process.env.REACT_APP_API_URL || '';
export async function projectRequest(path = '', init = {}) {
  const response = await fetch(`${BASE}/api/projects${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...init.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || body.error || `HTTP ${response.status}`);
  return body;
}
export const ACTIVE_TASK_STATUSES = ['STARTING', 'RUNNING'];
export const TASK_STATUS_LABELS = { STARTING: '啟動中', RUNNING: '執行中', STOPPED: '已停止', COMPLETED: '已完成', FAILED: '失敗' };
