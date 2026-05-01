import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { DitavalConfig, ResolvedProfile, ValidationError } from './types.js';

const TAG_NAME_RE = /^[a-z][a-z0-9_]*$/;

export function loadConfig(configPath: string): DitavalConfig {
  const raw = fs.readFileSync(configPath, 'utf-8');
  const config = yaml.load(raw) as DitavalConfig;
  return config;
}

export function findConfig(startDir: string): string | null {
  let dir = startDir;
  for (let i = 0; i < 20; i++) {
    const candidate = path.join(dir, 'ditaval.yaml');
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export function validateConfig(config: DitavalConfig): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!config.version) errors.push({ message: 'Missing version field', line: 0, severity: 'error' });
  if (!config.tags || Object.keys(config.tags).length === 0) {
    errors.push({ message: 'No tags defined', line: 0, severity: 'error' });
  }
  if (!config.profiles || Object.keys(config.profiles).length === 0) {
    errors.push({ message: 'No profiles defined', line: 0, severity: 'error' });
  }

  for (const [name, tag] of Object.entries(config.tags || {})) {
    if (!TAG_NAME_RE.test(name)) {
      errors.push({
        message: `Invalid tag name "${name}": must match ${TAG_NAME_RE.source}`,
        line: 0,
        severity: 'error',
      });
    }
    if (!tag.label) {
      errors.push({ message: `Tag "${name}" missing label`, line: 0, severity: 'warning' });
    }
  }

  for (const [profileName, profile] of Object.entries(config.profiles || {})) {
    if (!profile.include && !profile.exclude) {
      errors.push({
        message: `Profile "${profileName}" has no include or exclude rules`,
        line: 0,
        severity: 'warning',
      });
    }
    const allTags = [...(profile.include || []), ...(profile.exclude || []), ...(profile.flag || [])];
    for (const tag of allTags) {
      if (config.tags && !(tag in config.tags)) {
        errors.push({
          message: `Profile "${profileName}" references unknown tag "${tag}"`,
          line: 0,
          severity: 'warning',
        });
      }
    }
  }

  if (config.default_profile && config.profiles && !(config.default_profile in config.profiles)) {
    errors.push({
      message: `default_profile "${config.default_profile}" not found in profiles`,
      line: 0,
      severity: 'error',
    });
  }

  return errors;
}

export function resolveProfile(config: DitavalConfig, profileName: string): ResolvedProfile {
  if (!config.profiles || !(profileName in config.profiles)) {
    throw new Error(`Profile "${profileName}" not found in ditaval.yaml`);
  }
  const p = config.profiles[profileName];
  return {
    name: profileName,
    include: new Set(p.include || []),
    exclude: new Set(p.exclude || []),
    flag: new Set(p.flag || []),
  };
}
