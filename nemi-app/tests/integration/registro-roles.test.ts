import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { getLocalSupabaseConfig, getTestPassword } from '../../scripts/local-test-auth.mjs';

const ROLES = [
  { role: 'pasajero', table: 'pasajeros' },
  { role: 'chofer', table: 'choferes' },
  { role: 'comercio', table: 'comercios' },
  { role: 'repartidor', table: 'repartidores' },
];

let adminClient;
let anonClient;
let password;
let region;
const createdUserIds: string[] = [];

function metadataFor(role: string) {
  const metadata: Record<string, unknown> = {
    full_name: 'Cuenta de prueba',
    phone: '5550101',
    user_type: role,
    region_id: region.id,
    zona_habitual_id: null,
    nemi_public_signup: true,
  };

  if (role === 'comercio') {
    metadata.comercio = {
      nombre_establecimiento: 'Comercio de prueba',
      lat: region.lat_centro,
      lng: region.lng_centro,
      direccion_local: 'Referencia de prueba',
      horario_apertura: '09:00',
      horario_cierre: '18:00',
    };
  }

  return metadata;
}

async function buscarUsuario(email: string) {
  const { data, error } = await adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw error;
  return data.users.find((user: { email?: string }) => user.email === email);
}

async function signup(metadata: Record<string, unknown>) {
  const email = `registro-${randomUUID()}@nemi.test`;
  const result = await anonClient.auth.signUp({
    email,
    password,
    options: { data: metadata },
  });
  if (result.data.user) createdUserIds.push(result.data.user.id);
  return { ...result, email };
}

describe('Registro público por rol con Supabase local', () => {
  beforeAll(async () => {
    const config = getLocalSupabaseConfig({ requireServiceRole: true });
    anonClient = createClient(config.apiUrl, config.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false, storageKey: `registro-anon-${randomUUID()}` },
    });
    adminClient = createClient(config.apiUrl, config.serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false, storageKey: `registro-admin-${randomUUID()}` },
    });
    password = getTestPassword();
    const { data, error } = await adminClient
      .from('regiones')
      .select('id, lat_centro, lng_centro')
      .eq('activo', true)
      .eq('operativa', true)
      .limit(1)
      .single();
    if (error) throw error;
    region = data;
  });

  afterAll(async () => {
    if (!adminClient) return;
    for (const userId of createdUserIds) {
      const { error } = await adminClient.auth.admin.deleteUser(userId);
      if (error) throw error;
    }
  });

  it.each(ROLES)('crea perfil y fila de $role en la región elegida', async ({ role, table }) => {
    const { data, error, email } = await signup(metadataFor(role));
    expect(error).toBeNull();
    expect(data.user).not.toBeNull();

    const { data: profile, error: profileError } = await adminClient
      .from('perfiles')
      .select('id, email, tipo_usuario, region_id')
      .eq('id', data.user.id)
      .single();
    expect(profileError).toBeNull();
    expect(profile).toMatchObject({
      id: data.user.id,
      email,
      tipo_usuario: role,
      region_id: region.id,
    });

    for (const roleTable of ['pasajeros', 'choferes', 'comercios', 'repartidores']) {
      const { data: child, error: childError } = await adminClient
        .from(roleTable)
        .select('perfil_id')
        .eq('perfil_id', data.user.id)
        .maybeSingle();
      expect(childError).toBeNull();
      expect(Boolean(child)).toBe(roleTable === table);
    }
  });

  it.each(['soporte', 'admin'])('rechaza el registro público con rol %s sin crear usuario', async (role) => {
    const { data, error, email } = await signup(metadataFor(role));
    expect(error).not.toBeNull();
    expect(data.user).toBeNull();
    expect(await buscarUsuario(email)).toBeUndefined();
  });

  it('revierte Auth y perfil si comercio no proporciona los datos requeridos', async () => {
    const metadata = metadataFor('comercio');
    delete metadata.comercio;
    const { data, error, email } = await signup(metadata);
    expect(error).not.toBeNull();
    expect(data.user).toBeNull();
    expect(await buscarUsuario(email)).toBeUndefined();

    const { data: profile, error: profileError } = await adminClient
      .from('perfiles')
      .select('id')
      .eq('email', email)
      .maybeSingle();
    expect(profileError).toBeNull();
    expect(profile).toBeNull();
  });
});
