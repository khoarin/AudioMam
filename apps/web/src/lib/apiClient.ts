const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api';

export interface SampleResult {
  value: string;
  generatedAt: string;
  correlationId: string;
}

export interface ApiProblem {
  title?: string;
  status: number;
  code: string;
  correlationId?: string;
}

export class ApiError extends Error {
  readonly problem: ApiProblem;

  constructor(problem: ApiProblem) {
    super(problem.code);
    this.problem = problem;
  }
}

async function throwProblem(res: Response): Promise<never> {
  let problem: ApiProblem = { status: res.status, code: 'server.unexpected_error' };
  try {
    problem = { ...problem, ...(await res.json()) };
  } catch {
    /* keep default problem */
  }
  throw new ApiError(problem);
}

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

export async function getSample(): Promise<SampleResult> {
  const res = await fetch(`${BASE}/sample`, { credentials: 'include' });
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as SampleResult;
}

export interface FeatureFlag {
  name: string;
  enabled: boolean;
}

export async function getFeatures(): Promise<FeatureFlag[]> {
  const res = await fetch(`${BASE}/features`, { credentials: 'include' });
  if (!res.ok) return [];
  return (await res.json()) as FeatureFlag[];
}
