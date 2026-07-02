// Anthropic per-million-token rates in USD.
// Source: Anthropic pricing (platform.claude.com). Update if rates change.
// Keyed by the model IDs this app is allowed to use for the recap.
export const MODEL_RATES = {
  'claude-haiku-4-5': { input: 1.0, output: 5.0 },
  'claude-sonnet-4-6': { input: 3.0, output: 15.0 },
  'claude-opus-4-8': { input: 5.0, output: 25.0 },
}

// Returns the USD cost of a call, or null if the model's rates are unknown
// (so a wrong model shows up as null in usage_log rather than a bogus number).
export function computeCostUsd(model, inputTokens, outputTokens) {
  const r = MODEL_RATES[model]
  if (!r) return null
  return (inputTokens / 1_000_000) * r.input + (outputTokens / 1_000_000) * r.output
}
