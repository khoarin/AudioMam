import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSession, login, logout } from '@lib/apiClient';

const sessionKey = ['session'] as const;

/** Whether a valid session exists — probed on load so a reload restores the authenticated view. */
export function useSession() {
  return useQuery({ queryKey: sessionKey, queryFn: getSession, staleTime: Infinity, retry: false });
}

/** Sign-in is a write → useMutation (server interactions go through TanStack Query, §III). */
export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ username, password }: { username: string; password: string }) =>
      login(username, password),
    onSuccess: () => qc.setQueryData(sessionKey, true),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSuccess: () => qc.setQueryData(sessionKey, false),
  });
}
