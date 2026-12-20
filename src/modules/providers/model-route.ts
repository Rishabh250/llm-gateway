// "cloud/gpt-oss:120b" -> { provider: 'cloud', model: 'gpt-oss:120b' }.
// No known provider prefix -> default provider, model passed through untouched
// (so names like "hf.co/org/model" still work).
export function routeModel(model: string, providers: string[], defaultProvider: string) {
  const i = model.indexOf('/');
  if (i > 0) {
    const prefix = model.slice(0, i);
    if (providers.includes(prefix)) return { provider: prefix, model: model.slice(i + 1) };
  }
  return { provider: defaultProvider, model };
}

// allowed entries: "provider/model" or "provider/*"; empty list = everything
export function isModelAllowed(allowed: string[], provider: string, model: string) {
  return !allowed.length || allowed.includes(`${provider}/${model}`) || allowed.includes(`${provider}/*`);
}
