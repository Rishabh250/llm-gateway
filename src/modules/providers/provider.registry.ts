import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { routeModel } from './model-route.js';
import { OllamaProvider } from './ollama.provider.js';
import type { LlmProvider } from './provider.types.js';

const KNOWN = ['local', 'cloud'];

@Injectable()
export class ProviderRegistry {
  private readonly providers = new Map<string, LlmProvider>();
  private readonly defaultProvider: string;

  constructor(config: ConfigService) {
    const timeout = Number(config.get('REQUEST_TIMEOUT_MS') ?? 120000);
    this.providers.set(
      'local',
      new OllamaProvider('local', config.get('OLLAMA_LOCAL_URL') ?? 'http://localhost:11434', undefined, timeout),
    );
    const cloudKey = config.get<string>('OLLAMA_CLOUD_API_KEY');
    if (cloudKey) {
      this.providers.set(
        'cloud',
        new OllamaProvider('cloud', config.get('OLLAMA_CLOUD_URL') ?? 'https://ollama.com', cloudKey, timeout),
      );
    } else new Logger('Providers').warn('OLLAMA_CLOUD_API_KEY not set: "cloud" provider disabled');
    this.defaultProvider = config.get('DEFAULT_PROVIDER') ?? 'local';
  }

  names() {
    return [...this.providers.keys()];
  }

  all() {
    return [...this.providers.values()];
  }

  resolve(requestedModel: string) {
    const r = routeModel(requestedModel, KNOWN, this.defaultProvider); // known-but-disabled names must error, not fall through
    const provider = this.providers.get(r.provider);
    if (!provider) throw new NotFoundException(`Provider "${r.provider}" is not configured`);
    return { provider, model: r.model };
  }
}
