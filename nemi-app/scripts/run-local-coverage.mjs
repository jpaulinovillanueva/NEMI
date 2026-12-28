import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLocalSupabaseConfig, getTestPassword } from './local-test-auth.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

try {
  const config = getLocalSupabaseConfig();
  const env = {
    ...process.env,
    SUPABASE_URL: config.apiUrl,
    SUPABASE_ANON_KEY: config.anonKey,
    NEMI_TEST_PASSWORD: getTestPassword(),
  };
  delete env.SUPABASE_SERVICE_ROLE_KEY;
  delete env.VITE_SUPABASE_SERVICE_ROLE_KEY;

  const vitestPath = path.join(projectRoot, 'node_modules', 'vitest', 'vitest.mjs');
  const result = spawnSync(process.execPath, [
    vitestPath,
    'run',
    '--coverage',
    '--maxWorkers=1',
    '--exclude',
    'tests/e2e/**',
  ], {
    cwd: projectRoot,
    env,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  const uiGate = spawnSync(process.execPath, [
    path.join(projectRoot, 'scripts', 'check-ui-coverage.mjs'),
  ], {
    cwd: projectRoot,
    stdio: 'inherit',
  });
  if (uiGate.error) throw uiGate.error;
  process.exitCode = (result.status ?? 1) || (uiGate.status ?? 1);
} catch (error) {
  console.error(`No se pudo ejecutar coverage contra Supabase local: ${error.message}`);
  process.exitCode = 1;
}
