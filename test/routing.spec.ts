import { isModelAllowed, routeModel } from '../src/modules/providers/model-route.js';
import { toOllamaChatBody, toOllamaFormat, toOllamaMessages } from '../src/modules/providers/ollama.mapper.js';

describe('routeModel', () => {
  const known = ['local', 'cloud'];
  it('splits a known provider prefix', () => {
    expect(routeModel('cloud/gpt-oss:120b', known, 'local')).toEqual({ provider: 'cloud', model: 'gpt-oss:120b' });
  });
  it('defaults when no known prefix, keeping slashes in the model', () => {
    expect(routeModel('llama3.2:1b', known, 'local')).toEqual({ provider: 'local', model: 'llama3.2:1b' });
    expect(routeModel('hf.co/org/m', known, 'local')).toEqual({ provider: 'local', model: 'hf.co/org/m' });
  });
});

describe('isModelAllowed', () => {
  it('empty list allows all; entries and wildcards match', () => {
    expect(isModelAllowed([], 'local', 'x')).toBe(true);
    expect(isModelAllowed(['local/*'], 'local', 'x')).toBe(true);
    expect(isModelAllowed(['local/a'], 'local', 'b')).toBe(false);
    expect(isModelAllowed(['local/a'], 'cloud', 'a')).toBe(false);
  });
});

describe('ollama mapper', () => {
  it('maps image data URLs to images[]', () => {
    const [m] = toOllamaMessages([
      { role: 'user', content: [{ type: 'text', text: 'hi' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }] },
    ]);
    expect(m).toEqual({ role: 'user', content: 'hi', images: ['AAAA'] });
  });
  it('rejects remote image URLs', () => {
    expect(() => toOllamaMessages([{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'http://x/y.png' } }] }])).toThrow();
  });
  it('maps response_format and options', () => {
    expect(toOllamaFormat({ type: 'json_object' })).toBe('json');
    expect(toOllamaFormat({ type: 'json_schema', json_schema: { schema: { type: 'object' } } })).toEqual({ type: 'object' });
    const b = toOllamaChatBody({ model: 'm', messages: [], maxTokens: 5, temperature: 0 }, true);
    expect(b.options).toEqual({ temperature: 0, num_predict: 5 });
  });
});

describe('message content validation', () => {
  it('accepts strings and valid parts; rejects the rest', async () => {
    const { isValidContent } = await import('../src/modules/gateway/gateway.dto.js');
    expect(isValidContent('hi')).toBe(true);
    expect(isValidContent([{ type: 'text', text: 'a' }, { type: 'image_url', image_url: { url: 'u' } }])).toBe(true);
    for (const bad of [123, null, {}, [{ type: 'audio' }], [{ type: 'text', text: 1 }], [{ type: 'image_url', image_url: 'u' }]]) {
      expect(isValidContent(bad)).toBe(false);
    }
  });
});

describe('OllamaProvider upstream errors', () => {
  it.each([[404, 404], [422, 400], [500, 502]])('maps upstream %i to %i', async (up, out) => {
    const { OllamaProvider } = await import('../src/modules/providers/ollama.provider.js');
    vi.stubGlobal('fetch', async () => new Response('secret upstream body', { status: up }));
    const p = new OllamaProvider('local', 'http://x', undefined, 1000);
    await expect(p.chat({ model: 'm', messages: [] })).rejects.toMatchObject({ status: out });
    vi.unstubAllGlobals();
  });
});
