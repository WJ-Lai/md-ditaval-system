import { describe, it, expect } from 'vitest';
import { parse } from '../src/parser.js';
import { evaluate } from '../src/evaluator.js';
import { emit, emitFlagged } from '../src/emitter.js';
import { loadConfig, validateConfig, resolveProfile } from '../src/config.js';
import { validateTokens } from '../src/validator.js';
import { computeStats } from '../src/stats.js';
import { ResolvedProfile } from '../src/types.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Helper profiles
const hwsMainland: ResolvedProfile = {
  name: 'hws-mainland',
  include: new Set(['hws']),
  exclude: new Set(['hws_hk', 'hws_eu']),
  flag: new Set(),
};

const hwsIntl: ResolvedProfile = {
  name: 'hws-intl',
  include: new Set(['hws_hk']),
  exclude: new Set(['hws', 'hws_eu']),
  flag: new Set(),
};

const reviewAll: ResolvedProfile = {
  name: 'review-all',
  include: new Set(['hws', 'hws_hk', 'hws_eu']),
  exclude: new Set(),
  flag: new Set(['hws_hk', 'hws_eu']),
};

function filter(source: string, profile: ResolvedProfile): string {
  const { tokens, errors } = parse(source);
  if (errors.length > 0) {
    throw new Error(errors.map(e => e.message).join('; '));
  }
  const evaluated = evaluate(tokens, profile);
  return emit(evaluated);
}

function filterWithFlags(source: string, profile: ResolvedProfile): string {
  const { tokens, errors } = parse(source);
  if (errors.length > 0) {
    throw new Error(errors.map(e => e.message).join('; '));
  }
  const evaluated = evaluate(tokens, profile);
  return emitFlagged(evaluated, (tag) => `[⚑ FLAG: ${tag}]`);
}

// ============================================================
// 7.1 Parser Tests
// ============================================================

describe('Parser', () => {
  it('TC-P01: block-level tags', () => {
    const source = `# 标题

<!-- if: hws -->
国内版内容
<!-- /if -->

<!-- if: hws_hk -->
国际版内容
<!-- /if -->`;

    const { tokens, errors } = parse(source);
    expect(errors).toHaveLength(0);

    const openTokens = tokens.filter(t => t.kind === 'if_open');
    expect(openTokens).toHaveLength(2);
    expect(openTokens[0].tags).toEqual(['hws']);
    expect(openTokens[1].tags).toEqual(['hws_hk']);

    const closeTokens = tokens.filter(t => t.kind === 'if_close');
    expect(closeTokens).toHaveLength(2);

    const textTokens = tokens.filter(t => t.kind === 'text');
    expect(textTokens.length).toBeGreaterThanOrEqual(3); // heading, content1, content2
  });

  it('TC-P02: inline tags', () => {
    const source = 'VPC<!-- if: hws -->界面<!-- /if --><!-- if: hws_hk -->国际界面<!-- /if -->功能列表';

    const { tokens, errors } = parse(source);
    expect(errors).toHaveLength(0);

    const openTokens = tokens.filter(t => t.kind === 'if_open');
    expect(openTokens).toHaveLength(2);
    expect(openTokens[0].tags).toEqual(['hws']);
    expect(openTokens[1].tags).toEqual(['hws_hk']);
  });

  it('TC-P03: multi-tag OR', () => {
    const source = `<!-- if: hws, hws_hk -->
共享内容
<!-- /if -->`;

    const { tokens, errors } = parse(source);
    expect(errors).toHaveLength(0);

    const openToken = tokens.find(t => t.kind === 'if_open');
    expect(openToken).toBeDefined();
    expect(openToken!.tags).toEqual(['hws', 'hws_hk']);
  });

  it('TC-P04: nested tags', () => {
    const source = `<!-- if: hws, hws_hk -->
共享开头

<!-- if: hws -->
国内详情
<!-- /if -->

<!-- if: hws_hk -->
国际详情
<!-- /if -->

共享结尾
<!-- /if -->`;

    const { tokens, errors } = parse(source);
    expect(errors).toHaveLength(0);

    const openTokens = tokens.filter(t => t.kind === 'if_open');
    expect(openTokens).toHaveLength(3); // outer + 2 inner
    expect(openTokens[0].tags).toEqual(['hws', 'hws_hk']);
    expect(openTokens[1].tags).toEqual(['hws']);
    expect(openTokens[2].tags).toEqual(['hws_hk']);
  });

  it('TC-P05: unclosed scope detection', () => {
    const source = `<!-- if: hws -->
没有闭合标记的内容`;

    const result = parse(source);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0].message).toContain('Unclosed scope');
    expect(result.errors[0].line).toBe(1);
  });

  it('TC-P06: extra close marker detection', () => {
    const source = '<!-- /if -->';

    const { errors } = parse(source);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].message).toContain('Unexpected');
  });

  it('TC-P07: ifnot tag parsing', () => {
    const source = `<!-- ifnot: hws_eu -->
非欧洲版内容
<!-- /ifnot -->`;

    const { tokens, errors } = parse(source);
    expect(errors).toHaveLength(0);

    const openToken = tokens.find(t => t.kind === 'ifnot_open');
    expect(openToken).toBeDefined();
    expect(openToken!.tags).toEqual(['hws_eu']);
  });

  it('TC-P08: flag tag parsing', () => {
    const source = `<!-- flag: hws_hk -->
> 注意事项
<!-- /flag -->`;

    const { tokens, errors } = parse(source);
    expect(errors).toHaveLength(0);

    const openToken = tokens.find(t => t.kind === 'flag_open');
    expect(openToken).toBeDefined();
    expect(openToken!.tags).toEqual(['hws_hk']);

    const closeToken = tokens.find(t => t.kind === 'flag_close');
    expect(closeToken).toBeDefined();
  });

  it('TC-P09: mixed block and inline tags', () => {
    const source = `## VPC<!-- if: hws -->界面<!-- /if --><!-- if: hws_hk -->国际界面<!-- /if -->指南

<!-- if: hws -->
国内版段落
<!-- /if -->`;

    const { tokens, errors } = parse(source);
    expect(errors).toHaveLength(0);

    const openTokens = tokens.filter(t => t.kind === 'if_open');
    expect(openTokens.length).toBeGreaterThanOrEqual(3); // 2 inline + 1 block
  });

  it('TC-P10: empty block', () => {
    const source = `<!-- if: hws -->
<!-- /if -->`;

    const { tokens, errors } = parse(source);
    expect(errors).toHaveLength(0);

    const tokenErrors = validateTokens(tokens);
    expect(tokenErrors.length).toBeGreaterThan(0);
    expect(tokenErrors[0].message).toContain('Empty conditional block');
  });
});

// ============================================================
// 7.2 Evaluator Tests
// ============================================================

describe('Evaluator', () => {
  it('TC-E01: single tag include', () => {
    const source = `共享内容
<!-- if: hws -->国内版<!-- /if -->
<!-- if: hws_hk -->国际版<!-- /if -->`;

    const result = filter(source, hwsMainland);
    expect(result).toContain('共享内容');
    expect(result).toContain('国内版');
    expect(result).not.toContain('国际版');
  });

  it('TC-E02: reverse profile', () => {
    const source = `共享内容
<!-- if: hws -->国内版<!-- /if -->
<!-- if: hws_hk -->国际版<!-- /if -->`;

    const result = filter(source, hwsIntl);
    expect(result).toContain('共享内容');
    expect(result).not.toContain('国内版');
    expect(result).toContain('国际版');
  });

  it('TC-E03: multi-tag OR semantics', () => {
    const source = `<!-- if: hws, hws_hk -->共享步骤<!-- /if -->`;

    const result = filter(source, hwsMainland);
    expect(result).toContain('共享步骤');
  });

  it('TC-E04: multi-tag OR all excluded', () => {
    const source = `<!-- if: hws, hws_eu -->国内和欧洲内容<!-- /if -->`;

    const result = filter(source, hwsIntl);
    expect(result.trim()).toBe('');
  });

  it('TC-E05: nested tag evaluation', () => {
    const source = `<!-- if: hws, hws_hk -->
共享
<!-- if: hws -->国内<!-- /if -->
<!-- if: hws_hk -->国际<!-- /if -->
<!-- /if -->`;

    const result = filter(source, hwsMainland);
    expect(result).toContain('共享');
    expect(result).toContain('国内');
    expect(result).not.toContain('国际');
  });

  it('TC-E06: ifnot include', () => {
    const source = `<!-- ifnot: hws_eu -->非欧洲版内容<!-- /ifnot -->`;

    const result = filter(source, hwsMainland);
    expect(result).toContain('非欧洲版内容');
  });

  it('TC-E07: ifnot exclude', () => {
    const source = `<!-- ifnot: hws -->非国内版内容<!-- /ifnot -->`;

    const result = filter(source, hwsMainland);
    expect(result.trim()).toBe('');
  });

  it('TC-E08: flag tag evaluation', () => {
    const source = `<!-- flag: hws_hk -->国际版注意<!-- /flag -->`;

    const result = filterWithFlags(source, reviewAll);
    expect(result).toContain('国际版注意');
    expect(result).toContain('[⚑ FLAG: hws_hk]');
  });

  it('TC-E09: flag excluded in non-review profile', () => {
    const source = `<!-- flag: hws_hk -->国际版注意<!-- /flag -->`;

    const result = filter(source, hwsMainland);
    expect(result.trim()).toBe('');
  });

  it('TC-E10: exclude takes priority over include', () => {
    const customProfile: ResolvedProfile = {
      name: 'test',
      include: new Set(['hws', 'hws_hk']),
      exclude: new Set(['hws']),
      flag: new Set(),
    };

    const source = `<!-- if: hws -->内容<!-- /if -->`;
    const result = filter(source, customProfile);
    expect(result.trim()).toBe('');
  });

  it('TC-E11: untagged content always included', () => {
    const source = `# 通用标题
通用段落`;

    const result1 = filter(source, hwsMainland);
    const result2 = filter(source, hwsIntl);
    expect(result1).toContain('通用标题');
    expect(result2).toContain('通用标题');
  });

  it('TC-E12: blank line cleanup', () => {
    const source = `段落A

<!-- if: hws_hk -->
排除的内容
<!-- /if -->

段落B`;

    const result = filter(source, hwsMainland);
    expect(result).toContain('段落A');
    expect(result).toContain('段落B');
    expect(result).not.toContain('排除的内容');
    // Should not have triple+ newlines
    expect(result).not.toMatch(/\n{3,}/);
  });
});

// ============================================================
// 7.3 Config Tests
// ============================================================

describe('Config', () => {
  it('TC-CFG01: load valid config', () => {
    const configPath = path.join(__dirname, '../../../examples/basic/ditaval.yaml');
    const config = loadConfig(configPath);
    expect(config.version).toBe('1.0');
    expect(config.tags).toHaveProperty('hws');
    expect(config.tags).toHaveProperty('hws_hk');
    expect(config.profiles).toHaveProperty('hws-mainland');
  });

  it('TC-CFG02: validate valid config', () => {
    const configPath = path.join(__dirname, '../../../examples/basic/ditaval.yaml');
    const config = loadConfig(configPath);
    const errors = validateConfig(config);
    const errorErrors = errors.filter(e => e.severity === 'error');
    expect(errorErrors).toHaveLength(0);
  });

  it('TC-CFG03: resolve profile', () => {
    const configPath = path.join(__dirname, '../../../examples/basic/ditaval.yaml');
    const config = loadConfig(configPath);
    const profile = resolveProfile(config, 'hws-mainland');
    expect(profile.include.has('hws')).toBe(true);
    expect(profile.exclude.has('hws_hk')).toBe(true);
  });

  it('TC-CFG04: invalid tag name', () => {
    const errors = validateConfig({
      version: '1.0',
      tags: { 'hws-国内': { label: 'test' } },
      profiles: { default: { include: [], exclude: [] } },
      default_profile: 'default',
    });
    expect(errors.some(e => e.message.includes('Invalid tag name'))).toBe(true);
  });

  it('TC-CFG05: missing profile', () => {
    const configPath = path.join(__dirname, '../../../examples/basic/ditaval.yaml');
    const config = loadConfig(configPath);
    expect(() => resolveProfile(config, 'nonexistent')).toThrow('not found');
  });
});

// ============================================================
// 7.4 Full Pipeline Tests (CLI-level)
// ============================================================

describe('Full Pipeline', () => {
  it('TC-F01: filter example file with hws-mainland', () => {
    const configPath = path.join(__dirname, '../../../examples/basic/ditaval.yaml');
    const config = loadConfig(configPath);
    const profile = resolveProfile(config, 'hws-mainland');

    const source = `
<!-- if: hws -->
国内版内容
<!-- /if -->

<!-- if: hws_hk -->
国际版内容
<!-- /if -->
`;

    const result = filter(source, profile);
    expect(result).toContain('国内版内容');
    expect(result).not.toContain('国际版内容');
  });

  it('TC-F02: filter example file with hws-intl', () => {
    const configPath = path.join(__dirname, '../../../examples/basic/ditaval.yaml');
    const config = loadConfig(configPath);
    const profile = resolveProfile(config, 'hws-intl');

    const source = `
<!-- if: hws -->
国内版内容
<!-- /if -->

<!-- if: hws_hk -->
国际版内容
<!-- /if -->
`;

    const result = filter(source, profile);
    expect(result).not.toContain('国内版内容');
    expect(result).toContain('国际版内容');
  });

  it('TC-F03: validate broken file', () => {
    const source = `<!-- if: hws -->
没有闭合标记`;
    const { errors } = parse(source);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].message).toContain('Unclosed');
  });

  it('TC-F04: stats computation', () => {
    const source = `<!-- if: hws -->
国内
<!-- /if -->
<!-- if: hws_hk -->
国际
<!-- /if -->
共享内容`;

    const { tokens } = parse(source);
    const stats = computeStats(tokens);
    expect(stats.blocks['hws']).toBeDefined();
    expect(stats.blocks['hws'].count).toBe(1);
    expect(stats.blocks['hws_hk']).toBeDefined();
  });
});

// ============================================================
// 7.6 Edge Cases
// ============================================================

describe('Edge Cases', () => {
  it('TC-X01: consecutive empty blocks', () => {
    const source = `<!-- if: hws -->
<!-- /if -->
<!-- if: hws_hk -->
内容
<!-- /if -->`;

    const result = filter(source, hwsMainland);
    expect(result).not.toContain('内容');
  });

  it('TC-X02: code blocks inside tags', () => {
    const source = `<!-- if: hws -->
\`\`\`python
print("hello")
\`\`\`
<!-- /if -->`;

    const result = filter(source, hwsMainland);
    expect(result).toContain('print("hello")');
  });

  it('TC-X03: HTML tables inside tags', () => {
    const source = `<!-- if: hws -->
| 区域 | 代码 |
|------|------|
| 华北 | cn-north-4 |
<!-- /if -->`;

    const result = filter(source, hwsMainland);
    expect(result).toContain('cn-north-4');
  });

  it('TC-X04: images inside tags', () => {
    const source = `<!-- if: hws -->
![国内版截图](./images/vpc-cn.png)
<!-- /if -->
<!-- if: hws_hk -->
![国际版截图](./images/vpc-intl.png)
<!-- /if -->`;

    const result = filter(source, hwsMainland);
    expect(result).toContain('vpc-cn.png');
    expect(result).not.toContain('vpc-intl.png');
  });

  it('TC-X06: CJK content', () => {
    const source = `<!-- if: hws -->
日本語テスト
한국어 테스트
中文测试
<!-- /if -->`;

    const result = filter(source, hwsMainland);
    expect(result).toContain('日本語テスト');
    expect(result).toContain('한국어 테스트');
    expect(result).toContain('中文测试');
  });
});
