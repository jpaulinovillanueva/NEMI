const { Pool } = require('pg');

const pool = new Pool({
  host: '127.0.0.1',
  port: 54322,
  database: 'postgres',
  user: 'postgres',
  password: 'postgres'
});

(async () => {
  try {
    console.log('===== TABLAS PUBLICAS =====');
    let res = await pool.query('SELECT tablename FROM pg_tables WHERE schemaname = \'public\' ORDER BY tablename');
    res.rows.forEach(r => console.log(r.tablename));

    console.log('\n===== INFORMACION SYSTEM COLUMNS =====');
    res = await pool.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_schema = 'information_schema' AND table_name = 'routines'
      ORDER BY ordinal_position
    `);
    console.log('Columnas en information_schema.routines:');
    res.rows.forEach(r => console.log('  -', r.column_name));

    console.log('\n===== FUNCIONES PUBLICAS =====');
    res = await pool.query(`
      SELECT specific_name 
      FROM information_schema.routines
      WHERE routine_schema = 'public'
      ORDER BY specific_name
    `);
    res.rows.forEach(r => console.log(r.specific_name));

    console.log('\n===== TOKENS DISPOSITIVO COUNT =====');
    res = await pool.query('SELECT COUNT(*) as cnt FROM tokens_dispositivo');
    console.log('Tokens:', res.rows[0].cnt);

    console.log('\n===== PREFERENCIAS NOTIFICACION COUNT =====');
    res = await pool.query('SELECT COUNT(*) as cnt FROM preferencias_notificacion');
    console.log('Preferencias:', res.rows[0].cnt);

  } catch (err) {
    console.error('ERROR:', err.message);
  } finally {
    await pool.end();
  }
})();
