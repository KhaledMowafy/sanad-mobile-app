import type { BackendEnvironment } from '@/domain/entities/backend-environment';
import type { AppError } from '../errors';
import type { EnvironmentGateway } from '../ports/environment';
import type { Result } from '../result';

export class GetEnvironment {
  constructor(private readonly environment: EnvironmentGateway) {}

  execute(): Promise<Result<BackendEnvironment, AppError>> {
    return this.environment.get();
  }
}
