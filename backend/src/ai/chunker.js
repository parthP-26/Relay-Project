export function chunkText(text, { maxChars = 800, overlap = 120 } = {}) {
  const normalized = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const chunks = [];
  let start = 0;

  while (start < normalized.length) {
    let end = Math.min(start + maxChars, normalized.length);

    if (end < normalized.length) {
      const lastNewline = normalized.lastIndexOf('\n', end);
      const lastSpace = normalized.lastIndexOf(' ', end);
      if (lastNewline > start + Math.floor(maxChars * 0.5)) {
        end = lastNewline;
      } else if (lastSpace > start + Math.floor(maxChars * 0.5)) {
        end = lastSpace;
      }
    }

    const slice = normalized.slice(start, end).trim();
    if (slice) chunks.push(slice);

    if (end >= normalized.length) break;
    start = Math.max(end - overlap, start + 1);
  }

  return chunks;
}
