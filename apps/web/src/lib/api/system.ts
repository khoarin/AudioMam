import { BASE } from './base';
import { throwProblem } from './http';

export interface SampleResult {
  value: string;
  generatedAt: string;
  correlationId: string;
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
