import { parse, evaluate, emit, resolveProfile, loadConfig, findConfig, type ResolvedProfile } from 'md-ditaval-core';

interface DitavalPluginOptions {
  profile: ResolvedProfile;
}

export function ditavalPlugin(md: any, options: DitavalPluginOptions) {
  const { profile } = options;

  md.core.ruler.push('ditaval_filter', (state: any) => {
    const source = state.src;
    const { tokens: ditavalTokens } = parse(source);
    const evaluated = evaluate(ditavalTokens, profile);

    // Build set of lines to exclude
    const excludeLines = new Set<number>();
    const flagLines = new Set<number>();
    let inExclude = false;
    let inFlag = false;

    for (const token of evaluated) {
      if (token.kind === 'if_open' || token.kind === 'ifnot_open' || token.kind === 'flag_open') {
        if (token.action === 'exclude') inExclude = true;
        if (token.action === 'flag') inFlag = true;
        excludeLines.add(token.line);
        continue;
      }
      if (token.kind === 'if_close' || token.kind === 'ifnot_close' || token.kind === 'flag_close') {
        if (token.action === 'exclude') inExclude = false;
        if (token.action === 'flag') inFlag = false;
        excludeLines.add(token.line);
        continue;
      }
      if (token.action === 'exclude') {
        excludeLines.add(token.line);
      }
      if (token.action === 'flag' && token.kind === 'text') {
        flagLines.add(token.line);
      }
    }

    // Filter the token stream
    const newTokens: any[] = [];
    for (const token of state.tokens) {
      if (token.map && token.map[0] !== undefined) {
        const startLine = token.map[0] + 1; // md-ditaval uses 1-based lines
        if (excludeLines.has(startLine)) continue;
      }
      if (token.content && token.type === 'inline') {
        // For inline tokens, we need to filter children
        const filteredChildren: any[] = [];
        if (token.children) {
          for (const child of token.children) {
            // Check if this child maps to excluded content
            if (child.content) {
              filteredChildren.push(child);
            }
          }
        }
        // Keep the inline token but it will have had its source filtered by the preprocessor
      }
      newTokens.push(token);
    }

    state.tokens = newTokens;
  });
}

export function createDitavalRenderer(configPath: string, profileName: string) {
  const config = loadConfig(configPath);
  const profile = resolveProfile(config, profileName);

  return function render(markdownIt: any) {
    markdownIt.use(ditavalPlugin, { profile });
    return markdownIt;
  };
}
