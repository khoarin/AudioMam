import { useMutation } from '@tanstack/react-query';
import { login, logout } from '../../lib/apiClient';

/** Sign-in is a write → useMutation (server interactions go through TanStack Query, §III). */
export function useLogin() {
  return useMutation({
    mutationFn: ({ username, password }: { username: string; password: string }) =>
      login(username, password),
  });
}

export function useLogout() {
  return useMutation({ mutationFn: logout });
}
