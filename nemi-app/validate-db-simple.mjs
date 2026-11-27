#!/usr/bin/env node

/**
 * Test Script - Validar usuarios directamente vía SQL
 */

import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

const dbUrl = 'postgresql://postgres:postgres@localhost:54322/postgres';

async function validateUsers() {
  console.log('\n🔍 Validando Usuarios en PostgreSQL\n');
  
  try {
    // Count perfiles
    const { stdout: countOut } = await execAsync(
      `npx @supabase/cli@latest db execute --query "SELECT COUNT(*) as cnt FROM perfiles" --db-url "${dbUrl}"`,
      { cwd: process.cwd() }
    );
    
    console.log('Respuesta:', countOut);
  } catch (err) {
    console.log('Error:', err.message);
    process.exit(1);
  }
}

validateUsers();
