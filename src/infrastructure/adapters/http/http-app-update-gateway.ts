import { z } from 'zod';
import type { AppError } from '@/application/errors';
import type { AppUpdateGateway } from '@/application/ports/app-update';
import { ok, type Result } from '@/application/result';
import type { AppUpdate } from '@/domain/entities/app-update';
import type { ApiClient } from '@/infrastructure/http/api-client';

const apiUpdateSchema = z.looseObject({
  update_required: z.boolean(),
  minimum_version: z.string().nullish(),
});

/**
 * Asks the server whether this version must update. The server reads the platform and version
 * from the headers every request carries. Sent without a token: the route needs none, it is asked
 * before anyone signs in, and an expired token must not stand in the way of the answer.
 */
export class HttpAppUpdateGateway implements AppUpdateGateway {
  constructor(private readonly client: ApiClient) {}

  async check(): Promise<Result<AppUpdate, AppError>> {
    const result = await this.client.request({ path: '/app/update', schema: apiUpdateSchema, auth: false });
    if (!result.ok) return result;
    return ok({
      required: result.value.update_required,
      minimumVersion: result.value.minimum_version?.trim() || null,
    });
  }
}
