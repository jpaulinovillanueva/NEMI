import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ignoredDirectories = new Set([
  '.git',
  'node_modules',
  'coverage',
  'dist',
  'build',
  'evidence',
  'playwright-report',
  'test-results',
]);
const sourceExtensions = new Set([
  '.css',
  '.html',
  '.js',
  '.json',
  '.md',
  '.mjs',
  '.sql',
  '.svg',
  '.toml',
  '.ts',
  '.tsx',
  '.yaml',
  '.yml',
]);
const mojibakePatterns = [
  /\uFFFD/,
  new RegExp(`${String.fromCodePoint(0x00c3)}[\\u0080-\\u00bf\\u2000-\\u206f]`),
  new RegExp(`${String.fromCodePoint(0x00c2)}[\\u0080-\\u00bf\\u2000-\\u206f]`),
  new RegExp(
    `${String.fromCodePoint(0x00e2)}${String.fromCodePoint(0x20ac)}[\\u2010-\\u203f]`,
  ),
  new RegExp(
    `${String.fromCodePoint(0x00f0)}${String.fromCodePoint(0x0178)}`,
  ),
  new RegExp(
    `${String.fromCodePoint(0x00ef)}${String.fromCodePoint(0x00bf)}${String.fromCodePoint(0x00bd)}`,
  ),
];

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!ignoredDirectories.has(entry.name)) {
        files.push(...await collectFiles(absolutePath));
      }
    } else if (sourceExtensions.has(path.extname(entry.name).toLowerCase())) {
      files.push(absolutePath);
    }
  }

  return files;
}

const decoder = new TextDecoder('utf-8', { fatal: true });
const files = await collectFiles(root);
const failures = [];

for (const file of files) {
  let text;
  try {
    text = decoder.decode(await readFile(file));
  } catch {
    failures.push(`${path.relative(root, file)}: invalid UTF-8 encoding`);
    continue;
  }

  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    if (mojibakePatterns.some(pattern => pattern.test(lines[index]))) {
      failures.push(`${path.relative(root, file)}:${index + 1}: possible UTF-8 corruption`);
    }
  }
}

if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`UTF-8 check passed for ${files.length} active source and documentation files.`);
}
