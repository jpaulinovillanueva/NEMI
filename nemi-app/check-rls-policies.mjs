/**
 * Verify RLS policies applied correctly
 */

import { Pool } from 'pg';

const pool = new Pool({
  host: '127.0.0.1',
  port: 54332,
  user: 'postgres',
  password: 'postgres',
  database: 'postgres',
});

async function checkPolicies() {
  try {
    const result = await pool.query(`
      SELECT schemaname, tablename, policyname, cmd, roles, qual, with_check
      FROM pg_policies 
      WHERE tablename IN ('perfiles', 'pasajeros', 'choferes', 'comercios', 'repartidores')
      ORDER BY tablename, policyname
    `);

    console.log('RLS Policies:');
    console.log('='.repeat(100));

    for (const row of result.rows) {
      console.log(`\n📌 ${row.tablename}.${row.policyname}`);
      console.log(`   Command: ${row.cmd}`);
      console.log(`   Roles: ${row.roles}`);
      if (row.qual) {
        console.log(`   USING: ${row.qual.substring(0, 150)}...`);
      }
      if (row.with_check) {
        console.log(`   WITH CHECK: ${row.with_check.substring(0, 150)}...`);
      }
    }

    console.log('\n' + '='.repeat(100));
    console.log('Total policies:', result.rows.length);
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await pool.end();
  }
}

checkPolicies();
