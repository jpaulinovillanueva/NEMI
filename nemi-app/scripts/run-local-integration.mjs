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
  delete env.VITE_SUPABASE_ANON_KEY;
  delete env.VITE_SUPABASE_URL;

  const vitestPath = path.join(projectRoot, 'node_modules', 'vitest', 'vitest.mjs');
  const selectedTests = process.argv.slice(2);
  const testTargets = selectedTests.length ? selectedTests : ['tests/integration'];
  const result = spawnSync(process.execPath, [vitestPath, 'run', ...testTargets, '--maxWorkers=1', '--reporter=verbose'], {
    cwd: projectRoot,
    env,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} catch (error) {
  console.error(`No se pudieron ejecutar las pruebas contra Supabase local: ${error.message}`);
  process.exitCode = 1;
}
