export async function readJson(response, path) {
  const text = await response.text();
  if (/^\s*</.test(text)) {
    throw new Error(`${path} 收到 HTML（HTTP ${response.status}），請確認後端已啟動、API／WebSocket 代理及網址設定正確。`);
  }
  const type = response.headers?.get('content-type') || '';
  if (type && !/\bjson\b/i.test(type)) {
    throw new Error(`${path} 回傳非 JSON（HTTP ${response.status}）。`);
  }
  let body;
  try { body = JSON.parse(text); }
  catch { throw new Error(`${path} 回傳無效 JSON（HTTP ${response.status}）。`); }
  if (!response.ok) throw new Error(body?.message || body?.error || `${path} HTTP ${response.status}`);
  return body;
}
