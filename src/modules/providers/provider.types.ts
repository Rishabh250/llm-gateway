export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | ContentPart[];
}

export interface ProviderChatRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  stop?: string[];
  seed?: number;
  // 'json' for json_object mode, or a JSON schema object for structured output
  format?: 'json' | Record<string, unknown>;
}

export interface ProviderChatResponse {
  content: string;
  finishReason: 'stop' | 'length';
  promptTokens: number;
  completionTokens: number;
}

export interface ProviderChatChunk {
  delta: string;
  done: boolean;
  finishReason?: 'stop' | 'length';
  promptTokens?: number;
  completionTokens?: number;
}

export interface LlmProvider {
  readonly name: string;
  chat(req: ProviderChatRequest, signal?: AbortSignal): Promise<ProviderChatResponse>;
  chatStream(req: ProviderChatRequest, signal?: AbortSignal): AsyncGenerator<ProviderChatChunk>;
  embed(model: string, input: string[], signal?: AbortSignal): Promise<{ embeddings: number[][]; promptTokens: number }>;
  listModels(signal?: AbortSignal): Promise<string[]>;
}
