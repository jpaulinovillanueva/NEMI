import { execFileSync } from 'node:child_process';
import { getLocalSupabaseConfig } from './local-test-auth.mjs';

function runCli(args, { quiet = false } = {}) {
  try {
    execFileSync(
      process.platform === 'win32' ? 'cmd.exe' : 'npx',
      process.platform === 'win32' ? ['/d', '/s', '/c', `npx supabase ${args.join(' ')}`] : ['supabase', ...args],
      { cwd: process.cwd(), stdio: quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit' },
    );
  } catch {
    throw new Error(`Falló npx supabase ${args.join(' ')}.`);
  }
}

function runNpm(args) {
  try {
    execFileSync(
      process.platform === 'win32' ? 'cmd.exe' : 'npm',
      process.platform === 'win32' ? ['/d', '/s', '/c', `npm ${args.join(' ')}`] : args,
      { cwd: process.cwd(), stdio: 'inherit' },
    );
  } catch {
    throw new Error(`Falló npm ${args.join(' ')}.`);
  }
}

try {
  try {
    getLocalSupabaseConfig();
    console.log('Supabase local ya está iniciado.');
  } catch {
    console.log('Iniciando Supabase local...');
    runCli(['start'], { quiet: true });
    getLocalSupabaseConfig();
  }
  runCli(['db', 'reset']);
  runNpm(['run', 'test:auth:seed']);
  runNpm(['run', 'test:auth:verify']);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
