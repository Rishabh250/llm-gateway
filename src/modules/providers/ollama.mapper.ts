import { BadRequestException } from '@nestjs/common';
import type { ChatMessage, ProviderChatRequest } from './provider.types.js';

const DATA_URL = /^data:[^;]+;base64,(.+)$/s;

export function toOllamaMessages(messages: ChatMessage[]) {
  return messages.map((m) => {
    if (typeof m.content === 'string') return { role: m.role, content: m.content };
    const images: string[] = [];
    let content = '';
    for (const part of m.content) {
      if (part.type === 'text') content += part.text;
      else {
        const b64 = DATA_URL.exec(part.image_url.url)?.[1];
        // ponytail: data URLs only; remote image URLs would need a fetch (SSRF surface)
        if (!b64) throw new BadRequestException('image_url must be a base64 data URL');
        images.push(b64);
      }
    }
    return images.length ? { role: m.role, content, images } : { role: m.role, content };
  });
}

export function toOllamaChatBody(req: ProviderChatRequest, stream: boolean) {
  const options: Record<string, unknown> = {};
  if (req.temperature !== undefined) options.temperature = req.temperature;
  if (req.topP !== undefined) options.top_p = req.topP;
  if (req.maxTokens !== undefined) options.num_predict = req.maxTokens;
  if (req.stop) options.stop = req.stop;
  if (req.seed !== undefined) options.seed = req.seed;
  return {
    model: req.model,
    messages: toOllamaMessages(req.messages),
    stream,
    options,
    ...(req.format ? { format: req.format } : {}),
  };
}

// OpenAI response_format -> Ollama `format`
export function toOllamaFormat(rf?: { type?: string; json_schema?: { schema?: Record<string, unknown> } }) {
  if (rf?.type === 'json_object') return 'json' as const;
  if (rf?.type === 'json_schema' && rf.json_schema?.schema) return rf.json_schema.schema;
  return undefined;
}

export function finishReason(doneReason?: string): 'stop' | 'length' {
  return doneReason === 'length' ? 'length' : 'stop';
}
