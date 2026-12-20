import { CanActivate, ExecutionContext, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ApiKeysService } from '../api-keys/api-keys.service.js';
import { bearer } from './bearer.js';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  // ponytail: in-memory sliding window, per instance. Move to Redis if the gateway runs >1 replica.
  private readonly hits = new Map<bigint, number[]>();

  constructor(private readonly keys: ApiKeysService) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const token = bearer(req);
    const key = token ? await this.keys.validate(token) : null;
    if (!key) throw new UnauthorizedException('Invalid API key');

    const now = Date.now();
    const recent = (this.hits.get(key.id) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= key.rateLimitPerMin) throw new HttpException('Rate limit exceeded', 429);
    recent.push(now);
    this.hits.set(key.id, recent);

    req.apiKey = key;
    return true;
  }
}
