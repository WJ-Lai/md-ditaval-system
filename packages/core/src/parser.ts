import { Token, ValidationError } from './types.js';

const MARKER_RE = /^\s*<!--\s*(if|ifnot|flag)\s*:\s*([a-zA-Z0-9_,\s]+?)\s*-->\s*$/;
const CLOSE_IF_RE = /^\s*<!--\s*\/if\s*-->\s*$/;
const CLOSE_IFNOT_RE = /^\s*<!--\s*\/ifnot\s*-->\s*$/;
const CLOSE_FLAG_RE = /^\s*<!--\s*\/flag\s*-->\s*$/;
const INLINE_OPEN_RE = /<!--\s*(if|ifnot|flag)\s*:\s*(.+?)\s*-->/g;
const INLINE_CLOSE_IF_RE = /<!--\s*\/if\s*-->/g;
const INLINE_CLOSE_IFNOT_RE = /<!--\s*\/ifnot\s*-->/g;
const INLINE_CLOSE_FLAG_RE = /<!--\s*\/flag\s*-->/g;

export function parse(source: string): { tokens: Token[]; errors: ValidationError[] } {
  const tokens: Token[] = [];
  const errors: ValidationError[] = [];
  const lines = source.split('\n');

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    const openMatch = line.match(MARKER_RE);
    if (openMatch) {
      const kind = openMatch[1] as 'if' | 'ifnot' | 'flag';
      const tags = openMatch[2].split(',').map(t => t.trim()).filter(Boolean);
      tokens.push({
        kind: `${kind}_open` as Token['kind'],
        tags,
        content: line,
        line: i + 1,
        column: 0,
      });
      i++;
      continue;
    }

    if (CLOSE_IF_RE.test(line)) {
      tokens.push({ kind: 'if_close', tags: [], content: line, line: i + 1, column: 0 });
      i++;
      continue;
    }
    if (CLOSE_IFNOT_RE.test(line)) {
      tokens.push({ kind: 'ifnot_close', tags: [], content: line, line: i + 1, column: 0 });
      i++;
      continue;
    }
    if (CLOSE_FLAG_RE.test(line)) {
      tokens.push({ kind: 'flag_close', tags: [], content: line, line: i + 1, column: 0 });
      i++;
      continue;
    }

    // Check for inline markers within a line
    const inlineTokens = parseInlineLine(line, i + 1);
    if (inlineTokens.length > 0) {
      tokens.push(...inlineTokens);
      i++;
      continue;
    }

    tokens.push({ kind: 'text', tags: [], content: line, line: i + 1, column: 0 });
    i++;
  }

  // Validate matching
  const scopeStack: { kind: string; line: number; tags: string[] }[] = [];
  for (const tok of tokens) {
    if (tok.kind === 'if_open' || tok.kind === 'ifnot_open' || tok.kind === 'flag_open') {
      scopeStack.push({ kind: tok.kind, line: tok.line, tags: tok.tags });
    } else if (tok.kind === 'if_close') {
      if (scopeStack.length === 0) {
        errors.push({ message: `Unexpected /if at line ${tok.line}: no matching open scope`, line: tok.line, severity: 'error' });
      } else {
        const top = scopeStack[scopeStack.length - 1];
        if (top.kind !== 'if_open') {
          errors.push({ message: `Mismatched close at line ${tok.line}: expected /${top.kind.replace('_open', '')} but found /if`, line: tok.line, severity: 'error' });
        } else {
          scopeStack.pop();
        }
      }
    } else if (tok.kind === 'ifnot_close') {
      if (scopeStack.length === 0) {
        errors.push({ message: `Unexpected /ifnot at line ${tok.line}: no matching open scope`, line: tok.line, severity: 'error' });
      } else {
        const top = scopeStack[scopeStack.length - 1];
        if (top.kind !== 'ifnot_open') {
          errors.push({ message: `Mismatched close at line ${tok.line}: expected /${top.kind.replace('_open', '')} but found /ifnot`, line: tok.line, severity: 'error' });
        } else {
          scopeStack.pop();
        }
      }
    } else if (tok.kind === 'flag_close') {
      if (scopeStack.length === 0) {
        errors.push({ message: `Unexpected /flag at line ${tok.line}: no matching open scope`, line: tok.line, severity: 'error' });
      } else {
        const top = scopeStack[scopeStack.length - 1];
        if (top.kind !== 'flag_open') {
          errors.push({ message: `Mismatched close at line ${tok.line}: expected /${top.kind.replace('_open', '')} but found /flag`, line: tok.line, severity: 'error' });
        } else {
          scopeStack.pop();
        }
      }
    }
  }

  for (const unclosed of scopeStack) {
    errors.push({
      message: `Unclosed scope at line ${unclosed.line}: ${unclosed.kind.replace('_open', '')}: ${unclosed.tags.join(', ')}`,
      line: unclosed.line,
      severity: 'error',
    });
  }

  return { tokens, errors };
}

function parseInlineLine(line: string, lineNum: number): Token[] {
  const tokens: Token[] = [];

  // Check if there are any inline markers
  if (!line.includes('<!--')) return [];

  // Collect all markers with their positions
  interface Marker {
    pos: number;
    end: number;
    kind: Token['kind'] | 'close_if' | 'close_ifnot' | 'close_flag';
    tags: string[];
  }
  const markers: Marker[] = [];

  INLINE_OPEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_OPEN_RE.exec(line)) !== null) {
    markers.push({
      pos: m.index,
      end: m.index + m[0].length,
      kind: `${m[1]}_open` as Token['kind'],
      tags: m[2].split(',').map(t => t.trim()).filter(Boolean),
    });
  }

  INLINE_CLOSE_IF_RE.lastIndex = 0;
  while ((m = INLINE_CLOSE_IF_RE.exec(line)) !== null) {
    markers.push({ pos: m.index, end: m.index + m[0].length, kind: 'close_if', tags: [] });
  }

  INLINE_CLOSE_IFNOT_RE.lastIndex = 0;
  while ((m = INLINE_CLOSE_IFNOT_RE.exec(line)) !== null) {
    markers.push({ pos: m.index, end: m.index + m[0].length, kind: 'close_ifnot', tags: [] });
  }

  INLINE_CLOSE_FLAG_RE.lastIndex = 0;
  while ((m = INLINE_CLOSE_FLAG_RE.exec(line)) !== null) {
    markers.push({ pos: m.index, end: m.index + m[0].length, kind: 'close_flag', tags: [] });
  }

  if (markers.length === 0) return [];

  markers.sort((a, b) => a.pos - b.pos);

  let lastEnd = 0;
  for (const marker of markers) {
    if (marker.pos > lastEnd) {
      tokens.push({
        kind: 'text',
        tags: [],
        content: line.slice(lastEnd, marker.pos),
        line: lineNum,
        column: lastEnd,
      });
    }

    if (marker.kind === 'close_if') {
      tokens.push({ kind: 'if_close', tags: [], content: line.slice(marker.pos, marker.end), line: lineNum, column: marker.pos });
    } else if (marker.kind === 'close_ifnot') {
      tokens.push({ kind: 'ifnot_close', tags: [], content: line.slice(marker.pos, marker.end), line: lineNum, column: marker.pos });
    } else if (marker.kind === 'close_flag') {
      tokens.push({ kind: 'flag_close', tags: [], content: line.slice(marker.pos, marker.end), line: lineNum, column: marker.pos });
    } else {
      tokens.push({ kind: marker.kind, tags: marker.tags, content: line.slice(marker.pos, marker.end), line: lineNum, column: marker.pos });
    }

    lastEnd = marker.end;
  }

  if (lastEnd < line.length) {
    tokens.push({
      kind: 'text',
      tags: [],
      content: line.slice(lastEnd),
      line: lineNum,
      column: lastEnd,
    });
  }

  return tokens;
}
