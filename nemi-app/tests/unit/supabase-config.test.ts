import { beforeEach, describe, expect, it, vi } from 'vitest';

const supabaseMocks = vi.hoisted(() => ({
  createClient: vi.fn((url: string, key: string, options: unknown) => ({ url, key, options })),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: supabaseMocks.createClient,
}));

async function loadSupabaseConfig() {
  vi.resetModules();
  return import('../../src/config/supabase');
}

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('configuración Supabase local', () => {
  it('advierte si faltan las claves y crea el cliente sin persistir sesión en Vitest', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await loadSupabaseConfig();

    expect(warning).toHaveBeenCalledWith('Supabase credentials not configured');
    expect(supabaseMocks.createClient).toHaveBeenCalledWith('', '', {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        storageKey: expect.stringMatching(/^nemi-vitest-/),
      },
    });
  });

  it('usa la URL y anon key configuradas sin advertir', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'local-anon-test-key');
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await loadSupabaseConfig();

    expect(warning).not.toHaveBeenCalled();
    expect(supabaseMocks.createClient).toHaveBeenCalledWith(
      'http://127.0.0.1:54321',
      'local-anon-test-key',
      expect.objectContaining({
        auth: expect.objectContaining({
          autoRefreshToken: false,
          persistSession: false,
        }),
      }),
    );
  });
});
