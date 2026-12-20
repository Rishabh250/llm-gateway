import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class UsageService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(days: number) {
    const since = new Date(Date.now() - days * 86_400_000);
    const where = { createdAt: { gte: since } };
    const [byModel, errors, recent] = await Promise.all([
      this.prisma.requestLog.groupBy({
        by: ['provider', 'model'],
        where,
        _count: { _all: true },
        _sum: { promptTokens: true, completionTokens: true },
        _avg: { latencyMs: true },
      }),
      this.prisma.requestLog.count({ where: { ...where, status: 'error' } }),
      this.prisma.requestLog.findMany({ orderBy: { createdAt: 'desc' }, take: 50, include: { apiKey: { select: { name: true, prefix: true } } } }),
    ]);
    const models = byModel.map((m) => ({
      provider: m.provider,
      model: m.model,
      requests: m._count._all,
      promptTokens: m._sum.promptTokens ?? 0,
      completionTokens: m._sum.completionTokens ?? 0,
      avgLatencyMs: Math.round(m._avg.latencyMs ?? 0),
    }));
    return {
      days,
      totalRequests: models.reduce((n, m) => n + m.requests, 0),
      totalTokens: models.reduce((n, m) => n + m.promptTokens + m.completionTokens, 0),
      errors,
      models,
      recent: recent.map((r) => ({
        id: r.publicId,
        endpoint: r.endpoint,
        provider: r.provider,
        model: r.model,
        stream: r.stream,
        status: r.status,
        error: r.error,
        promptTokens: r.promptTokens,
        completionTokens: r.completionTokens,
        latencyMs: r.latencyMs,
        createdAt: r.createdAt,
        apiKey: r.apiKey,
      })),
    };
  }
}
