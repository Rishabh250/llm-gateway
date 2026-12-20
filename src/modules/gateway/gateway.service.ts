import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import type { ApiKey } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service.js';
import { toOllamaFormat } from '../providers/ollama.mapper.js';
import { isModelAllowed } from '../providers/model-route.js';
import { ProviderRegistry } from '../providers/provider.registry.js';
import type { ChatMessage, ProviderChatRequest } from '../providers/provider.types.js';
import type { ChatCompletionDto, EmbeddingsDto } from './gateway.dto.js';

interface LogInput {
  apiKey: ApiKey;
  endpoint: string;
  provider: string;
  model: string;
  stream: boolean;
  started: number;
  promptTokens?: number;
  completionTokens?: number;
  error?: string;
}

@Injectable()
export class GatewayService {
  private readonly log = new Logger('Gateway');

  constructor(
    private readonly registry: ProviderRegistry,
    private readonly prisma: PrismaService,
  ) {}

  private route(dto: { model: string }, apiKey: ApiKey) {
    const { provider, model } = this.registry.resolve(dto.model);
    if (!isModelAllowed(apiKey.allowedModels, provider.name, model)) {
      throw new ForbiddenException(`API key may not use ${provider.name}/${model}`);
    }
    return { provider, model };
  }

  private toRequest(dto: ChatCompletionDto, model: string): ProviderChatRequest {
    return {
      model,
      messages: dto.messages as ChatMessage[],
      temperature: dto.temperature,
      topP: dto.top_p,
      maxTokens: dto.max_tokens,
      seed: dto.seed,
      stop: dto.stop === undefined ? undefined : [dto.stop].flat(),
      format: toOllamaFormat(dto.response_format),
    };
  }

  private record(l: LogInput) {
    // fire-and-forget: logging must never fail a request
    void this.prisma.requestLog
      .create({
        data: {
          apiKeyId: l.apiKey.id,
          endpoint: l.endpoint,
          provider: l.provider,
          model: l.model,
          stream: l.stream,
          status: l.error ? 'error' : 'ok',
          error: l.error?.slice(0, 500),
          promptTokens: l.promptTokens ?? 0,
          completionTokens: l.completionTokens ?? 0,
          latencyMs: Date.now() - l.started,
        },
      })
      .catch((e) => this.log.warn(`request log failed: ${e.message}`));
  }

  async chat(dto: ChatCompletionDto, apiKey: ApiKey, signal?: AbortSignal) {
    const started = Date.now();
    const { provider, model } = this.route(dto, apiKey);
    const base = { apiKey, endpoint: 'chat', provider: provider.name, model, stream: false, started };
    try {
      const r = await provider.chat(this.toRequest(dto, model), signal);
      this.record({ ...base, promptTokens: r.promptTokens, completionTokens: r.completionTokens });
      return {
        id: `chatcmpl-${randomUUID()}`,
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: dto.model,
        choices: [{ index: 0, message: { role: 'assistant', content: r.content }, finish_reason: r.finishReason }],
        usage: { prompt_tokens: r.promptTokens, completion_tokens: r.completionTokens, total_tokens: r.promptTokens + r.completionTokens },
      };
    } catch (e) {
      this.record({ ...base, error: (e as Error).message });
      throw e;
    }
  }

  // Yields OpenAI chat.completion.chunk objects.
  async *chatStream(dto: ChatCompletionDto, apiKey: ApiKey, signal?: AbortSignal) {
    const started = Date.now();
    const { provider, model } = this.route(dto, apiKey);
    const base = { apiKey, endpoint: 'chat', provider: provider.name, model, stream: true, started };
    const id = `chatcmpl-${randomUUID()}`;
    const created = Math.floor(Date.now() / 1000);
    const chunk = (delta: object, finish: string | null, usage?: object) => ({
      id, object: 'chat.completion.chunk', created, model: dto.model,
      choices: [{ index: 0, delta, finish_reason: finish }], ...(usage && { usage }),
    });
    let promptTokens = 0;
    let completionTokens = 0;
    try {
      // Build the request and pull the first upstream chunk BEFORE yielding anything,
      // so validation/upstream errors surface as a real HTTP status, not in-band.
      const up = provider.chatStream(this.toRequest(dto, model), signal);
      let next = await up.next();
      yield chunk({ role: 'assistant', content: '' }, null);
      for (; !next.done; next = await up.next()) {
        const c = next.value;
        if (c.delta) yield chunk({ content: c.delta }, null);
        if (c.done) {
          promptTokens = c.promptTokens ?? 0;
          completionTokens = c.completionTokens ?? 0;
          yield chunk({}, c.finishReason ?? 'stop', {
            prompt_tokens: promptTokens, completion_tokens: completionTokens, total_tokens: promptTokens + completionTokens,
          });
        }
      }
      this.record({ ...base, promptTokens, completionTokens });
    } catch (e) {
      this.record({ ...base, promptTokens, completionTokens, error: (e as Error).message });
      throw e;
    }
  }

  async embeddings(dto: EmbeddingsDto, apiKey: ApiKey, signal?: AbortSignal) {
    const started = Date.now();
    const { provider, model } = this.route(dto, apiKey);
    const base = { apiKey, endpoint: 'embeddings', provider: provider.name, model, stream: false, started };
    try {
      const r = await provider.embed(model, [dto.input].flat(), signal);
      this.record({ ...base, promptTokens: r.promptTokens });
      return {
        object: 'list',
        model: dto.model,
        data: r.embeddings.map((embedding, index) => ({ object: 'embedding', index, embedding })),
        usage: { prompt_tokens: r.promptTokens, total_tokens: r.promptTokens },
      };
    } catch (e) {
      this.record({ ...base, error: (e as Error).message });
      throw e;
    }
  }

  async models() {
    const lists = await Promise.all(
      this.registry.all().map((p) =>
        p.listModels(AbortSignal.timeout(5000)).then(
          (ms) => ms.map((m) => ({ id: `${p.name}/${m}`, object: 'model', owned_by: p.name })),
          () => [], // an unreachable provider shouldn't hide the others
        ),
      ),
    );
    return { object: 'list', data: lists.flat() };
  }

  async providerHealth() {
    return Promise.all(
      this.registry.all().map(async (p) => {
        const t = Date.now();
        try {
          const models = await p.listModels(AbortSignal.timeout(5000));
          return { provider: p.name, ok: true, latencyMs: Date.now() - t, models: models.length };
        } catch (e) {
          return { provider: p.name, ok: false, latencyMs: Date.now() - t, error: (e as Error).message };
        }
      }),
    );
  }
}
