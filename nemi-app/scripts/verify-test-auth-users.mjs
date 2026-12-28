import {
  TEST_USERS,
  createLocalClients,
  errorStatus,
  findEmailIdentity,
  listTestUsers,
} from './local-test-auth.mjs';

async function main() {
  const { anonClient, adminClient, password } = createLocalClients({ admin: true });
  const users = await listTestUsers(adminClient);
  const failures = [];

  for (const fixture of TEST_USERS) {
    const matches = users.filter((user) => user.email?.toLowerCase() === fixture.email);
    let expectedId;
    let identityValid = false;
    if (matches.length === 1) {
      expectedId = matches[0].id;
      identityValid = await findEmailIdentity(adminClient, expectedId);
    } else {
      failures.push(`${fixture.email}: Auth ${matches.length ? 'duplicado' : 'ausente'}`);
    }

    const { data, error } = await anonClient.auth.signInWithPassword({
      email: fixture.email,
      password,
    });
    const tokensValid = Boolean(data.session?.access_token && data.session?.refresh_token);
    const userValid = Boolean(data.user && data.user.id === expectedId);
    let profileValid = false;
    let regionValid = false;
    if (data.user) {
      const { data: profile, error: profileError } = await anonClient
        .from('perfiles')
        .select('id, email, nombre, telefono, tipo_usuario, region_id')
        .eq('id', data.user.id)
        .maybeSingle();
      profileValid = !profileError
        && profile?.email === fixture.email
        && profile?.nombre === fixture.nombre
        && profile?.telefono === fixture.telefono
        && profile?.tipo_usuario === fixture.role;
      if (profile?.region_id) {
        const { data: region, error: regionError } = await anonClient
          .from('regiones')
          .select('nombre')
          .eq('id', profile.region_id)
          .maybeSingle();
        regionValid = !regionError && region?.nombre === fixture.region;
      }
    }

    const passed = !error && userValid && tokensValid && identityValid && profileValid && regionValid;
    console.log(JSON.stringify({
      email: fixture.email,
      role: fixture.role,
      region: fixture.region,
      login: error ? 'failed' : 'passed',
      status: errorStatus(error),
      userIdMatches: userValid,
      accessTokenPresent: Boolean(data.session?.access_token),
      refreshTokenPresent: Boolean(data.session?.refresh_token),
      emailIdentityPresent: identityValid,
      profileMatches: profileValid,
      regionMatches: regionValid,
      result: passed ? 'passed' : 'failed',
      error: error?.message,
    }));

    if (!passed) failures.push(`${fixture.email}: validación incompleta`);
    if (data.session) {
      const { error: signOutError } = await anonClient.auth.signOut();
      if (signOutError) failures.push(`${fixture.email}: no se pudo cerrar sesión: ${signOutError.message}`);
    }
  }

  if (failures.length) {
    throw new Error(failures.join('; '));
  }
  console.log(`Verificación local aprobada: ${TEST_USERS.length}/${TEST_USERS.length} logins e identidades.`);
}

main().catch((error) => {
  console.error(`Falló la validación local de Auth: ${error.message}`);
  process.exitCode = 1;
});
