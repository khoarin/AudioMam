import { useMutation } from '@tanstack/react-query';
import { getSample } from '../../lib/apiClient';

/** The sample operation is triggered by a user action → useMutation. */
export function useSampleOperation() {
  return useMutation({ mutationFn: getSample });
}
