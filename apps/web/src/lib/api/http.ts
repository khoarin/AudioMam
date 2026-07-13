/** Shared HTTP primitives: the RFC7807 problem shape, the typed error, and the fetch-result guards. */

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

export async function throwProblem(res: Response): Promise<never> {
  let problem: ApiProblem = { status: res.status, code: 'server.unexpected_error' };
  try {
    problem = { ...problem, ...(await res.json()) };
  } catch {
    /* keep default problem */
  }
  throw new ApiError(problem);
}

export async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) await throwProblem(res);
  return (await res.json()) as T;
}
