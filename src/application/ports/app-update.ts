import type { AppUpdate } from '@/domain/entities/app-update';
import type { AppError } from '../errors';
import type { Result } from '../result';

export interface AppUpdateGateway {
  check(): Promise<Result<AppUpdate, AppError>>;
}
