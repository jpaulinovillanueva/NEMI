import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLocalSupabaseConfig, getTestPassword } from './local-test-auth.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

try {
  const config = getLocalSupabaseConfig();
  const runnerArgs = process.argv.slice(2);
  const usePreviewServer = runnerArgs.includes('--preview');
  const env = {
    ...process.env,
    SUPABASE_URL: config.apiUrl,
    SUPABASE_ANON_KEY: config.anonKey,
    VITE_SUPABASE_URL: config.apiUrl,
    VITE_SUPABASE_ANON_KEY: config.anonKey,
    VITE_NEMI_TEST_MODE: 'true',
    NEMI_TEST_PASSWORD: getTestPassword(),
  };
  if (usePreviewServer) env.NEMI_E2E_SERVER = 'preview';
  delete env.SUPABASE_SERVICE_ROLE_KEY;
  delete env.VITE_SUPABASE_SERVICE_ROLE_KEY;

  const playwrightCli = path.join(projectRoot, 'node_modules', '@playwright', 'test', 'cli.js');
  const result = spawnSync(process.execPath, [playwrightCli, 'test', ...runnerArgs.filter(arg => arg !== '--preview')], {
    cwd: projectRoot,
    env,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} catch (error) {
  console.error(`No se pudieron ejecutar pruebas E2E contra Supabase local: ${error.message}`);
  process.exitCode = 1;
}
