import { Token, Stats } from './types.js';

export function computeStats(tokens: Token[]): Stats {
  const blocks: Stats['blocks'] = {};
  let sharedBlocks = 0;
  let totalLines = 0;

  const seenLines = new Set<number>();
  let currentOpenTags: string[] | null = null;
  let isInline = false;

  for (const token of tokens) {
    if (token.kind === 'if_open' || token.kind === 'ifnot_open' || token.kind === 'flag_open') {
      currentOpenTags = token.tags;
      isInline = token.column > 0;
      for (const tag of token.tags) {
        if (!blocks[tag]) {
          blocks[tag] = { count: 0, inline: 0, block: 0 };
        }
        blocks[tag].count++;
        if (isInline) blocks[tag].inline++;
        else blocks[tag].block++;
      }
      continue;
    }

    if (token.kind === 'if_close' || token.kind === 'ifnot_close' || token.kind === 'flag_close') {
      currentOpenTags = null;
      isInline = false;
      continue;
    }

    if (token.kind === 'text') {
      if (!seenLines.has(token.line)) {
        seenLines.add(token.line);
        totalLines++;
      }
      if (currentOpenTags === null && token.content.trim() !== '') {
        sharedBlocks++;
      }
    }
  }

  return { blocks, sharedBlocks: Math.floor(sharedBlocks / 2), totalLines };
}
