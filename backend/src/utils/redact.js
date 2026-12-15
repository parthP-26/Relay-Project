const SENSITIVE_KEY_PATTERN =
  /(password|secret|token|api[-_]?key|authorization|cookie|private[-_]?key|ssn|cvv)/i;

export function redactObject(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactObject(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactObject(val, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function redactHeaders(headers = {}) {
  const out = {};
  for (const [key, val] of Object.entries(headers)) {
    if (
      /^(authorization|x-api-key|cookie|set-cookie|x-relay-signature)$/i.test(key)
    ) {
      out[key] = key.toLowerCase() === 'x-relay-signature' ? '[HMAC_SIGNED]' : '[REDACTED]';
    } else {
      out[key] = val;
    }
  }
  return out;
}

export function truncateSnippet(text, maxLength = 2048) {
  if (!text) return null;
  const str = String(text);
  if (str.length <= maxLength) return str;
  return `${str.slice(0, maxLength)}...[truncated]`;
}
