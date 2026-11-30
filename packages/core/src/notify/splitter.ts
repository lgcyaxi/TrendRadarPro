export function splitMessage(text: string, maxBytes: number): string[] {
  if (Buffer.byteLength(text, 'utf-8') <= maxBytes) {
    return [text];
  }

  const lines = text.split('\n');
  const chunks: string[] = [];
  let current = '';

  for (const line of lines) {
    const candidate = current ? `${current}\n${line}` : line;

    if (Buffer.byteLength(candidate, 'utf-8') > maxBytes) {
      if (current) {
        chunks.push(current);
        current = line;
      } else {
        chunks.push(...splitLongLine(line, maxBytes));
      }
    } else {
      current = candidate;
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}

function splitLongLine(line: string, maxBytes: number): string[] {
  const chunks: string[] = [];
  let start = 0;

  while (start < line.length) {
    let end = start + 1;
    while (end <= line.length && Buffer.byteLength(line.slice(start, end), 'utf-8') <= maxBytes) {
      end++;
    }
    chunks.push(line.slice(start, end - 1));
    start = end - 1;
  }

  return chunks;
}
