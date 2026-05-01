import fs from 'fs';
import path from 'path';
import { parse, evaluate, emit, emitFlagged, loadConfig, findConfig, validateConfig, resolveProfile, validateTokens, computeStats } from 'md-ditaval-core';

function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  if (!command || command === '--help' || command === '-h') {
    printHelp();
    return;
  }

  // Parse global options
  let configPath = '';
  let profileName = '';
  let outputPath = '';
  let outputStdout = false;
  let allProfiles = false;
  let doValidate = false;
  let doStats = false;
  let inputPaths: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    switch (arg) {
      case '-c':
      case '--config':
        configPath = args[++i];
        break;
      case '-p':
      case '--profile':
        profileName = args[++i];
        break;
      case '-o':
      case '--output':
        outputPath = args[++i];
        break;
      case '--output-stdout':
        outputStdout = true;
        break;
      case '--all-profiles':
        allProfiles = true;
        break;
      case '--validate':
        doValidate = true;
        break;
      case '--stats':
        doStats = true;
        break;
      default:
        if (!arg.startsWith('-')) {
          inputPaths.push(arg);
        }
        break;
    }
  }

  if (inputPaths.length === 0) {
    console.error('Error: No input files specified');
    process.exit(1);
  }

  // Find config
  if (!configPath) {
    const firstInput = inputPaths[0];
    const dir = fs.statSync(firstInput).isDirectory() ? firstInput : path.dirname(firstInput);
    const found = findConfig(dir);
    if (!found) {
      console.error('Error: ditaval.yaml not found');
      process.exit(1);
    }
    configPath = found;
  }

  const config = loadConfig(configPath);
  const configErrors = validateConfig(config);
  const configErrorCount = configErrors.filter(e => e.severity === 'error').length;
  if (configErrorCount > 0) {
    for (const err of configErrors.filter(e => e.severity === 'error')) {
      console.error(`Config error: ${err.message}`);
    }
    process.exit(1);
  }

  // Collect all MD files
  const mdFiles: string[] = [];
  for (const inputPath of inputPaths) {
    if (fs.statSync(inputPath).isDirectory()) {
      collectMdFiles(inputPath, mdFiles);
    } else {
      mdFiles.push(inputPath);
    }
  }

  if (doValidate) {
    let hasErrors = false;
    for (const file of mdFiles) {
      const source = fs.readFileSync(file, 'utf-8');
      const { tokens, errors } = parse(source);
      const tokenErrors = validateTokens(tokens);

      const allErrors = [...errors, ...tokenErrors];
      if (allErrors.length > 0) {
        hasErrors = true;
        for (const err of allErrors) {
          console.log(`${file}:${err.line}: ${err.severity}: ${err.message}`);
        }
      } else {
        console.log(`${file}: Validation passed`);
      }
    }
    process.exit(hasErrors ? 1 : 0);
    return;
  }

  if (doStats) {
    for (const file of mdFiles) {
      const source = fs.readFileSync(file, 'utf-8');
      const { tokens } = parse(source);
      const stats = computeStats(tokens);
      console.log(`\n${file}:`);
      console.log(`  Total lines: ${stats.totalLines}`);
      for (const [tag, data] of Object.entries(stats.blocks)) {
        console.log(`  ${tag}: ${data.count} blocks (${data.block} block, ${data.inline} inline)`);
      }
      console.log(`  Shared blocks: ${stats.sharedBlocks}`);
    }
    return;
  }

  // Filter
  const profiles = allProfiles ? Object.keys(config.profiles) : [profileName || config.default_profile];

  for (const pName of profiles) {
    const profile = resolveProfile(config, pName);

    for (const file of mdFiles) {
      const source = fs.readFileSync(file, 'utf-8');
      const { tokens, errors } = parse(source);

      if (errors.length > 0) {
        for (const err of errors) {
          console.error(`${file}:${err.line}: ${err.message}`);
        }
        process.exit(1);
      }

      const evaluated = evaluate(tokens, profile);
      const hasFlags = evaluated.some(t => t.action === 'flag');

      let output: string;
      if (hasFlags) {
        output = emitFlagged(evaluated, (tag) => `[⚑ FLAG: ${tag}]`);
      } else {
        output = emit(evaluated);
      }

      if (outputStdout) {
        console.log(`--- Profile: ${pName} | File: ${file} ---`);
        console.log(output);
      } else if (outputPath) {
        const outFile = allProfiles
          ? path.join(outputPath, pName, path.relative(process.cwd(), file))
          : outputPath;
        const outDir = path.dirname(outFile);
        if (!fs.existsSync(outDir)) {
          fs.mkdirSync(outDir, { recursive: true });
        }
        fs.writeFileSync(outFile, output, 'utf-8');
        console.log(`Written: ${outFile} (${(Buffer.byteLength(output) / 1024).toFixed(1)}KB)`);
      } else {
        console.log(`--- Profile: ${pName} | File: ${file} ---`);
        console.log(output);
      }
    }
  }
}

function collectMdFiles(dir: string, files: string[]) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectMdFiles(fullPath, files);
    } else if (entry.name.endsWith('.md')) {
      files.push(fullPath);
    }
  }
}

function printHelp() {
  console.log(`Usage: md-ditaval [options] <input...>

Options:
  -c, --config <path>       Path to ditaval.yaml (default: auto-detect)
  -p, --profile <name>      Filter profile name (default: from config)
  --all-profiles            Process all profiles
  -o, --output <path>       Output file or directory
  --output-stdout           Write to stdout
  --validate                Validate source files
  --stats                   Report tag usage statistics
  -h, --help                Show help

Examples:
  md-ditaval docs/ --profile hws-mainland -o build/hws/
  md-ditaval docs/ --all-profiles -o build/
  md-ditaval docs/vpc-guide.md --validate
  md-ditaval docs/vpc-guide.md --stats`);
}

main();
