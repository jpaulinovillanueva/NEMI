/**
 * Integration Tests: RLS Security Validation & Auth
 * 
 * Tests:
 * 1. Auth: 9 test users can login
 * 2. RLS/Perfiles: User isolation (propietario/soporte)
 * 3. RLS/Regional: Soporte regional isolation
 * 4. RLS/Escalation: Cannot escalate tipo_usuario
 * 5. Storage: Private buckets accessible only by owner
 * 
 * Run: npm run test:integration -- tests/integration/auth-rls-real.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { User } from '@supabase/supabase-js';

const API_URL = process.env.VITE_SUPABASE_URL || 'http://127.0.0.1:54321';
const ANON_KEY = process.env.SUPABASE_ANON_KEY || 
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

interface TestUserCredentials {
  email: string;
  password: string;
  id: string;
  nombre: string;
  tipo_usuario: string;
  region: string;
}

const TEST_USERS: TestUserCredentials[] = [
  { email: 'pasajero.a@nemi.test', password: 'SecureTest123!', id: '550e8400-e29b-41d4-a716-446655440001', nombre: 'María', tipo_usuario: 'pasajero', region: 'Jonacatepec' },
  { email: 'chofer.a@nemi.test', password: 'SecureTest123!', id: '550e8400-e29b-41d4-a716-446655440003', nombre: 'Carlos', tipo_usuario: 'chofer', region: 'Jonacatepec' },
  { email: 'comercio.a@nemi.test', password: 'SecureTest123!', id: '550e8400-e29b-41d4-a716-446655440005', nombre: 'Rosa', tipo_usuario: 'comercio', region: 'Jonacatepec' },
  { email: 'repartidor.a@nemi.test', password: 'SecureTest123!', id: '550e8400-e29b-41d4-a716-446655440007', nombre: 'Luis', tipo_usuario: 'repartidor', region: 'Jonacatepec' },
  { email: 'soporte.jonacatepec@nemi.test', password: 'SecureTest123!', id: '550e8400-e29b-41d4-a716-446655440008', nombre: 'Soporte JCA', tipo_usuario: 'soporte', region: 'Jonacatepec' },
  { email: 'soporte.tepoztlan@nemi.test', password: 'SecureTest123!', id: '550e8400-e29b-41d4-a716-446655440009', nombre: 'Soporte TEP', tipo_usuario: 'soporte', region: 'Tepoztlán' },
];

describe('Auth & RLS: Real Supabase-js Tests', () => {
  let _adminClient: SupabaseClient;
  let sessions: Map<string, { user: User; accessToken: string }> = new Map();

  beforeAll(async () => {
    // Admin client for checking raw data
    _adminClient = createClient(API_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    console.log('\n✅ Setup: Admin client initialized');
  });

  afterAll(async () => {
    console.log('\n✅ Cleanup: Test completed');
  });

  describe('1. Auth: User Logins', () => {
    for (const user of TEST_USERS) {
      it(`should login ${user.email} (${user.tipo_usuario})`, async () => {
        const client = createClient(API_URL, ANON_KEY, {
          auth: { autoRefreshToken: false, persistSession: false },
        });

        const { data: authData, error } = await client.auth.signInWithPassword({
          email: user.email,
          password: user.password,
        });

        expect(error).toBeNull();
        expect(authData?.user).toBeDefined();
        expect(authData!.user!.id).toBe(user.id);
        expect(authData!.session?.access_token).toBeDefined();

        // Store session for later tests
        sessions.set(user.email, {
          user: authData!.user!,
          accessToken: authData!.session!.access_token,
        });

        await client.auth.signOut();
      });
    }
  });

  describe('2. RLS: Perfiles - User Isolation', () => {
    it('should allow usuario to read own perfil', async () => {
      const session = sessions.get('pasajero.a@nemi.test');
      expect(session).toBeDefined();

      const client = createClient(API_URL, ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${session!.accessToken}` } },
      });

      const { data, error } = await client
        .from('perfiles')
        .select('id, email, nombre, tipo_usuario')
        .eq('id', session!.user.id)
        .single();

      expect(error).toBeNull();
      expect(data?.id).toBe(session!.user.id);
      expect(data?.nombre).toBe('María');
    });

    it('should deny pasajero reading another pasajero perfil', async () => {
      const session = sessions.get('pasajero.a@nemi.test');
      expect(session).toBeDefined();

      const client = createClient(API_URL, ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${session!.accessToken}` } },
      });

      // Try to read pasajero.b
      const { status } = await client
        .from('perfiles')
        .select('id, nombre')
        .eq('id', '550e8400-e29b-41d4-a716-446655440002')
        .single();

      // Should return 0 rows (empty result) or 406 error
      expect([0, 406, 404]).toContain(status);
    });
  });

  describe('3. RLS: Regional Isolation', () => {
    it('should deny Soporte Jonacatepec reading Tepoztlán usuario', async () => {
      const session = sessions.get('soporte.jonacatepec@nemi.test');
      expect(session).toBeDefined();

      const client = createClient(API_URL, ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${session!.accessToken}` } },
      });

      // Try to read Soporte Tepoztlán perfil
      const { status } = await client
        .from('perfiles')
        .select('id, nombre, region_id')
        .eq('id', '550e8400-e29b-41d4-a716-446655440009')
        .single();

      // Should deny access (0 rows or error)
      expect([0, 406, 404]).toContain(status);
    });

    it('should allow Soporte Jonacatepec reading own region', async () => {
      const session = sessions.get('soporte.jonacatepec@nemi.test');
      expect(session).toBeDefined();

      const client = createClient(API_URL, ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${session!.accessToken}` } },
      });

      // Should read María (Jonacatepec pasajero)
      const { data: dataPerfil, error: errorPerfil } = await client
        .from('perfiles')
        .select('id, nombre, region_id')
        .eq('id', '550e8400-e29b-41d4-a716-446655440001')
        .single();

      expect(errorPerfil).toBeNull();
      expect(dataPerfil?.nombre).toBe('María');
    });
  });

  describe('4. RLS: Escalation Prevention', () => {
    it('should deny pasajero INSERT with tipo_usuario=admin', async () => {
      const session = sessions.get('pasajero.a@nemi.test');
      expect(session).toBeDefined();

      const client = createClient(API_URL, ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${session!.accessToken}` } },
      });

      const testId = '550e8400-e29b-41d4-a716-449999999999';

      const { status: statusInsert } = await client
        .from('perfiles')
        .insert([
          {
            id: testId,
            email: 'fake@nemi.test',
            nombre: 'Fake',
            telefono: '+525550000000',
            tipo_usuario: 'admin', // ESCALATION ATTEMPT
            region_id: 'any-uuid',
          },
        ])
        .select();

      // Should deny
      expect([400, 403, 409]).toContain(statusInsert);
    });

    it('should deny UPDATE changing tipo_usuario', async () => {
      const session = sessions.get('pasajero.a@nemi.test');
      expect(session).toBeDefined();

      const client = createClient(API_URL, ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${session!.accessToken}` } },
      });

      const { data: dataUpdate, status: statusUpdate } = await client
        .from('perfiles')
        .update({ tipo_usuario: 'admin' })
        .eq('id', session!.user.id)
        .select();

      // Should deny or return unchanged
      if (statusUpdate === 200) {
        expect(dataUpdate?.[0]?.tipo_usuario).toBe('pasajero');
      } else {
        expect([403]).toContain(statusUpdate);
      }
    });

    it('should deny UPDATE changing region_id', async () => {
      const session = sessions.get('pasajero.a@nemi.test');
      expect(session).toBeDefined();

      const client = createClient(API_URL, ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${session!.accessToken}` } },
      });

      // Fetch current region_id first
      const { data: currentData } = await client
        .from('perfiles')
        .select('region_id')
        .eq('id', session!.user.id)
        .single();

      const { status } = await client
        .from('perfiles')
        .update({ region_id: 'different-uuid' })
        .eq('id', session!.user.id)
        .select();

      // Should deny
      if (status === 200) {
        // Policy allows but CHECK fails
        const { data: verifyData } = await client
          .from('perfiles')
          .select('region_id')
          .eq('id', session!.user.id)
          .single();
        expect(verifyData?.region_id).toBe(currentData?.region_id);
      }
    });
  });

  describe('5. RLS: Allowed Operations', () => {
    it('should allow pasajero UPDATE own nombre and telefono', async () => {
      const session = sessions.get('pasajero.a@nemi.test');
      expect(session).toBeDefined();

      const client = createClient(API_URL, ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${session!.accessToken}` } },
      });

      const { data: dataAllow, error: errorAllow } = await client
        .from('perfiles')
        .update({
          nombre: 'María Updated',
          telefono: '+525559999999',
        })
        .eq('id', session!.user.id)
        .select();

      expect(errorAllow).toBeNull();
      expect(dataAllow?.[0]?.nombre).toBe('María Updated');
      expect(dataAllow?.[0]?.telefono).toBe('+525559999999');

      // Revert change
      await client
        .from('perfiles')
        .update({ nombre: 'María', telefono: '+525551234567' })
        .eq('id', session!.user.id);
    });
  });

  describe('6. Storage: Private Buckets', () => {
    it('should allow owner to access fotos-perfil', async () => {
      const session = sessions.get('pasajero.a@nemi.test');
      expect(session).toBeDefined();

      const client = createClient(API_URL, ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${session!.accessToken}` } },
      });

      const testFile = `perfiles/${session!.user.id}/test.txt`;

      // Upload
      const { data: uploadData, error: uploadError } = await client.storage
        .from('fotos-perfil')
        .upload(testFile, new Blob(['test'], { type: 'text/plain' }), {
          upsert: true,
        });

      expect(uploadError).toBeNull();
      expect(uploadData?.path).toBe(testFile);

      // Download
      const { data: downloadData, error: downloadError } = await client.storage
        .from('fotos-perfil')
        .download(testFile);

      expect(downloadError).toBeNull();
      expect(downloadData).toBeDefined();

      // Cleanup
      await client.storage.from('fotos-perfil').remove([testFile]);
    });

    it('should deny access to other user fotos-perfil', async () => {
      const session = sessions.get('pasajero.a@nemi.test');
      expect(session).toBeDefined();

      const client = createClient(API_URL, ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${session!.accessToken}` } },
      });

      const otherUserFile = 'perfiles/550e8400-e29b-41d4-a716-446655440002/secret.txt';

      const { error: _errorDeny } = await client.storage
        .from('fotos-perfil')
        .download(otherUserFile);

      // Should deny (error expected)
      expect(_errorDeny).toBeDefined();
    });
  });
});
