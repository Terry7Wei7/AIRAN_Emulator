import { useAuth } from './AuthContext';
export default function AccountMenu({ onOpen }) {
  const auth = useAuth();
  if (!auth) return null;
  return <div className="auth-bar">
    <span>{auth.user.username} · 管理員</span>
    <button type="button" onClick={onOpen}>帳號管理</button>
    <button type="button" disabled={auth.busy} onClick={auth.logout}>登出</button>
    {auth.error && <span role="alert" className="auth-error">{auth.error}</span>}
  </div>;
}
