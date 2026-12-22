import type { BackendEnvironment } from '@/domain/entities/backend-environment';
import type { AppError } from '../errors';
import type { Result } from '../result';

export interface EnvironmentGateway {
  get(): Promise<Result<BackendEnvironment, AppError>>;
}
