import { Token, ValidationError } from './types.js';

export function validateTokens(tokens: Token[]): ValidationError[] {
  const errors: ValidationError[] = [];

  // Check for empty blocks
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.kind === 'if_open' || tok.kind === 'ifnot_open' || tok.kind === 'flag_open') {
      const closeKind = tok.kind === 'if_open' ? 'if_close'
        : tok.kind === 'ifnot_open' ? 'ifnot_close' : 'flag_close';
      // Check if next token is the close marker (empty block)
      if (i + 1 < tokens.length && tokens[i + 1].kind === closeKind) {
        errors.push({
          message: `Empty conditional block at line ${tok.line}: ${tok.kind.replace('_open', '')}: ${tok.tags.join(', ')}`,
          line: tok.line,
          severity: 'warning',
        });
      }
    }
  }

  return errors;
}
