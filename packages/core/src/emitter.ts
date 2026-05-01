import { EvaluatedToken } from './types.js';

export function emit(tokens: EvaluatedToken[]): string {
  // Group all text tokens by line number, preserving order within each line
  const lineMap = new Map<number, string[]>();

  for (const token of tokens) {
    if (token.action === 'exclude') continue;

    if (token.kind === 'if_open' || token.kind === 'if_close' ||
        token.kind === 'ifnot_open' || token.kind === 'ifnot_close' ||
        token.kind === 'flag_open' || token.kind === 'flag_close') {
      continue;
    }

    if (token.kind === 'text') {
      if (!lineMap.has(token.line)) lineMap.set(token.line, []);
      lineMap.get(token.line)!.push(token.content);
    }
  }

  const sorted = [...lineMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, parts]) => parts.join(''));

  return collapseBlankLines(sorted.join('\n'));
}

export function emitFlagged(tokens: EvaluatedToken[], flagFormat: (tag: string) => string): string {
  const lineMap = new Map<number, string[]>();
  let inFlagScope = false;
  let flagTagConsumed = false;
  let currentFlagTag = '';

  for (const token of tokens) {
    if (token.action === 'exclude') continue;

    if (token.kind === 'flag_open') {
      inFlagScope = true;
      flagTagConsumed = false;
      currentFlagTag = token.tags[0] || '';
      continue;
    }

    if (token.kind === 'flag_close') {
      inFlagScope = false;
      flagTagConsumed = false;
      currentFlagTag = '';
      continue;
    }

    if (token.kind === 'if_open' || token.kind === 'if_close' ||
        token.kind === 'ifnot_open' || token.kind === 'ifnot_close') {
      continue;
    }

    if (token.kind === 'text') {
      if (!lineMap.has(token.line)) lineMap.set(token.line, []);
      if (inFlagScope && !flagTagConsumed && currentFlagTag) {
        lineMap.get(token.line)!.push(flagFormat(currentFlagTag));
        flagTagConsumed = true;
      }
      lineMap.get(token.line)!.push(token.content);
    }
  }

  const sorted = [...lineMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, parts]) => parts.join(''));

  return collapseBlankLines(sorted.join('\n'));
}

function collapseBlankLines(text: string): string {
  return text.replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
