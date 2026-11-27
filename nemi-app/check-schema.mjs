import { Pool } from 'pg';

const pool = new Pool({
  host: 'localhost',
  port: 54332,
  database: 'postgres',
  user: 'postgres',
  password: 'postgres',
});

async function checkSchema() {
  try {
    const result = await pool.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'viajes' 
      ORDER BY ordinal_position
    `);
    
    console.log('\n📋 Columnas de tabla viajes:');
    result.rows.forEach(row => {
      console.log(`  - ${row.column_name}: ${row.data_type}`);
    });
    
    if (result.rows.length === 0) {
      console.log('  ❌ Tabla viajes no existe!');
    }

    console.log('\n📋 Columnas de tabla incidencias:');
    const incidencias = await pool.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'incidencias' 
      ORDER BY ordinal_position
    `);
    incidencias.rows.forEach(row => {
      console.log(`  - ${row.column_name}: ${row.data_type}`);
    });

    if (incidencias.rows.length === 0) {
      console.log('  ❌ Tabla incidencias no existe!');
    }
    
    process.exit(0);
  } catch (err) {
    console.log('❌ Error:', err.message);
    process.exit(1);
  }
}

checkSchema();
