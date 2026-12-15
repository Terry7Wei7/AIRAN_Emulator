const BASE = process.env.REACT_APP_API_URL || '';
let csrfToken = '';
export function setCsrf(token) { csrfToken = token || ''; }
export function installSessionFetch() {
  const original = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, window.location.href);
    const apiOrigin = new URL(BASE || window.location.origin, window.location.href).origin;
    if (url.origin !== apiOrigin || !url.pathname.startsWith('/api/')) return original(input, init);
    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : {}));
    const method = (init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) headers.set('X-CSRF-TOKEN', csrfToken);
    const response = await original(input, { ...init, headers, credentials: 'include' });
    if ([401, 403].includes(response.status) && !['/api/auth/login', '/api/auth/session'].includes(url.pathname)) window.dispatchEvent(new Event('airan-session-expired'));
    return response;
  };
}
export async function authRequest(path, init = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (csrfToken) headers['X-CSRF-TOKEN'] = csrfToken;
  const response = await fetch(`${BASE}/api/auth${path}`, { ...init, credentials: 'include', headers });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.message || body.error || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  if (body.csrfToken) setCsrf(body.csrfToken);
  return body;
}
