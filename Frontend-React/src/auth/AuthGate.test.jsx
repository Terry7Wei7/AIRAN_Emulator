import { useState } from 'react';
import AccountMenu from './AccountMenu';
import AccountManager from './AccountManager';
import { useAuth } from './AuthContext';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AuthGate from './AuthGate';
import { authRequest } from './session';
jest.mock('./session', () => ({ authRequest: jest.fn() }));
function ProtectedApp() {
 const auth=useAuth();const [accounts,setAccounts]=useState(false);
 return <><AccountMenu onOpen={()=>setAccounts(true)}/>{accounts?<AccountManager currentUser={auth.user}/>:<div>protected application</div>}</>;
}
beforeEach(() => jest.clearAllMocks());
test('login gates the application and logout never sends a simulation stop', async () => {
  let loggedIn = false;
  const user = { id: 1, username: 'admin', enabled: true };
  authRequest.mockImplementation(async (path) => {
    if (path === '/session') return { user: loggedIn ? user : null, csrfToken: 'test' };
    if (path === '/login') { loggedIn = true; return user; }
    if (path === '/logout') { loggedIn = false; return { ok: true }; }
    throw new Error(`unexpected request ${path}`);
  });
  render(<AuthGate><ProtectedApp /></AuthGate>);
  await screen.findByRole('button', { name: '登入' });
  expect(screen.queryByText('protected application')).toBeNull();
  fireEvent.change(screen.getByLabelText('帳號'), { target: { value: 'admin' } });
  fireEvent.change(screen.getByLabelText('密碼'), { target: { value: 'password-123' } });
  fireEvent.click(screen.getByRole('button', { name: '登入' }));
  await screen.findByText('protected application');
  fireEvent.click(screen.getByRole('button', { name: '登出' }));
  await screen.findByRole('button', { name: '登入' });
  expect(screen.queryByText('protected application')).toBeNull();
  expect(authRequest.mock.calls.every(([path]) => ['/session', '/login', '/logout'].includes(path))).toBe(true);
});
test('existing sessions restore access and admin account creation uses a protected endpoint', async () => {
  const user = { id: 1, username: 'admin', enabled: true };
  authRequest.mockImplementation(async (path) => path === '/session' ? { user } : path === '/admins' ? [user] : {});
  render(<AuthGate><ProtectedApp /></AuthGate>);
  await screen.findByText('protected application');
  fireEvent.click(screen.getByRole('button', { name: '帳號管理' }));
  await screen.findByText('admin（目前帳號）');
  fireEvent.change(screen.getByLabelText('新帳號'), { target: { value: 'second' } });
  fireEvent.change(screen.getByLabelText('初始密碼'), { target: { value: 'second-password' } });
  fireEvent.click(screen.getByRole('button', { name: '新增管理員' }));
  await waitFor(() => expect(authRequest).toHaveBeenCalledWith('/admins', { method: 'POST', body: JSON.stringify({ username: 'second', password: 'second-password' }) }));
});
test('failed authentication remains on the login screen', async () => {
  authRequest.mockImplementation(async path => { if (path === '/session') return { user: null }; throw new Error('帳號或密碼錯誤'); });
  render(<AuthGate><ProtectedApp /></AuthGate>);
  await screen.findByRole('button', { name: '登入' });
  fireEvent.change(screen.getByLabelText('帳號'), { target: { value: 'admin' } });
  fireEvent.change(screen.getByLabelText('密碼'), { target: { value: 'wrong' } });
  fireEvent.click(screen.getByRole('button', { name: '登入' }));
  await screen.findByRole('alert');
  expect(screen.queryByText('protected application')).toBeNull();
});
