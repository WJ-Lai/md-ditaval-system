export interface DitavalTag {
  label: string;
  description?: string;
  dimension?: string;
}

export interface DitavalProfile {
  description?: string;
  include: string[];
  exclude: string[];
  flag?: string[];
}

export interface SyncGroup {
  name: string;
  description?: string;
  tags: string[];
  strategy: 'adaptive' | 'mirror' | 'manual';
}

export interface AdaptiveConfig {
  propagate_structure: boolean;
  add_placeholder: boolean;
  placeholder_template: string;
  delete_strategy: 'mark_for_review' | 'auto_delete' | 'ignore';
}

export interface DitavalConfig {
  version: string;
  tags: Record<string, DitavalTag>;
  profiles: Record<string, DitavalProfile>;
  default_profile: string;
  sync?: {
    groups: SyncGroup[];
    adaptive: AdaptiveConfig;
  };
}

export type TokenKind = 'text' | 'if_open' | 'if_close' | 'ifnot_open' | 'ifnot_close' | 'flag_open' | 'flag_close';

export interface Token {
  kind: TokenKind;
  tags: string[];
  content: string;
  line: number;
  column: number;
}

export type EvalAction = 'include' | 'exclude' | 'flag';

export interface EvaluatedToken extends Token {
  action: EvalAction;
  depth: number;
}

export interface ValidationError {
  message: string;
  line: number;
  severity: 'error' | 'warning';
}

export interface Stats {
  blocks: Record<string, { count: number; inline: number; block: number }>;
  sharedBlocks: number;
  totalLines: number;
}

export interface ResolvedProfile {
  name: string;
  include: Set<string>;
  exclude: Set<string>;
  flag: Set<string>;
}
