import type { AppUpdate } from '@/domain/entities/app-update';
import type { AppError } from '../errors';
import type { AppUpdateGateway } from '../ports/app-update';
import type { Result } from '../result';

export class CheckForUpdate {
  constructor(private readonly updates: AppUpdateGateway) {}

  execute(): Promise<Result<AppUpdate, AppError>> {
    return this.updates.check();
  }
}
