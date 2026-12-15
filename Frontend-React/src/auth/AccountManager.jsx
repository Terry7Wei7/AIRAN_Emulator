import { useEffect, useState } from 'react';
import { authRequest } from './session';
export default function AccountManager({ currentUser }) {
  const [accounts, setAccounts] = useState([]), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [username, setUsername] = useState(''), [password, setPassword] = useState('');
  const [resetId, setResetId] = useState(null), [resetPassword, setResetPassword] = useState('');
  const load = () => authRequest('/admins').then(setAccounts).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  const execute = async operation => { setBusy(true);setError('');try { await operation();await load(); } catch(e) {setError(e.message);} finally {setBusy(false);} };
  return <section className="auth-admin"><h2>管理員帳號</h2>
    <form className="auth-admin-form" onSubmit={e => { e.preventDefault();execute(async () => { await authRequest('/admins', { method: 'POST', body: JSON.stringify({ username, password }) });setUsername('');setPassword(''); }); }}>
      <label>新帳號<input required minLength={3} maxLength={64} value={username} onChange={e => setUsername(e.target.value)} /></label>
      <label>初始密碼<input required type="password" minLength={10} value={password} onChange={e => setPassword(e.target.value)} /></label>
      <button disabled={busy}>新增管理員</button>
    </form>
    {error && <p role="alert" className="auth-error">{error}</p>}
    <div className="auth-table"><table><thead><tr><th>帳號</th><th>狀態</th><th>操作</th></tr></thead><tbody>{accounts.map(account => <tr key={account.id}>
      <td>{account.username}{account.id === currentUser.id ? '（目前帳號）' : ''}</td><td>{account.enabled ? '啟用' : '停用'}</td><td>
      <button disabled={busy} onClick={() => {setResetId(account.id);setResetPassword('');}}>重設密碼</button>
      <button disabled={busy} onClick={() => execute(() => authRequest(`/admins/${account.id}`, { method: 'PATCH', body: JSON.stringify({ enabled: !account.enabled }) }))}>{account.enabled ? '停用' : '啟用'}</button>
      </td></tr>)}</tbody></table></div>
    {resetId && <form className="auth-admin-form" onSubmit={e => { e.preventDefault();execute(async () => {await authRequest(`/admins/${resetId}`, { method: 'PATCH', body: JSON.stringify({ password: resetPassword }) });setResetId(null);setResetPassword('');}); }}>
      <label>新密碼<input required minLength={10} type="password" value={resetPassword} onChange={e => setResetPassword(e.target.value)} /></label>
      <button disabled={busy}>確認重設</button><button type="button" onClick={() => setResetId(null)}>取消</button>
    </form>}
    <p>重設密碼或停用帳號後，該帳號既有登入會失效。至少保留一個啟用的管理員。</p>
  </section>;
}
