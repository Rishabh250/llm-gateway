import { BadGatewayException, BadRequestException, NotFoundException } from '@nestjs/common';
import { finishReason, toOllamaChatBody } from './ollama.mapper.js';
import type {
  LlmProvider,
  ProviderChatChunk,
  ProviderChatRequest,
  ProviderChatResponse,
} from './provider.types.js';

interface OllamaChatLine {
  message?: { content?: string };
  done?: boolean;
  done_reason?: string;
  prompt_eval_count?: number;
  eval_count?: number;
}

// One class serves both local Ollama and Ollama Cloud: same API, cloud adds a bearer key.
export class OllamaProvider implements LlmProvider {
  constructor(
    readonly name: string,
    private readonly baseUrl: string,
    private readonly apiKey: string | undefined,
    private readonly timeoutMs: number,
  ) {}

  private async request(path: string, init: RequestInit, signal?: AbortSignal, timeout = true) {
    const signals = [signal, timeout ? AbortSignal.timeout(this.timeoutMs) : undefined].filter(
      (s): s is AbortSignal => !!s,
    );
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers: {
          'content-type': 'application/json',
          ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}),
        },
        signal: AbortSignal.any(signals),
      });
    } catch (e) {
      throw new BadGatewayException(`${this.name} provider unreachable`);
    }
    if (!res.ok) {
      await res.body?.cancel(); // never echo upstream bodies
      if (res.status === 404) throw new NotFoundException('Model not found');
      if (res.status >= 400 && res.status < 500) throw new BadRequestException(`${this.name} provider rejected the request`);
      throw new BadGatewayException(`${this.name} provider error`);
    }
    return res;
  }

  async chat(req: ProviderChatRequest, signal?: AbortSignal): Promise<ProviderChatResponse> {
    const res = await this.request('/api/chat', { method: 'POST', body: JSON.stringify(toOllamaChatBody(req, false)) }, signal);
    const j = (await res.json()) as OllamaChatLine;
    return {
      content: j.message?.content ?? '',
      finishReason: finishReason(j.done_reason),
      promptTokens: j.prompt_eval_count ?? 0,
      completionTokens: j.eval_count ?? 0,
    };
  }

  async *chatStream(req: ProviderChatRequest, signal?: AbortSignal): AsyncGenerator<ProviderChatChunk> {
    // timeout off for streams: a long generation is legitimate; client abort still cancels
    const res = await this.request('/api/chat', { method: 'POST', body: JSON.stringify(toOllamaChatBody(req, true)) }, signal, false);
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const j = JSON.parse(line) as OllamaChatLine;
        yield {
          delta: j.message?.content ?? '',
          done: !!j.done,
          ...(j.done && {
            finishReason: finishReason(j.done_reason),
            promptTokens: j.prompt_eval_count ?? 0,
            completionTokens: j.eval_count ?? 0,
          }),
        };
      }
    }
  }

  async embed(model: string, input: string[], signal?: AbortSignal) {
    const res = await this.request('/api/embed', { method: 'POST', body: JSON.stringify({ model, input }) }, signal);
    const j = (await res.json()) as { embeddings: number[][]; prompt_eval_count?: number };
    return { embeddings: j.embeddings, promptTokens: j.prompt_eval_count ?? 0 };
  }

  async listModels(signal?: AbortSignal) {
    const res = await this.request('/api/tags', { method: 'GET' }, signal);
    return ((await res.json()) as { models: { name: string }[] }).models.map((m) => m.name);
  }
}
