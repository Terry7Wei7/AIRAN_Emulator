import { useEffect, useState } from 'react';
import { authRequest } from './session';
import './auth.css';
import { AuthContext } from './AuthContext';
export default function AuthGate({ children }) {
  const [user, setUser] = useState(null), [ready, setReady] = useState(false);
  const [username, setUsername] = useState(''), [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const refresh = () => authRequest('/session').then(data => { if (alive) { setUser(data.user); if (data.user) setError(''); } })
      .catch(e => { if (alive) setError(`無法連線後端：${e.message}`); }).finally(() => { if (alive) setReady(true); });
    refresh();
    const expired = () => { setUser(null); setError('登入已失效，請重新登入。'); refresh(); };
    window.addEventListener('airan-session-expired', expired);
    return () => { alive = false; window.removeEventListener('airan-session-expired', expired); };
  }, []);
  const login = async event => {
    event.preventDefault(); setBusy(true); setError('');
    try { await authRequest('/session'); await authRequest('/login', { method: 'POST', body: JSON.stringify({ username, password }) });
      const session = await authRequest('/session'); setUser(session.user); setPassword('');
    } catch (e) {
      setError(e.status === 401 ? '帳號或密碼錯誤，請重新確認。'
        : !e.status || e.status >= 500 ? '無法連線後端，請稍後再試。' : e.message);
    } finally { setBusy(false); }
  };
  const logout = async () => {
    setBusy(true);setError('');
    try {
      await authRequest('/logout', { method: 'POST' });
      const url = new URL(window.location.href);
      for (const key of ['view', 'project', 'scene', 'task', 'run', 'gnb', 'ru']) url.searchParams.delete(key);
      if (url.hash === '#/accounts') url.hash = '';
      window.history.replaceState(window.history.state, '', url);
      setUser(null);
      await authRequest('/session');
    }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  if (!ready) return <div className="auth-screen">正在確認登入狀態…</div>;
  if (!user) return <div className="auth-screen"><form className="auth-card" onSubmit={login}>
    <img src={`${process.env.PUBLIC_URL}/itri_EL_A.jpg`} alt="ITRI 工業技術研究院" className="auth-logo" />
    <h1>RAN Emulator</h1><p>管理員登入</p>
    <label>帳號<input required autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} /></label>
    <label>密碼<input required type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
    <label className="auth-inline"><input type="checkbox" checked={showPassword} onChange={e => setShowPassword(e.target.checked)} />顯示密碼</label>
    {error && <p role="alert" className="auth-error">{error}</p>}
    <button disabled={busy} type="submit">{busy ? '登入中…' : '登入'}</button>
    <p className="auth-help">帳號由管理員建立。忘記密碼請聯絡其他管理員。</p>
  </form></div>;
  return <AuthContext.Provider value={{ user, busy, error, logout }}>{children}</AuthContext.Provider>;
}
