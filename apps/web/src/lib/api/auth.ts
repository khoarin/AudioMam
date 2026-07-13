import { BASE } from './base';
import { throwProblem } from './http';

export async function login(username: string, password: string): Promise<void> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) await throwProblem(res);
}

export async function logout(): Promise<void> {
  await fetch(`${BASE}/auth/logout`, { method: 'POST', credentials: 'include' });
}

/** True when the session cookie is still valid — used to restore the authenticated view on reload. */
export async function getSession(): Promise<boolean> {
  const res = await fetch(`${BASE}/auth/session`, { credentials: 'include' });
  return res.ok;
}
