import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const name = process.argv[2];
const shellCommands = {
  install: 'pnpm install --no-frozen-lockfile',
  'npm-lock': 'npm install --package-lock-only --ignore-scripts --no-audit --no-fund',
  'npm-lock-clean': 'npm install --package-lock-only --ignore-scripts --no-audit --no-fund',
  'npm-lock-fresh': 'npm install --package-lock-only --ignore-scripts --no-audit --no-fund',
  'npm-lock-aligned': 'npm install --package-lock-only --ignore-scripts --no-audit --no-fund',
  'pnpm-frozen': 'pnpm install --frozen-lockfile',
  'npm-ci': 'npm ci --no-audit --no-fund',
  test: 'npm test',
  'test-final': 'npm test',
  'test-verified': 'npm test',
  typecheck: 'npm run typecheck',
  'typecheck-final': 'npm run typecheck',
  build: 'npm run build',
  'build-final': 'npm run build',
  'build-verified': 'npm run build',
  'dependency-check': 'pnpm list --depth 0',
};
const directory = resolve('docs/execution/evidence/2026-11-25-build-validation/commands');
mkdirSync(directory, { recursive: true });
if (!name || (!shellCommands[name] && name !== 'node-tests')) throw new Error('Unknown command');
const outputPath = resolve(directory, `${name}.txt`);
if (existsSync(outputPath)) throw new Error(`Evidence already exists: ${outputPath}`);
const isolatedNpm = ['npm-lock-clean', 'npm-lock-fresh', 'npm-lock-aligned'].includes(name);
const cleanNpmDirectory = resolve(`.debug-build-${name}`);
if (isolatedNpm) {
  mkdirSync(cleanNpmDirectory);
  copyFileSync('package.json', resolve(cleanNpmDirectory, 'package.json'));
  if (name === 'npm-lock-clean') copyFileSync('package-lock.json', resolve(cleanNpmDirectory, 'package-lock.json'));
}
const nodeTests = name === 'node-tests' ? readdirSync('tests').filter(file => file.endsWith('.test.mjs')).sort().map(file => `tests/${file}`) : [];
const executable = name === 'node-tests' ? process.execPath : 'cmd.exe';
const args = name === 'node-tests' ? ['--test', ...nodeTests] : ['/d', '/s', '/c', shellCommands[name]];
const startedAt = new Date().toISOString();
const started = Date.now();
const commandCwd = name === 'npm-ci' ? resolve('.debug-build-npm-lock-aligned') : isolatedNpm ? cleanNpmDirectory : process.cwd();
const child = spawn(executable, args, { cwd: commandCwd, windowsHide: true, env: { ...process.env, CI: '1', NO_COLOR: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
child.stdout.on('data', chunk => { output += chunk.toString(); });
child.stderr.on('data', chunk => { output += chunk.toString(); });
child.on('error', error => { output += error.stack; });
child.on('close', code => {
  if (isolatedNpm && code === 0) copyFileSync(resolve(cleanNpmDirectory, 'package-lock.json'), 'package-lock.json');
  const clean = output.replace(/\u001b\[[0-9;]*m/g, '');
  writeFileSync(outputPath, clean);
  const files = ['package.json', 'pnpm-lock.yaml', 'package-lock.json'];
  const hashes = Object.fromEntries(files.map(file => [file, createHash('sha256').update(readFileSync(file)).digest('hex')]));
  const result = { name, command: name === 'node-tests' ? [process.execPath, ...args] : shellCommands[name], cwd: commandCwd, startedAt, finishedAt: new Date().toISOString(), durationMs: Date.now() - started, exitCode: code, node: process.version, hashes, outputFile: outputPath };
  writeFileSync(resolve(directory, `${name}.json`), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
  console.log(clean.split(/\r?\n/).slice(-35).join('\n'));
  process.exitCode = code ?? 1;
});
