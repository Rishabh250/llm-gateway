import { Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { CreateApiKeyDto } from './api-keys.dto.js';

export const hashKey = (k: string) => createHash('sha256').update(k).digest('hex');

@Injectable()
export class ApiKeysService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateApiKeyDto) {
    const plain = `gw_${randomBytes(24).toString('base64url')}`;
    const row = await this.prisma.apiKey.create({
      data: {
        name: dto.name,
        keyHash: hashKey(plain),
        prefix: plain.slice(0, 8),
        rateLimitPerMin: dto.rateLimitPerMin ?? 60,
        allowedModels: dto.allowedModels ?? [],
      },
    });
    // plaintext is returned exactly once; only the hash is stored
    return { ...this.view(row), key: plain };
  }

  async list() {
    return (await this.prisma.apiKey.findMany({ orderBy: { createdAt: 'desc' } })).map((r) => this.view(r));
  }

  async revoke(id: string) {
    const r = await this.prisma.apiKey.updateMany({ where: { id }, data: { isActive: false } });
    if (!r.count) throw new NotFoundException('API key not found');
  }

  // ponytail: one DB read per request; add a short TTL cache if this shows up in profiles
  async validate(plain: string) {
    const key = await this.prisma.apiKey.findUnique({ where: { keyHash: hashKey(plain) } });
    if (!key?.isActive) return null;
    void this.prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
    return key;
  }

  private view<T extends { keyHash: string }>(row: T) {
    const { keyHash: _h, ...rest } = row;
    return rest;
  }
}
