import { z } from 'zod';
import type { AppError } from '@/application/errors';
import type { EnvironmentGateway } from '@/application/ports/environment';
import { ok, type Result } from '@/application/result';
import type { BackendEnvironment } from '@/domain/entities/backend-environment';
import type { ApiClient } from '@/infrastructure/http/api-client';

const apiEnvironmentSchema = z.looseObject({ environment: z.string().trim().min(1) });

/**
 * Asks the server which deployment it is. Sent without a token: the route needs none, and a token
 * from another server must not stand in the way of finding out which one this is.
 */
export class HttpEnvironmentGateway implements EnvironmentGateway {
  constructor(private readonly client: ApiClient) {}

  async get(): Promise<Result<BackendEnvironment, AppError>> {
    const result = await this.client.request({ path: '/environment', schema: apiEnvironmentSchema, auth: false });
    if (!result.ok) return result;
    return ok({ name: result.value.environment.toLowerCase() });
  }
}
