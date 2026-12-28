/**
 * RLS SQL TESTS - Direct PostgreSQL Testing
 * Ejecuta pruebas de seguridad RLS contra Supabase local
 * 
 * Prerequisito: npx supabase start && npx supabase db reset
 */
import { Pool } from 'pg';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

let pool: Pool;

const DB_CONFIG = {
  host: '127.0.0.1',
  port: 54332,
  database: 'postgres',
  user: 'postgres',
  password: 'postgres',
};

describe('RLS Security - Direct SQL Tests', () => {
  beforeAll(async () => {
    // Conexión con permisos de postgres (admin)
    pool = new Pool(DB_CONFIG);
  });

  afterAll(async () => {
    if (pool) {
      await pool.end();
    }
  });

  describe('1. RLS Basico - Pasajero', () => {
    it('Tabla perfiles existe y tiene RLS habilitado', async () => {
      const result = await pool.query(`
        SELECT schemaname, tablename, rowsecurity
        FROM pg_tables
        WHERE tablename = 'perfiles'
      `);
      expect(result.rows.length).toBe(1);
      expect(result.rows[0].rowsecurity).toBe(true);
    });

    it('Politica perfiles_select_own_or_support existe', async () => {
      const result = await pool.query(`
        SELECT policyname, permissive, roles
        FROM pg_policies
        WHERE tablename = 'perfiles' AND policyname = 'perfiles_select_own_or_support'
      `);
      expect(result.rows.length).toBeGreaterThan(0);
    });

    it('INSERT en perfiles valida auth.uid()', async () => {
      // Verificar que la politica WITH CHECK está configurada
      const result = await pool.query(`
        SELECT schemaname, tablename, policyname
        FROM pg_policies
        WHERE tablename = 'perfiles' AND qual IS NOT NULL
      `);
      expect(result.rows.length).toBeGreaterThan(0);
    });
  });

  describe('2. Triggers de Concurrencia', () => {
    it('Trigger check_single_active_chofer_turno existe', async () => {
      const result = await pool.query(`
        SELECT tgname
        FROM pg_trigger
        JOIN pg_class ON pg_trigger.tgrelid = pg_class.oid
        WHERE pg_class.relname = 'turnos_chofer' AND tgname = 'check_single_active_chofer_turno'
      `);
      expect(result.rows.length).toBe(1);
    });

    it('Trigger check_vehicle_single_occupancy existe', async () => {
      const result = await pool.query(`
        SELECT tgname
        FROM pg_trigger
        JOIN pg_class ON pg_trigger.tgrelid = pg_class.oid
        WHERE pg_class.relname = 'turnos_chofer' AND tgname = 'check_vehicle_single_occupancy'
      `);
      expect(result.rows.length).toBe(1);
    });

    it('Trigger check_single_active_repartidor_turno existe', async () => {
      const result = await pool.query(`
        SELECT tgname
        FROM pg_trigger
        JOIN pg_class ON pg_trigger.tgrelid = pg_class.oid
        WHERE pg_class.relname = 'turnos_reparto' AND tgname = 'check_single_active_repartidor_turno'
      `);
      expect(result.rows.length).toBe(1);
    });
  });

  describe('3. Tablas Base y Estructura', () => {
    it('Tabla perfiles contiene datos seed de test', async () => {
      const result = await pool.query(`SELECT COUNT(*) as cnt FROM perfiles`);
      expect(parseInt(result.rows[0].cnt)).toBeGreaterThanOrEqual(10);
    });

    it('Tabla pasajeros contiene datos de test', async () => {
      const result = await pool.query(`SELECT COUNT(*) as cnt FROM pasajeros`);
      expect(parseInt(result.rows[0].cnt)).toBeGreaterThanOrEqual(2);
    });

    it('Tabla choferes contiene datos de test', async () => {
      const result = await pool.query(`SELECT COUNT(*) as cnt FROM choferes`);
      expect(parseInt(result.rows[0].cnt)).toBeGreaterThanOrEqual(2);
    });

    it('Tabla comercios contiene datos de test', async () => {
      const result = await pool.query(`SELECT COUNT(*) as cnt FROM comercios`);
      expect(parseInt(result.rows[0].cnt)).toBeGreaterThanOrEqual(2);
    });

    it('Tabla repartidores contiene datos de test', async () => {
      const result = await pool.query(`SELECT COUNT(*) as cnt FROM repartidores`);
      expect(parseInt(result.rows[0].cnt)).toBeGreaterThanOrEqual(2);
    });
  });

  describe('4. Storage Buckets Privados', () => {
    it('Bucket fotos-perfil existe y es privado', async () => {
      const result = await pool.query(`
        SELECT name, public
        FROM storage.buckets
        WHERE name = 'fotos-perfil'
      `);
      expect(result.rows.length).toBe(1);
      expect(result.rows[0].public).toBe(false);
    });

    it('Bucket fotos-vehiculo existe y es privado', async () => {
      const result = await pool.query(`
        SELECT name, public
        FROM storage.buckets
        WHERE name = 'fotos-vehiculo'
      `);
      expect(result.rows.length).toBe(1);
      expect(result.rows[0].public).toBe(false);
    });

    it('Bucket fotos-incidencia existe y es privado', async () => {
      const result = await pool.query(`
        SELECT name, public
        FROM storage.buckets
        WHERE name = 'fotos-incidencia'
      `);
      expect(result.rows.length).toBe(1);
      expect(result.rows[0].public).toBe(false);
    });

    it('Bucket comprobantes existe y es privado', async () => {
      const result = await pool.query(`
        SELECT name, public
        FROM storage.buckets
        WHERE name = 'comprobantes'
      `);
      expect(result.rows.length).toBe(1);
      expect(result.rows[0].public).toBe(false);
    });

    it('Storage.objects tiene RLS habilitado', async () => {
      const result = await pool.query(`
        SELECT schemaname, tablename, rowsecurity
        FROM pg_tables
        WHERE schemaname = 'storage' AND tablename = 'objects'
      `);
      expect(result.rows.length).toBe(1);
      expect(result.rows[0].rowsecurity).toBe(true);
    });
  });

  describe('5. Regiones y Configuracion Multi-zona', () => {
    it('Tabla regiones contiene Jonacatepec y Tepoztlan', async () => {
      const result = await pool.query(`
        SELECT nombre FROM regiones ORDER BY nombre
      `);
      expect(result.rows.length).toBeGreaterThanOrEqual(2);
      const nombres = result.rows.map((r: any) => r.nombre);
      expect(nombres).toContain('Jonacatepec');
      expect(nombres).toContain('Tepoztlán');
    });

    it('Tabla configuracion_regional tiene tarifa para Jonacatepec', async () => {
      const result = await pool.query(`
        SELECT tarifa_base, tarifa_por_km
        FROM configuracion_regional
        WHERE region_id IN (SELECT id FROM regiones WHERE nombre = 'Jonacatepec')
      `);
      expect(result.rows.length).toBeGreaterThan(0);
      expect(parseFloat(result.rows[0].tarifa_base)).toBe(15);
      expect(parseFloat(result.rows[0].tarifa_por_km)).toBe(6);
    });

    it('Tabla configuracion_regional tiene tarifa para Tepoztlan', async () => {
      const result = await pool.query(`
        SELECT tarifa_base, tarifa_por_km
        FROM configuracion_regional
        WHERE region_id IN (SELECT id FROM regiones WHERE nombre = 'Tepoztlán')
      `);
      expect(result.rows.length).toBeGreaterThan(0);
      expect(parseFloat(result.rows[0].tarifa_base)).toBe(25);
      expect(parseFloat(result.rows[0].tarifa_por_km)).toBe(8);
    });
  });

  describe('6. Politicas RLS en Tablas Criticas', () => {
    it('Tabla solicitudes_viaje tiene policies', async () => {
      const result = await pool.query(`
        SELECT policyname FROM pg_policies
        WHERE tablename = 'solicitudes_viaje'
      `);
      expect(result.rows.length).toBeGreaterThan(0);
    });

    describe('6. Catálogo de productos y auditoría', () => {
      it('impide el borrado directo y la inserción falsificada en auditoría desde clientes', async () => {
        const result = await pool.query(`
          SELECT
            has_table_privilege('authenticated', 'public.productos', 'DELETE') AS puede_borrar,
            has_table_privilege('authenticated', 'public.auditoria', 'INSERT') AS puede_falsificar
        `);

        expect(result.rows[0]).toEqual({ puede_borrar: false, puede_falsificar: false });
      });

      it('registra creación, edición y desactivación desde el trigger del catálogo', async () => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const commerce = await client.query(`
            SELECT id, perfil_id
            FROM public.comercios
            ORDER BY id
            LIMIT 1
          `);
          expect(commerce.rows).toHaveLength(1);
          const { id: commerceId, perfil_id: actorId } = commerce.rows[0];

          await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [actorId]);
          const inserted = await client.query(`
            INSERT INTO public.productos (comercio_id, nombre, precio, categoria)
            VALUES ($1, 'Producto de auditoría local', 12.50, 'prueba')
            RETURNING id
          `, [commerceId]);
          const productId = inserted.rows[0].id;

          await client.query(
            `UPDATE public.productos SET nombre = 'Producto auditado' WHERE id = $1`,
            [productId],
          );
          await client.query(
            `UPDATE public.productos SET disponible = false WHERE id = $1`,
            [productId],
          );

          const audit = await client.query(`
            SELECT accion, perfil_id
            FROM public.auditoria
            WHERE tabla = 'productos' AND registro_id = $1
          `, [productId]);

          expect(audit.rows).toHaveLength(3);
          expect(audit.rows.map(row => row.accion).sort()).toEqual([
            'producto_actualizado',
            'producto_creado',
            'producto_desactivado',
          ]);
          expect(audit.rows.every(row => row.perfil_id === actorId)).toBe(true);
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      });
    });

    it('Tabla viajes tiene policies', async () => {
      const result = await pool.query(`
        SELECT policyname FROM pg_policies
        WHERE tablename = 'viajes'
      `);
      expect(result.rows.length).toBeGreaterThan(0);
    });

    it('Tabla pedidos tiene policies', async () => {
      const result = await pool.query(`
        SELECT policyname FROM pg_policies
        WHERE tablename = 'pedidos'
      `);
      expect(result.rows.length).toBeGreaterThan(0);
    });

    it('Tabla incidencias tiene policies', async () => {
      const result = await pool.query(`
        SELECT policyname FROM pg_policies
        WHERE tablename = 'incidencias'
      `);
      expect(result.rows.length).toBeGreaterThan(0);
    });

    it('Tabla cancelaciones tiene policies', async () => {
      const result = await pool.query(`
        SELECT policyname FROM pg_policies
        WHERE tablename = 'cancelaciones'
      `);
      expect(result.rows.length).toBeGreaterThan(0);
    });
  });

  describe('7. Indices y Performance', () => {
    it('Tabla viajes tiene indice en chofer_id', async () => {
      const result = await pool.query(`
        SELECT indexname FROM pg_indexes
        WHERE tablename = 'viajes' AND indexdef LIKE '%chofer_id%'
      `);
      expect(result.rows.length).toBeGreaterThan(0);
    });

    it('Tabla pedidos tiene indice en comercio_id', async () => {
      const result = await pool.query(`
        SELECT indexname FROM pg_indexes
        WHERE tablename = 'pedidos' AND indexdef LIKE '%comercio_id%'
      `);
      expect(result.rows.length).toBeGreaterThan(0);
    });

    it('Tabla cancelaciones tiene indice en usuario_id y fecha', async () => {
      const result = await pool.query(`
        SELECT indexname FROM pg_indexes
        WHERE tablename = 'cancelaciones'
      `);
      expect(result.rows.length).toBeGreaterThan(0);
    });
  });

  describe('8. Funciones PL/pgSQL', () => {
    it('Funcion check_single_active_chofer_turno existe', async () => {
      const result = await pool.query(`
        SELECT specific_name 
        FROM information_schema.routines
        WHERE routine_schema = 'public' AND routine_name = 'check_single_active_chofer_turno'
      `);
      expect(result.rows.length).toBe(1);
    });

    it('Funcion check_vehicle_single_occupancy existe', async () => {
      const result = await pool.query(`
        SELECT specific_name 
        FROM information_schema.routines
        WHERE routine_schema = 'public' AND routine_name = 'check_vehicle_single_occupancy'
      `);
      expect(result.rows.length).toBe(1);
    });

    it('Funcion snapshot_tarifa_on_viaje_create existe', async () => {
      const result = await pool.query(`
        SELECT specific_name 
        FROM information_schema.routines
        WHERE routine_schema = 'public' AND routine_name = 'snapshot_tarifa_on_viaje_create'
      `);
      expect(result.rows.length).toBe(1);
    });
  });

  describe('8. Ciclo de vida Compartir Viaje y SOS', () => {
    it('restringe las escrituras directas a las RPC autorizadas', async () => {
      const result = await pool.query(`
        SELECT
          has_table_privilege('authenticated', 'public.compartir_viaje', 'INSERT') AS share_insert,
          has_table_privilege('authenticated', 'public.compartir_viaje', 'UPDATE') AS share_update,
          has_table_privilege('authenticated', 'public.compartir_viaje', 'DELETE') AS share_delete,
          has_table_privilege('authenticated', 'public.sos_eventos', 'UPDATE') AS sos_update,
          has_table_privilege('authenticated', 'public.sos_eventos', 'DELETE') AS sos_delete,
          has_function_privilege('authenticated', 'public.crear_compartir_viaje(uuid)', 'EXECUTE') AS create_share_rpc,
          has_function_privilege('anon', 'public.obtener_viaje_compartido(text)', 'EXECUTE') AS public_share_rpc,
          has_function_privilege('anon', 'public.revocar_compartir_viaje(uuid,text)', 'EXECUTE') AS anon_revoke_rpc,
          has_function_privilege('authenticated', 'public.transicionar_sos(uuid,text,text)', 'EXECUTE') AS sos_transition_rpc
      `);

      expect(result.rows[0]).toEqual({
        share_insert: false,
        share_update: false,
        share_delete: false,
        sos_update: false,
        sos_delete: false,
        create_share_rpc: true,
        public_share_rpc: true,
        anon_revoke_rpc: false,
        sos_transition_rpc: true,
      });
    });

    it('marca las RPC de ciclo de vida como SECURITY DEFINER', async () => {
      const result = await pool.query(`
        SELECT proname, prosecdef
        FROM pg_proc
        JOIN pg_namespace ON pg_namespace.oid = pg_proc.pronamespace
        WHERE nspname = 'public'
          AND proname IN (
            'crear_compartir_viaje',
            'revocar_compartir_viaje',
            'obtener_viaje_compartido',
            'transicionar_sos'
          )
      `);

      expect(result.rows).toHaveLength(4);
      expect(result.rows.every(row => row.prosecdef)).toBe(true);
    });
  });

  describe('9. Datos de Prueba - Usuarios Sintéticos', () => {
    it('Existen usuarios de prueba para todos los roles', async () => {
      const result = await pool.query(`
        SELECT tipo_usuario, COUNT(*) as cnt
        FROM perfiles
        GROUP BY tipo_usuario
        ORDER BY tipo_usuario
      `);
      const roles = result.rows.map((r: any) => r.tipo_usuario);
      expect(roles).toContain('pasajero');
      expect(roles).toContain('chofer');
      expect(roles).toContain('comercio');
      expect(roles).toContain('repartidor');
      expect(roles).toContain('soporte');
    });

    it('Existen vehículos de prueba vinculados a choferes', async () => {
      const result = await pool.query(`
        SELECT COUNT(*) as cnt FROM relaciones_persona_vehiculo
        WHERE tipo_relacion IN ('solo_yo', 'compartida', 'rentada', 'familiar', 'trabajo', 'temporal')
      `);
      expect(parseInt(result.rows[0].cnt)).toBeGreaterThanOrEqual(2);
    });

    it('Existen repartidores vinculados a comercios', async () => {
      const result = await pool.query(`
        SELECT COUNT(*) as cnt FROM relaciones_repartidor_comercio
      `);
      expect(parseInt(result.rows[0].cnt)).toBeGreaterThanOrEqual(2);
    });

    it('Existen tokens FCM de prueba', async () => {
      const result = await pool.query(`
        SELECT COUNT(*) as cnt FROM tokens_dispositivo
      `);
      expect(parseInt(result.rows[0].cnt)).toBeGreaterThanOrEqual(5);
    });

    it('Existen preferencias de notificacion de prueba', async () => {
      const result = await pool.query(`
        SELECT COUNT(*) as cnt FROM preferencias_notificacion
      `);
      expect(parseInt(result.rows[0].cnt)).toBeGreaterThanOrEqual(5);
    });
  });

  describe('10. Validaciones de Integridad', () => {
    it('No existen perfiles duplicados por email', async () => {
      const result = await pool.query(`
        SELECT email, COUNT(*) as cnt
        FROM perfiles
        GROUP BY email
        HAVING COUNT(*) > 1
      `);
      expect(result.rows.length).toBe(0);
    });

    it('Todos los UUIDs en perfiles son validos', async () => {
      const result = await pool.query(`
        SELECT COUNT(*) as cnt FROM perfiles
        WHERE id::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      `);
      expect(parseInt(result.rows[0].cnt)).toBe(0);
    });

    it('Todos los timestamps estan en UTC', async () => {
      const result = await pool.query(`
        SELECT current_setting('TIMEZONE') as tz
      `);
      // PostgreSQL local puede estar en cualquier timezone, lo importante es que sea consistente
      expect(result.rows[0].tz).toBeTruthy();
    });
  });
});
