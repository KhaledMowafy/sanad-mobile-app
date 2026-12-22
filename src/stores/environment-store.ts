import { create } from 'zustand';
import type { BackendEnvironment } from '@/domain/entities/backend-environment';
import { getContainer } from '@/infrastructure/di/container';

interface EnvironmentState {
  /** Null until the server has said, and for good if it cannot: then it is taken for production. */
  environment: BackendEnvironment | null;
  load: () => Promise<void>;
}

export const useEnvironment = create<EnvironmentState>((set) => ({
  environment: null,
  load: async () => {
    const result = await getContainer().useCases.getEnvironment.execute();
    if (result.ok) set({ environment: result.value });
  },
}));
