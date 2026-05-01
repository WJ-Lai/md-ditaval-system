import { Token, ResolvedProfile, EvaluatedToken, EvalAction } from './types.js';

export function evaluate(tokens: Token[], profile: ResolvedProfile): EvaluatedToken[] {
  const result: EvaluatedToken[] = [];

  // Build scope stack: each entry has the action for the current scope
  const scopeStack: { action: EvalAction; depth: number }[] = [];

  for (const token of tokens) {
    const currentDepth = scopeStack.length;

    if (token.kind === 'if_open' || token.kind === 'ifnot_open' || token.kind === 'flag_open') {
      const action = evaluateScope(token, profile, scopeStack);
      scopeStack.push({ action, depth: currentDepth });
      result.push({ ...token, action, depth: currentDepth });
      continue;
    }

    if (token.kind === 'if_close' || token.kind === 'ifnot_close' || token.kind === 'flag_close') {
      const closing = scopeStack.pop();
      // If closing marker is unmatched, treat as include
      const action: EvalAction = closing?.action ?? 'include';
      result.push({ ...token, action, depth: closing?.depth ?? currentDepth });
      continue;
    }

    // Text token: inherit action from enclosing scope
    const enclosing = scopeStack.length > 0 ? scopeStack[scopeStack.length - 1] : null;
    const action: EvalAction = enclosing?.action ?? 'include';
    result.push({ ...token, action, depth: currentDepth });
  }

  return result;
}

function evaluateScope(
  token: Token,
  profile: ResolvedProfile,
  scopeStack: { action: EvalAction; depth: number }[]
): EvalAction {
  // If parent scope is excluded, children are also excluded
  if (scopeStack.length > 0 && scopeStack[scopeStack.length - 1].action === 'exclude') {
    return 'exclude';
  }

  if (token.kind === 'if_open') {
    return evaluateIf(token.tags, profile);
  }

  if (token.kind === 'ifnot_open') {
    return evaluateIfnot(token.tags, profile);
  }

  if (token.kind === 'flag_open') {
    // Flag: include if any tag is included, and flag if any tag is in flag set
    const baseAction = evaluateIf(token.tags, profile);
    if (baseAction === 'exclude') return 'exclude';
    // Check if any tag is in the flag set
    for (const tag of token.tags) {
      if (profile.flag.has(tag)) return 'flag';
    }
    return 'include';
  }

  return 'include';
}

function evaluateIf(tags: string[], profile: ResolvedProfile): EvalAction {
  // exclude takes priority: if ALL tags are in exclude set, exclude
  const allExcluded = tags.every(t => profile.exclude.has(t));
  if (allExcluded) return 'exclude';

  // If any tag is in include set, include
  const anyIncluded = tags.some(t => profile.include.has(t));
  if (anyIncluded) return 'include';

  // If not explicitly included and not all excluded, check if any is excluded
  const anyExcluded = tags.some(t => profile.exclude.has(t));
  if (anyExcluded) {
    // Mixed: some in exclude, some not in any set
    // Include only if at least one is not excluded
    const hasNonExcluded = tags.some(t => !profile.exclude.has(t));
    return hasNonExcluded ? 'include' : 'exclude';
  }

  // No tags in include or exclude - include by default (untagged relative to profile)
  return 'include';
}

function evaluateIfnot(tags: string[], profile: ResolvedProfile): EvalAction {
  // ifnot: include when none of the tags are in include set
  const anyIncluded = tags.some(t => profile.include.has(t));
  if (anyIncluded) return 'exclude';
  return 'include';
}
