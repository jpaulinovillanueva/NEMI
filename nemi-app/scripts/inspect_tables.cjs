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
    console.log('===== COLUMNAS DE tokens_dispositivo =====');
    let res = await pool.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'tokens_dispositivo'
      ORDER BY ordinal_position
    `);
    res.rows.forEach(r => console.log(r.column_name, ':', r.data_type));

    console.log('\n===== COLUMNAS DE preferencias_notificacion =====');
    res = await pool.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'preferencias_notificacion'
      ORDER BY ordinal_position
    `);
    res.rows.forEach(r => console.log(r.column_name, ':', r.data_type));

  } catch (err) {
    console.error('ERROR:', err.message);
  } finally {
    await pool.end();
  }
})();
