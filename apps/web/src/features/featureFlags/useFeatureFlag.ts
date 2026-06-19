import { useQuery } from '@tanstack/react-query';
import { getFeatures } from '@lib/apiClient';

/** Server state — the runtime feature flags from `GET /features` (like the Catalog flag). §III. */
const featuresKey = ['features'] as const;

export function useFeatures() {
  return useQuery({ queryKey: featuresKey, queryFn: getFeatures, staleTime: Infinity, retry: false });
}

export interface FeatureFlagState {
  /** True only when the named flag is present AND enabled; false while pending/absent (safe default). */
  enabled: boolean;
  isPending: boolean;
}

/**
 * Read a single runtime feature flag (e.g. `'Editor'`). Unresolved or absent flags read as disabled,
 * so callers never strand the user on hidden work (FR-003: flag off ⇒ fall back to the folder view).
 */
export function useFeatureFlag(name: string): FeatureFlagState {
  const { data, isPending } = useFeatures();
  const enabled = data?.some((flag) => flag.name === name && flag.enabled) ?? false;
  return { enabled, isPending };
}
