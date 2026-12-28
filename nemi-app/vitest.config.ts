import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts', './tests/setup-tests.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'lcov', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'node_modules/',
        'tests/',
        'src/**/*.test.{ts,tsx}',
        'src/**/__tests__/**',
        'src/**/*.d.ts',
        'src/main.tsx',
        'dist/',
      ],
      reportOnFailure: true,
      thresholds: {
        lines: 50,
        statements: 50,
        functions: 50,
        branches: 40,
        'src/services/auth.ts': { lines: 80 },
        'src/services/viaje.ts': { lines: 80 },
        'src/services/comercio.ts': { lines: 80 },
        'src/services/repartidor.ts': { lines: 80 },
        'src/services/pedidos.ts': { lines: 80 },
        'src/services/soporte.ts': { lines: 80 },
        'src/services/sync.ts': { lines: 80 },
        'src/services/notifications/notification.ts': { lines: 80, branches: 90 },
        'src/services/offline/database.ts': { lines: 80 },
        'src/hooks/index.ts': { lines: 80 },
        'src/components/common/ProtectedRoute.tsx': { lines: 90 },
      },
    },
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx', 'src/**/*.test.ts', 'src/**/*.test.tsx'],
    exclude: ['dist', 'node_modules'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});

