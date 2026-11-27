/**
 * Vitest Setup - Load .env.local for tests
 */

import dotenv from 'dotenv';
import path from 'path';

// Load .env.local for local testing
dotenv.config({ path: path.resolve(__dirname, '.env.local') });

// Ensure required env vars are set
const requiredEnvVars = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
];

for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    console.warn(`⚠️  ${envVar} not set. Some tests may fail.`);
  }
}
