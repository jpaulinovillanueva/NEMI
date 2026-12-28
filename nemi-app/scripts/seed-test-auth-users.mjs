import {
  TEST_USERS,
  createLocalClients,
  ensureProfile,
  findEmailIdentity,
  listTestUsers,
} from './local-test-auth.mjs';

async function main() {
  const { adminClient, password } = createLocalClients({ admin: true });
  const users = await listTestUsers(adminClient);

  for (const fixture of TEST_USERS) {
    let existing = users.filter((user) => user.email?.toLowerCase() === fixture.email);
    if (existing.length > 1) {
      throw new Error(`Hay cuentas duplicadas para ${fixture.email}; el fixture se detiene sin crear más.`);
    }

    let user = existing[0];
    if (user && !(await findEmailIdentity(adminClient, user.id))) {
      const { error: profileDeleteError } = await adminClient.from('perfiles').delete().eq('email', fixture.email);
      if (profileDeleteError) {
        throw new Error(`No se pudo limpiar el perfil huérfano ${fixture.email}: ${profileDeleteError.message}`);
      }
      const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);
      if (deleteError) throw new Error(`No se pudo reparar la cuenta huérfana ${fixture.email}: ${deleteError.message}`);
      user = undefined;
      console.log(`${fixture.email}: identidad inválida retirada mediante Admin API local; se recrea sin duplicado.`);
    }

    if (user) {
      const { data, error } = await adminClient.auth.admin.updateUserById(user.id, {
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fixture.nombre,
          phone: fixture.telefono,
          tipo_usuario: fixture.role,
          region: fixture.region,
        },
      });
      if (error) throw new Error(`No se pudo corregir ${fixture.email}: ${error.message}`);
      user = data.user;
      console.log(`${fixture.email}: cuenta Auth actualizada.`);
    } else {
      const { data, error } = await adminClient.auth.admin.createUser({
        email: fixture.email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fixture.nombre,
          phone: fixture.telefono,
          tipo_usuario: fixture.role,
          region: fixture.region,
        },
      });
      if (error) throw new Error(`No se pudo crear ${fixture.email} con Admin API local: ${error.message}`);
      user = data.user;
      console.log(`${fixture.email}: cuenta Auth creada.`);
    }

    if (!(await findEmailIdentity(adminClient, user.id))) {
      throw new Error(`${fixture.email} no tiene identidad email después de usar Admin API.`);
    }
    await ensureProfile(adminClient, user, fixture);
  }

  console.log(`Seed local completado: ${TEST_USERS.length} cuentas y perfiles vinculados.`);
}

main().catch((error) => {
  console.error(`Falló el seed local de Auth: ${error.message}`);
  process.exitCode = 1;
});
