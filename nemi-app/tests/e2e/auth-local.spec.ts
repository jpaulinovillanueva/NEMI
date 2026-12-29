import { randomUUID } from 'node:crypto';
import { test, expect, type Page, type Route } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { createLocalClients } from '../../scripts/local-test-auth.mjs';

const password = process.env.NEMI_TEST_PASSWORD;
const supabaseUrl = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const diagnosticsVariant = process.env.NEMI_E2E_DIAGNOSTICS ?? 'C';
const appBaseURL = process.env.NEMI_E2E_SERVER === 'preview'
  ? 'http://127.0.0.1:4173'
  : 'http://127.0.0.1:5173';
const appOrigin = new URL(appBaseURL).origin;

if (!['A', 'B', 'C'].includes(diagnosticsVariant)) {
  throw new Error(`Variante de diagnóstico E2E no válida: ${diagnosticsVariant}`);
}

const accounts = [
  { email: 'pasajero.a@nemi.test', route: '/pasajero/dashboard', role: 'pasajero' },
  { email: 'pasajero.b@nemi.test', route: '/pasajero/dashboard', role: 'pasajero' },
  { email: 'chofer.a@nemi.test', route: '/chofer/dashboard', role: 'chofer' },
  { email: 'chofer.b@nemi.test', route: '/chofer/dashboard', role: 'chofer' },
  { email: 'comercio.a@nemi.test', route: '/comercio/dashboard', role: 'comercio' },
  { email: 'comercio.b@nemi.test', route: '/comercio/dashboard', role: 'comercio' },
  { email: 'repartidor.a@nemi.test', route: '/repartidor/dashboard', role: 'repartidor' },
  { email: 'soporte.jonacatepec@nemi.test', route: '/soporte/dashboard', role: 'soporte' },
  { email: 'soporte.tepoztlan@nemi.test', route: '/soporte/dashboard', role: 'soporte' },
];

const browserErrors = new WeakMap<Page, Promise<string>[]>();
const browserAudit = new WeakMap<Page, {
  consoleErrors: number;
  pageErrors: number;
  requestFailures: number;
  expectedAbortedRequests: number;
  expectedOfflineFailures: number;
  expectedBlockedRequests: number;
  serverErrors: number;
  criticalNotFound: number;
  consoleErrorDetails: string[];
  pageErrorDetails: string[];
  fetchRequestDetails: string[];
  fetchFailureDetails: string[];
}>();
const browserActors = new WeakMap<Page, string>();
const browserSessions = new WeakMap<Page, boolean>();
const relatedBrowserPages = new WeakMap<Page, Page[]>();
const offlineNetworkExpected = new WeakSet<Page>();
const pausedRequestExpected = new WeakSet<Page>();
const pausedRequestConsoleErrors = new WeakMap<Page, string[]>();
const emptyMapTile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS8AAAAASUVORK5CYII=',
  'base64',
);

async function blockMapTiles(page: Page) {
  const fulfillTile = (route: Route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: emptyMapTile });
  await page.route('https://tile.openstreetmap.org/**', fulfillTile);
  await page.route('https://*.tile.openstreetmap.org/**', fulfillTile);
}

function flushPausedRequestConsoleErrors(page: Page) {
  const pending = pausedRequestConsoleErrors.get(page) ?? [];
  const expectedResponses = browserAudit.get(page)?.expectedBlockedRequests ?? 0;
  if (pending.length !== expectedResponses) {
    for (const message of pending) {
      browserErrors.get(page)?.push(Promise.resolve(message));
    }
  }
  pausedRequestConsoleErrors.delete(page);
}

async function trackBrowserErrors(page: Page, actor = 'unknown') {
  const errors: Promise<string>[] = [];
  const audit = {
    consoleErrors: 0,
    pageErrors: 0,
    requestFailures: 0,
    expectedAbortedRequests: 0,
    expectedOfflineFailures: 0,
    expectedBlockedRequests: 0,
    serverErrors: 0,
    criticalNotFound: 0,
    consoleErrorDetails: [],
    pageErrorDetails: [],
    fetchRequestDetails: [],
    fetchFailureDetails: [],
  };
  browserActors.set(page, actor);
  browserSessions.set(page, false);
  browserErrors.set(page, errors);
  browserAudit.set(page, audit);
  pausedRequestConsoleErrors.set(page, []);
  page.on('console', message => {
    if (message.text().startsWith('NEMI_TEST_FETCH_ATTEMPT ')) {
      audit.fetchRequestDetails.push(message.text());
      return;
    }
    if (message.text().startsWith('NEMI_TEST_FETCH_FAILURE ')) {
      audit.fetchFailureDetails.push(message.text());
      return;
    }
    if (message.type() === 'error') {
      if (
        pausedRequestExpected.has(page)
        && /Failed to load resource/i.test(message.text())
        && /\b400\b/.test(message.text())
      ) {
        pausedRequestConsoleErrors.get(page)?.push(
          `${Date.now()} ${page.url()} ${message.text().slice(0, 500)}`,
        );
        return;
      }
      audit.consoleErrors += 1;
      audit.consoleErrorDetails.push(
        `${Date.now()} ${page.url()} ${message.text().slice(0, 500)}`,
      );
      const details = Promise.all(message.args().map(argument =>
        argument.jsonValue().catch(() => '[unserializable console argument]'),
      )).then(args => `${message.text()} ${JSON.stringify(args)}`);
      errors.push(details);
    }
  });
  page.on('pageerror', error => {
    audit.pageErrors += 1;
    audit.pageErrorDetails.push(
      `${Date.now()} ${page.url()} ${error.stack ?? error.message}`,
    );
    errors.push(Promise.resolve(error.stack ?? error.message));
  });
  page.on('requestfailed', request => {
    if (offlineNetworkExpected.has(page)) {
      audit.expectedOfflineFailures += 1;
      return;
    }
    if (/^(net::ERR_ABORTED|NS_BINDING_ABORTED|Load request cancelled)$/.test(
      request.failure()?.errorText ?? '',
    )) {
      audit.expectedAbortedRequests += 1;
      return;
    }
    audit.requestFailures += 1;
    errors.push(Promise.resolve(
      `requestfailed ${request.method()} ${request.url()}: ${request.failure()?.errorText ?? 'unknown failure'}`,
    ));
  });
  page.on('response', response => {
    const status = response.status();
    const resourceType = response.request().resourceType();
    if (pausedRequestExpected.has(page) && status === 400) {
      const responseUrl = new URL(response.url());
      const isExpectedPausedRequest = response.request().method() === 'POST'
        && responseUrl.pathname === '/rest/v1/rpc/crear_solicitud_viaje';
      if (isExpectedPausedRequest) {
        audit.expectedBlockedRequests += 1;
      } else {
        audit.requestFailures += 1;
        errors.push(Promise.resolve(`Unexpected HTTP 400 ${response.url()}`));
      }
      return;
    }
    if (status >= 500) {
      audit.serverErrors += 1;
      errors.push(Promise.resolve(`HTTP ${status} ${response.url()}`));
    } else if (status === 404 && ['document', 'script', 'stylesheet', 'fetch', 'xhr', 'font', 'image'].includes(resourceType)) {
      audit.criticalNotFound += 1;
      errors.push(Promise.resolve(`HTTP 404 ${resourceType} ${response.url()}`));
    }
  });
  if (diagnosticsVariant === 'C') await page.addInitScript(() => {
    const fetchImpl = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : undefined;
      const requestUrl = input instanceof URL ? input.href : request?.url ?? input;
      const url = new URL(requestUrl, window.location.href);
      const isPostgrest = url.origin !== window.location.origin && url.pathname.startsWith('/rest/v1/');
      if (isPostgrest) {
        const headers = new Headers(init?.headers ?? request?.headers);
        console.info('NEMI_TEST_FETCH_ATTEMPT ' + JSON.stringify({
          url: url.href,
          method: init?.method ?? request?.method ?? 'GET',
          mode: init?.mode ?? request?.mode ?? 'cors',
          credentials: init?.credentials ?? request?.credentials ?? 'same-origin',
          authorizationPresent: headers.has('authorization'),
          apiKeyPresent: headers.has('apikey'),
        }));
      }
      try {
        return await fetchImpl(input, init);
      } catch (error) {
        if (isPostgrest) {
          console.warn('NEMI_TEST_FETCH_FAILURE ' + JSON.stringify({
            url: url.href,
            method: init?.method ?? request?.method ?? 'GET',
            mode: init?.mode ?? request?.mode ?? 'cors',
            credentials: init?.credentials ?? request?.credentials ?? 'same-origin',
            error: error instanceof Error ? error.message : String(error),
          }));
        }
        throw error;
      }
    };
  });
}

function addRelatedBrowserPage(parent: Page, related: Page) {
  relatedBrowserPages.set(parent, [...(relatedBrowserPages.get(parent) ?? []), related]);
}

function safeRequestHeaders(headers: Record<string, string>) {
  const relevant = [
    'origin',
    'referer',
    'access-control-request-method',
    'access-control-request-headers',
    'sec-fetch-mode',
    'sec-fetch-site',
  ];
  return Object.fromEntries(relevant
    .filter(name => headers[name] !== undefined)
    .map(name => [name, headers[name]]));
}

function safeResponseHeaders(headers: Record<string, string>) {
  const relevant = [
    'access-control-allow-origin',
    'access-control-allow-methods',
    'access-control-allow-headers',
    'access-control-allow-credentials',
    'access-control-expose-headers',
    'access-control-max-age',
    'content-type',
    'vary',
  ];
  return Object.fromEntries(relevant
    .filter(name => headers[name] !== undefined)
    .map(name => [name, headers[name]]));
}

function installBrowserNetworkDiagnostics(
  page: Page,
  actor: string,
  events: Record<string, unknown>[],
  pendingBodyReads: Promise<void>[],
  startedAt: number,
  captureExtendedEvents: boolean,
) {
  const supabaseConfigUrl = new URL(supabaseUrl!);
  const supabaseOrigin = supabaseConfigUrl.origin;
  const isSupabaseApiUrl = (rawUrl: string) => {
    const url = new URL(rawUrl);
    const localAlias = ['localhost', '127.0.0.1'].includes(url.hostname)
      && url.port === supabaseConfigUrl.port;
    return (url.origin === supabaseOrigin || localAlias)
      && /^\/(rest|auth|storage)\/v1\//.test(url.pathname);
  };
  const isRelevant = (
    rawUrl: string,
    resourceType: string,
    status?: number,
    includeScriptFailures = false,
  ) => {
    const url = new URL(rawUrl);
    return isSupabaseApiUrl(rawUrl)
      || (url.origin === appOrigin
        && (url.pathname === '/src/services/viaje.ts'
          || url.pathname === '/src/components/chofer/Dashboard.tsx'
          || (status !== undefined && status >= 400)
          || (includeScriptFailures && resourceType === 'script')));
  };
  const record = (event: Record<string, unknown>) => {
    events.push({
      actor,
      sessionState: browserSessions.get(page) ? 'authenticated' : 'not-yet-authenticated',
      elapsedMs: Date.now() - startedAt,
      timestampMs: Date.now(),
      pageUrl: page.url(),
      ...event,
    });
  };

  if (captureExtendedEvents) {
    page.on('framenavigated', frame => {
      if (frame === page.mainFrame()) {
        const currentUrl = new URL(frame.url());
        record({ phase: 'navigation', pathname: currentUrl.pathname });
      }
    });
  }
  page.on('request', request => {
    if (!isRelevant(request.url(), request.resourceType())) return;
    const headers = request.headers();
    record({
      phase: 'request',
      method: request.method(),
      url: request.url(),
      resourceType: request.resourceType(),
      requestHeaders: safeRequestHeaders(headers),
      authorizationPresent: headers.authorization !== undefined,
      apiKeyPresent: headers.apikey !== undefined,
    });
  });
  page.on('response', response => {
    if (!isRelevant(response.url(), response.request().resourceType(), response.status())) return;
    record({
      phase: 'response',
      method: response.request().method(),
      url: response.url(),
      resourceType: response.request().resourceType(),
      status: response.status(),
      responseHeaders: safeResponseHeaders(response.headers()),
    });
    if (captureExtendedEvents && isSupabaseApiUrl(response.url())) {
      pendingBodyReads.push(response.body().then(body => {
        record({
          phase: 'response-body',
          method: response.request().method(),
          url: response.url(),
          status: response.status(),
          byteLength: body.length,
        });
      }).catch(error => {
        record({
          phase: 'response-body-failure',
          method: response.request().method(),
          url: response.url(),
          status: response.status(),
          error: String(error),
        });
      }));
    }
  });
  if (captureExtendedEvents) {
    page.on('requestfinished', request => {
      if (isRelevant(request.url(), request.resourceType())) {
        record({ phase: 'requestfinished', method: request.method(), url: request.url() });
      }
    });
    page.on('requestfailed', request => {
      if (isRelevant(request.url(), request.resourceType(), undefined, true)) {
        record({
          phase: 'requestfailed',
          method: request.method(),
          url: request.url(),
          error: request.failure()?.errorText ?? 'unknown failure',
        });
      }
    });
  }
}

async function login(page: Page, email: string) {
  if (!password) throw new Error('NEMI_TEST_PASSWORD no fue proporcionada por el runner local.');
  const account = accounts.find(candidate => candidate.email === email);
  if (!account) throw new Error(`No hay una ruta E2E configurada para ${email}.`);
  browserActors.set(page, email);

  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(new RegExp(`${account.route.replaceAll('/', '\\/')}$`));
  await expect(page.getByRole('navigation')).toBeVisible();
  browserSessions.set(page, true);
  await page.waitForLoadState('networkidle');
}

async function createRequestFromUI(page: Page, origin: string, destination: string) {
  await page.locator('input[placeholder^="Ej: Frente a la tienda"]').nth(0).fill(origin);
  await page.locator('input[placeholder^="Ej: Frente a la tienda"]').nth(1).fill(destination);
  await page.getByRole('button', { name: /Solicitar viaje/i }).click();
  await expect(page.getByRole('status')).toContainText('Solicitud creada. El chofer propone el precio por plaza');
}

async function offerRequestAndConfirm(
  passengerPage: Page,
  driverPage: Page,
  origin: string,
  price = '25',
) {
  await driverPage.goto('/chofer/solicitudes-disponibles');
  const requestCard = driverPage.locator('article').filter({ hasText: origin });
  await expect(requestCard).toHaveCount(1, { timeout: 15_000 });
  await requestCard.getByLabel('Tu precio por pasajero (MXN)').fill(price);
  await requestCard.getByRole('button', { name: 'Proponer precio por plaza' }).click();
  await expect(driverPage.getByText('Oferta enviada al pasajero. El viaje solo se crea cuando confirme.'))
    .toBeVisible();
  await expect(passengerPage.getByText(/Oferta del chofer:/)).toBeVisible({ timeout: 20_000 });
  await passengerPage.getByRole('button', { name: 'Confirmar oferta' }).click();
  await expect(passengerPage.getByText(/Precio guardado:/)).toBeVisible();
}

async function cleanupCancellationFixtures(
  adminClient: ReturnType<typeof createLocalClients>['adminClient'],
  passengerId: string,
  originReferences: string[],
) {
  if (!adminClient) throw new Error('La limpieza requiere Admin API local para fixtures, no para representar al usuario.');

  const { data: requests, error: requestsError } = await adminClient
    .from('solicitudes_viaje')
    .select('id')
    .in('origen_referencia', originReferences);
  if (requestsError) throw requestsError;
  const requestIds = requests.map(request => request.id);

  const { data: trips, error: tripsError } = await adminClient
    .from('viajes')
    .select('id')
    .in('solicitud_id', requestIds);
  if (tripsError) throw tripsError;
  const tripIds = trips.map(trip => trip.id);

  if (tripIds.length > 0) {
    const { data: cancellations, error: cancellationLookupError } = await adminClient
      .from('cancelaciones')
      .select('id')
      .eq('usuario_id', passengerId)
      .eq('tipo_servicio', 'viaje')
      .in('id_servicio', tripIds);
    if (cancellationLookupError) throw cancellationLookupError;
    const cancellationIds = cancellations.map(cancellation => cancellation.id);
    if (cancellationIds.length > 0) {
      const { error: auditError } = await adminClient
        .from('auditoria')
        .delete()
        .eq('accion', 'cancelacion_revertida')
        .eq('tabla', 'cancelaciones')
        .in('registro_id', cancellationIds);
      if (auditError) throw auditError;
      const { error: cancellationError } = await adminClient
        .from('cancelaciones')
        .delete()
        .eq('usuario_id', passengerId)
        .eq('tipo_servicio', 'viaje')
        .in('id_servicio', tripIds);
      if (cancellationError) throw cancellationError;
    }
    const { error: incidentError } = await adminClient
      .from('incidencias')
      .delete()
      .eq('origen_id', passengerId)
      .in('viaje_id', tripIds);
    if (incidentError) throw incidentError;
    const { error } = await adminClient.from('viajes').delete().in('id', tripIds);
    if (error) throw error;
  }
  if (requestIds.length > 0) {
    const { error: requestDeleteError } = await adminClient
      .from('solicitudes_viaje')
      .delete()
      .in('id', requestIds);
    if (requestDeleteError) throw requestDeleteError;
  }
}

test.describe('E2E con Supabase Auth local real', () => {
  test.beforeEach(async ({ page }) => {
    await trackBrowserErrors(page);
  });

  test.afterEach(async ({ page }, testInfo) => {
    const pages = [page, ...(relatedBrowserPages.get(page) ?? [])];
    const errors = (await Promise.all(pages.map(async actorPage => {
      const actor = browserActors.get(actorPage) ?? 'unknown';
      return (await Promise.all(browserErrors.get(actorPage) ?? [])).map(error => `${actor}: ${error}`);
    }))).flat();
    const audits = pages.map(actorPage => ({
      actor: browserActors.get(actorPage) ?? 'unknown',
      ...(browserAudit.get(actorPage) ?? {}),
    }));
    console.log(JSON.stringify({
      kind: 'browser-signal-audit',
      project: testInfo.project.name,
      pages: audits,
    }));
    expect(errors).toEqual([]);
  });

  for (const account of accounts) {
    test(`${account.email} inicia sesión y abre la ruta de ${account.role}`, async ({ page }) => {
      await blockMapTiles(page);
      await login(page, account.email);
      await expect(page).toHaveURL(new RegExp(`${account.route.replaceAll('/', '\\/')}$`));
      await expect(page.getByText('Acceso denegado')).toHaveCount(0);
      await expect(page.locator('body')).not.toBeEmpty();
    });
  }

  test('restaura la sesión real después de recargar y protege rutas de otro rol', async ({ page }) => {
    await blockMapTiles(page);
    await login(page, accounts[0].email);
    await expect(page).toHaveURL(/\/pasajero\/dashboard$/);
    await expect(page.getByText('Mis viajes')).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/\/pasajero\/dashboard$/);
    await expect(page.getByText('Mis viajes')).toBeVisible();

    await page.goto('/chofer/dashboard');
    await expect(page.getByText('Acceso denegado')).toBeVisible();
  });

  test('sincroniza una edición encolada sin conexión al reconectar', async ({ page, context }) => {
    await login(page, 'pasajero.a@nemi.test');
    const client = createClient(supabaseUrl!, anonKey!, {
      auth: { autoRefreshToken: false, persistSession: false, storageKey: `e2e-offline-${randomUUID()}` },
    });
    const loginResult = await client.auth.signInWithPassword({
      email: 'pasajero.a@nemi.test',
      password: password!,
    });
    if (loginResult.error) throw loginResult.error;

    const profile = await client.from('perfiles').select('nombre')
      .eq('id', loginResult.data.user.id).single();
    if (profile.error) throw profile.error;
    const originalName = profile.data.nombre;
    const queuedName = `Sincronizado E2E ${randomUUID()}`;
    const idempotencyKey = randomUUID();
    const queueItemId = `${loginResult.data.user.id}:${idempotencyKey}`;

    let flowError: unknown;
    try {
      await page.evaluate(async () => {
        await Promise.all([
          import('/src/services/offline/database.ts'),
          import('/src/services/sync.ts'),
          import('/src/config/supabase.ts'),
        ]);
      });
      offlineNetworkExpected.add(page);
      await context.setOffline(true);
      await page.evaluate(async item => {
        const { offlineDb } = await import('/src/services/offline/database.ts');
        const queued = await offlineDb.agregarACola(item);
        if (queued.estado !== 'pendiente_local') throw new Error('La operación no quedó pendiente localmente.');
      }, {
        usuarioId: loginResult.data.user.id,
        tipo: 'actualizar',
        tabla: 'perfiles',
        datos: { id: loginResult.data.user.id, nombre: queuedName },
        idempotencyKey,
      });
      await expect(page.getByRole('status', { name: 'Estado de sincronización: Pendiente local' }))
        .toBeVisible();
      await context.setOffline(false);
      offlineNetworkExpected.delete(page);
      await page.evaluate(async () => {
        const { syncManager } = await import('/src/services/sync.ts');
        await syncManager.sincronizar();
      });
      await expect.poll(async () => {
        const currentProfile = await client.from('perfiles').select('nombre')
          .eq('id', loginResult.data.user.id).single();
        if (currentProfile.error) throw currentProfile.error;
        return currentProfile.data.nombre;
      }, { timeout: 20000 }).toBe(queuedName);
      await expect(page.getByRole('status', { name: 'Estado de sincronización: Confirmada' }))
        .toBeVisible();
    } catch (error) {
      flowError = error;
    }

    const cleanupErrors: string[] = [];
    try {
      await context.setOffline(false);
      offlineNetworkExpected.delete(page);
    } catch (error) {
      cleanupErrors.push(`restablecer conexión: ${String(error)}`);
    }
    try {
      const restore = await client.from('perfiles')
        .update({ nombre: originalName }).eq('id', loginResult.data.user.id);
      if (restore.error) throw restore.error;
    } catch (error) {
      cleanupErrors.push(`restaurar perfil: ${String(error)}`);
    }
    try {
      await page.evaluate(async itemId => {
        const { offlineDb } = await import('/src/services/offline/database.ts');
        await offlineDb.actualizarEstado(itemId, 'confirmado');
      }, queueItemId);
    } catch (error) {
      cleanupErrors.push(`limpiar cola offline: ${String(error)}`);
    }
    try {
      await client.auth.signOut();
    } catch (error) {
      cleanupErrors.push(`cerrar sesión: ${String(error)}`);
    }
    if (flowError) throw flowError;
    if (cleanupErrors.length) {
      throw new Error(`Falló la limpieza E2E offline: ${cleanupErrors.join('; ')}`);
    }
  });

  test('pasajero crea una solicitud real de viaje desde la aplicación', async ({ page }) => {
    await blockMapTiles(page);
    await login(page, accounts[0].email);
    await page.goto('/pasajero/solicitar-viaje');

    const origin = `E2E origen ${randomUUID()}`;
    const client = createClient(supabaseUrl!, anonKey!, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        storageKey: `nemi-e2e-cleanup-${randomUUID()}`,
      },
    });
    try {
      await createRequestFromUI(page, origin, 'E2E destino local');

      const { error: loginError } = await client.auth.signInWithPassword({
        email: accounts[0].email,
        password: password!,
      });
      if (loginError) throw loginError;
      const { data: request, error: requestError } = await client
        .from('solicitudes_viaje')
        .select('id')
        .eq('origen_referencia', origin)
        .single();
      if (requestError) throw requestError;

      const { error: cleanupError } = await client
        .from('solicitudes_viaje')
        .update({ estado: 'cancelada' })
        .eq('id', request.id);
      if (cleanupError) throw cleanupError;
    } finally {
      await client.auth.signOut();
    }
  });

  test('pasajero crea solicitud, chofer inicia turno y acepta el viaje con Auth real', async ({ page, browser }) => {
    test.setTimeout(90_000);
    const networkEvents: Record<string, unknown>[] = [];
    const pendingBodyReads: Promise<void>[] = [];
    const diagnosticStart = Date.now();
    const recordFlowStep = (step: string) => {
      console.log(JSON.stringify({
        kind: 'browser-flow-step',
        step,
        elapsedMs: Date.now() - diagnosticStart,
      }));
    };
    if (diagnosticsVariant !== 'A') {
      installBrowserNetworkDiagnostics(
        page,
        'pasajero.a@nemi.test',
        networkEvents,
        pendingBodyReads,
        diagnosticStart,
        diagnosticsVariant === 'C',
      );
    }
    await blockMapTiles(page);
    await login(page, 'pasajero.a@nemi.test');

    const origin = `E2E flujo chofer ${randomUUID()}`;
    const passengerClient = createClient(supabaseUrl!, anonKey!, {
      auth: { autoRefreshToken: false, persistSession: false, storageKey: `e2e-passenger-${randomUUID()}` },
    });
    const driverClient = createClient(supabaseUrl!, anonKey!, {
      auth: { autoRefreshToken: false, persistSession: false, storageKey: `e2e-driver-${randomUUID()}` },
    });
    const driverContext = await browser.newContext({ baseURL: appBaseURL });
    const driverPage = await driverContext.newPage();
    await trackBrowserErrors(driverPage, 'chofer.a@nemi.test');
    addRelatedBrowserPage(page, driverPage);
    if (diagnosticsVariant !== 'A') {
      installBrowserNetworkDiagnostics(
        driverPage,
        'chofer.a@nemi.test',
        networkEvents,
        pendingBodyReads,
        diagnosticStart,
        diagnosticsVariant === 'C',
      );
    }

    let requestId: string | null = null;
    let tripId: string | null = null;
    let turnId: string | null = null;
    let flowError: unknown;
    try {
      await page.goto('/pasajero/solicitar-viaje');
      await createRequestFromUI(page, origin, 'E2E destino de prueba');

      recordFlowStep('passenger-auth-verification-start');
      const passengerLogin = await passengerClient.auth.signInWithPassword({
        email: 'pasajero.a@nemi.test',
        password: password!,
      });
      if (passengerLogin.error) throw passengerLogin.error;
      recordFlowStep('passenger-auth-verification-complete');
      recordFlowStep('request-query-start');
      const request = await passengerClient.from('solicitudes_viaje')
        .select('id').eq('origen_referencia', origin).single();
      if (request.error) throw request.error;
      requestId = request.data.id;
      recordFlowStep('request-query-complete');

      await blockMapTiles(driverPage);
      recordFlowStep('driver-login-start');
      await login(driverPage, 'chofer.a@nemi.test');
      recordFlowStep('driver-login-complete');
      await expect(driverPage.getByRole('heading', { name: '⏸️ Sin turno activo' })).toBeVisible();
      await driverPage.goto('/chofer/seleccionar-vehiculo');
      await driverPage.getByRole('button', { name: '✅ Seleccionar' }).first().click();
      await expect(driverPage).toHaveURL(/\/chofer\/dashboard$/);
      await expect(driverPage.getByRole('heading', { name: '⏸️ Sin turno activo' })).toBeVisible();

      await driverPage.goto('/chofer/turno');
      await driverPage.getByRole('button', { name: '🟢 Iniciar Turno' }).click();
      await driverPage.getByRole('button', { name: 'Confirmar', exact: true }).click();
      await expect(driverPage).toHaveURL(/\/chofer\/dashboard$/);
      await expect(driverPage.getByRole('heading', { name: '🕐 Turno en progreso' })).toBeVisible();

      const driverLogin = await driverClient.auth.signInWithPassword({
        email: 'chofer.a@nemi.test',
        password: password!,
      });
      if (driverLogin.error) throw driverLogin.error;
      const driverRole = await driverClient.from('choferes').select('id')
        .eq('perfil_id', driverLogin.data.user.id).single();
      if (driverRole.error) throw new Error(`No se pudo consultar el chofer E2E: ${driverRole.error.message}`);
      const activeTurn = await driverClient.from('turnos_chofer').select('id, vehiculo_id')
        .eq('chofer_id', driverRole.data.id).eq('estado', 'activo').single();
      if (activeTurn.error) throw new Error(`No se pudo consultar el turno activo E2E: ${activeTurn.error.message}`);
      turnId = activeTurn.data.id;

      await driverPage.goto('/chofer/turno');
      await expect(driverPage.getByRole('heading', { name: 'Turno Activo' }).last()).toBeVisible();
      await expect(driverPage.getByRole('button', { name: '🟢 Iniciar Turno' })).toHaveCount(0);
      const secondTurn = await driverClient.from('turnos_chofer').insert({
        chofer_id: driverRole.data.id,
        vehiculo_id: activeTurn.data.vehiculo_id,
        estado: 'activo',
        inicio: new Date().toISOString(),
      }).select('id');
      if (!secondTurn.error) {
        const duplicateTurnId = secondTurn.data?.[0]?.id;
        if (duplicateTurnId) {
          const cleanupDuplicate = await driverClient.from('turnos_chofer').update({
            estado: 'finalizado',
            fin: new Date().toISOString(),
          }).eq('id', duplicateTurnId);
          if (cleanupDuplicate.error) {
            throw new Error(`Se creó un segundo turno y no se pudo cerrar el fixture: ${cleanupDuplicate.error.message}`);
          }
        }
        throw new Error('La API permitió crear un segundo turno activo para el chofer.');
      }
      console.log(JSON.stringify({
        actor: 'chofer.a@nemi.test',
        rol: 'chofer',
        region: 'Jonacatepec',
        tablaRpc: 'turnos_chofer',
        resultadoEsperado: 'segundo turno rechazado',
        resultadoReal: 'rechazado',
        statusHttp: secondTurn.status ?? secondTurn.error.status ?? null,
        errorPostgres: secondTurn.error.code ?? secondTurn.error.message,
      }));

      await offerRequestAndConfirm(page, driverPage, origin, '30');

      const trip = await driverClient.from('viajes').select('id, estado, solicitud_id')
        .eq('solicitud_id', requestId).single();
      if (trip.error) throw trip.error;
      tripId = trip.data.id;
      expect(trip.data.estado).toBe('asignado');
      expect(trip.data.solicitud_id).toBe(requestId);

      await page.goto(`/pasajero/viaje/${tripId}/reportar`);
      await page.getByRole('button', { name: /Otro motivo/ }).click();
      await page.getByPlaceholder('Escribe aquí tu descripción...')
        .fill(`Incidencia E2E regional ${randomUUID()}: prueba sintética`);
      await page.getByRole('button', { name: /Enviar Reporte/ }).click();
      await page.getByRole('button', { name: 'Sí, reportar' }).click();
      await expect(page.getByRole('heading', { name: 'Incidencia Reportada' })).toBeVisible();
      await expect(page).toHaveURL(/\/pasajero\/incidencias$/);
      await expect(page.getByRole('heading', { name: 'Mis incidencias' }).last()).toBeVisible();
    } catch (error) {
      flowError = error;
    }

    const cleanupErrors: string[] = [];
    if (tripId) {
      try {
        const cleanupTrip = await driverClient.rpc('transicionar_estado_viaje', {
          p_viaje_id: tripId,
          p_nuevo_estado: 'cancelado',
          p_razon: 'Fixture E2E local',
        });
        if (cleanupTrip.error) throw cleanupTrip.error;
      } catch (error) {
        cleanupErrors.push(`viaje: ${String(error)}`);
      }
    }
    if (turnId) {
      try {
        const cleanupTurn = await driverClient.from('turnos_chofer')
          .update({ estado: 'finalizado', fin: new Date().toISOString() }).eq('id', turnId);
        if (cleanupTurn.error) throw cleanupTurn.error;
      } catch (error) {
        cleanupErrors.push(`turno: ${String(error)}`);
      }
    }
    if (requestId) {
      try {
        const cleanupRequest = await passengerClient.from('solicitudes_viaje')
          .update({ estado: 'cancelada' }).eq('id', requestId);
        if (cleanupRequest.error) throw cleanupRequest.error;
      } catch (error) {
        cleanupErrors.push(`solicitud: ${String(error)}`);
      }
    }
    try {
      await Promise.all([passengerClient.auth.signOut(), driverClient.auth.signOut()]);
    } catch (error) {
      cleanupErrors.push(`sesiones: ${String(error)}`);
    }
    try {
      await driverContext.close();
    } catch (error) {
      cleanupErrors.push(`contexto del chofer: ${String(error)}`);
    }

    await Promise.all(pendingBodyReads);
    console.log(JSON.stringify({
      kind: 'browser-network-diagnostics',
      events: networkEvents,
    }));
    if (flowError) throw flowError;
    if (cleanupErrors.length) {
      throw new Error(`Falló la limpieza de fixtures locales: ${cleanupErrors.join('; ')}`);
    }
  });

  test('registra cinco cancelaciones en UI y confirma advertencia y pausa', async ({ page, browser }, testInfo) => {
    test.setTimeout(180_000);
    await blockMapTiles(page);
    await login(page, 'pasajero.a@nemi.test');

    const { adminClient } = createLocalClients({ admin: true });
    const blockedOrigin = `E2E pausa bloqueada ${testInfo.project.name} ${randomUUID()}`;
    const recoveryOrigin = `E2E solicitud recuperada ${testInfo.project.name} ${randomUUID()}`;
    const fixtureOrigins = Array.from({ length: 5 }, (_, index) =>
      `E2E cancelación ${testInfo.project.name} ${randomUUID()} ${index + 1}`,
    ).concat(blockedOrigin, recoveryOrigin);
    const supportMarker = `E2E-A06-A07-${testInfo.project.name}-${Date.now()}`;
    const reversalReason = `Revisión sintética E2E ${testInfo.project.name}`;
    const passengerClient = createClient(supabaseUrl!, anonKey!, {
      auth: { autoRefreshToken: false, persistSession: false, storageKey: `e2e-cancel-passenger-${randomUUID()}` },
    });
    const driverClient = createClient(supabaseUrl!, anonKey!, {
      auth: { autoRefreshToken: false, persistSession: false, storageKey: `e2e-cancel-driver-${randomUUID()}` },
    });
    const testContextOptions = {
      baseURL: appBaseURL,
      viewport: testInfo.project.use.viewport,
      deviceScaleFactor: testInfo.project.use.deviceScaleFactor,
      isMobile: testInfo.project.use.isMobile,
      hasTouch: testInfo.project.use.hasTouch,
    };
    const driverContext = await browser.newContext(testContextOptions);
    const driverPage = await driverContext.newPage();
    await trackBrowserErrors(driverPage, 'chofer.a@nemi.test');
    addRelatedBrowserPage(page, driverPage);

    let supportPage: Page | null = null;
    let otherRegionPage: Page | null = null;
    let turnoId: string | null = null;
    let turnoCreadoPorPrueba = false;
    let passengerId: string | null = null;
    let supportCancellationId: string | null = null;
    let flowError: unknown;
    try {
      const passengerLogin = await passengerClient.auth.signInWithPassword({
        email: 'pasajero.a@nemi.test',
        password: password!,
      });
      if (passengerLogin.error) throw passengerLogin.error;
      passengerId = passengerLogin.data.user.id;
      await cleanupCancellationFixtures(adminClient, passengerId, fixtureOrigins);
      const driverLogin = await driverClient.auth.signInWithPassword({
        email: 'chofer.a@nemi.test',
        password: password!,
      });
      if (driverLogin.error) throw driverLogin.error;
      const driverRole = await driverClient.from('choferes').select('id')
        .eq('perfil_id', driverLogin.data.user.id).single();
      if (driverRole.error) throw new Error(`No se pudo consultar el chofer para cancelaciones E2E: ${driverRole.error.message}`);

      const currentTurns = await driverClient.from('turnos_chofer').select('id')
        .eq('chofer_id', driverRole.data.id).eq('estado', 'activo');
      if (currentTurns.error) throw new Error(`No se pudo consultar el turno previo del chofer: ${currentTurns.error.message}`);
      if (currentTurns.data.length > 1) {
        throw new Error(`El chofer de prueba tiene ${currentTurns.data.length} turnos activos; no se modificará ninguno.`);
      }

      await blockMapTiles(driverPage);
      await login(driverPage, 'chofer.a@nemi.test');
      if (currentTurns.data.length === 1) {
        turnoId = currentTurns.data[0].id;
        await expect(driverPage.getByText('Turno en progreso')).toBeVisible();
      } else {
        await driverPage.goto('/chofer/seleccionar-vehiculo');
        await driverPage.getByRole('button', { name: '✅ Seleccionar' }).first().click();
        await expect(driverPage).toHaveURL(/\/chofer\/dashboard$/);
        await driverPage.getByRole('button', { name: 'Iniciar turno', exact: true }).click();
        await expect(driverPage.getByRole('button', { name: '🟢 Iniciar Turno' })).toBeVisible({ timeout: 15_000 });
        await driverPage.getByRole('button', { name: '🟢 Iniciar Turno' }).click();
        await driverPage.getByRole('button', { name: 'Confirmar', exact: true }).click();
        await expect(driverPage.getByText('Turno en progreso')).toBeVisible();
        const activeTurns = await driverClient.from('turnos_chofer').select('id, chofer_id, estado')
          .eq('chofer_id', driverRole.data.id).eq('estado', 'activo');
        if (activeTurns.error) throw new Error(`No se pudo consultar el turno de cancelaciones E2E: ${activeTurns.error.message}`);
        if (activeTurns.data.length !== 1) {
          throw new Error(`Se esperaba un turno activo visible para el chofer ${driverRole.data.id}; se encontraron ${activeTurns.data.length}.`);
        }
        turnoId = activeTurns.data[0].id;
        turnoCreadoPorPrueba = true;
      }

      for (let cancellationNumber = 1; cancellationNumber <= 5; cancellationNumber += 1) {
        const origin = fixtureOrigins[cancellationNumber - 1];
        await page.getByRole('button', { name: '+ Solicitar viaje' }).click();
        await expect(page).toHaveURL(/\/pasajero\/solicitar-viaje$/);
        await createRequestFromUI(page, origin, 'Destino E2E cancelación');

        const request = await passengerClient.from('solicitudes_viaje').select('id')
          .eq('origen_referencia', origin).single();
        if (request.error) throw new Error(`No se pudo consultar solicitud ${cancellationNumber}: ${request.error.message}`);
        await offerRequestAndConfirm(page, driverPage, origin, '25');

        const trip = await passengerClient.from('viajes').select('id')
          .eq('solicitud_id', request.data.id).single();
        if (trip.error) throw new Error(`No se pudo consultar viaje ${cancellationNumber}: ${trip.error.message}`);
        await page.goto(`/pasajero/viaje/${trip.data.id}/cancelar`);
        const cancelButton = page.getByRole('button', { name: 'Cancelar viaje', exact: true });
        await expect(cancelButton).toBeDisabled();
        await page.getByLabel('Cambio de planes').click();
        if (cancellationNumber === 5) {
          await page.getByPlaceholder('Cuéntanos más sobre tu cancelación...').fill(supportMarker);
        }
        await expect(cancelButton).toBeEnabled();
        await cancelButton.click();
        await page.getByRole('button', { name: 'Sí, cancelar' }).click();
        await expect(page.getByRole('heading', { name: 'Viaje cancelado' })).toBeVisible();
        const cancellationMessage = await page.getByRole('status').innerText();
        if (cancellationNumber === 4) {
          expect(cancellationMessage).toContain('cuatro cancelaciones atribuibles');
        } else if (cancellationNumber === 5) {
          expect(cancellationMessage).toContain('pausa temporal de 24 horas');
        } else {
          expect(cancellationMessage).toContain('cancelaciones frecuentes');
        }
        expect(cancellationMessage).not.toMatch(/\b(?:select|insert|update|delete)\b/i);
        expect(cancellationMessage).not.toMatch(/\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/i);
        await expect(page.getByRole('button', { name: 'Consultar mi historial' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Contactar a soporte' })).toBeVisible();
        await page.getByRole('button', { name: 'Volver al inicio' }).click();
        await expect(page).toHaveURL(/\/pasajero\/dashboard$/);
        await expect(page.getByRole('button', { name: '+ Solicitar viaje' })).toBeVisible();

        const cancellation = await passengerClient.from('cancelaciones')
          .select('id, numero_en_30d, nivel, pausa_hasta')
          .eq('id_servicio', trip.data.id).maybeSingle();
        if (cancellation.error) throw new Error(`No se pudo consultar cancelación ${cancellationNumber}: ${cancellation.error.message}`);
        if (!cancellation.data) throw new Error(`No se registró la cancelación ${cancellationNumber} para el viaje ${trip.data.id}.`);
        expect(cancellation.data.numero_en_30d).toBe(cancellationNumber);
        expect(cancellation.data.nivel).toBe(cancellationNumber === 4 ? 'advertencia' : cancellationNumber === 5 ? 'pausa' : 'aviso');
        if (cancellationNumber === 5) {
          supportCancellationId = cancellation.data.id;
          const pauseUntil = new Date(cancellation.data.pausa_hasta).getTime();
          expect(pauseUntil - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);
          expect(pauseUntil - Date.now()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
        }
        await driverPage.goBack();
        await expect(driverPage).toHaveURL(/\/chofer\/dashboard$/);
        await expect(driverPage.getByText('Turno en progreso')).toBeVisible();
      }

      await page.getByRole('button', { name: '+ Solicitar viaje' }).click();
      await expect(page).toHaveURL(/\/pasajero\/solicitar-viaje$/);
      await page.locator('input[placeholder^="Ej: Frente a la tienda"]').nth(0).fill(blockedOrigin);
      await page.locator('input[placeholder^="Ej: Frente a la tienda"]').nth(1).fill('Destino E2E con pausa');
      pausedRequestExpected.add(page);
      try {
        await page.getByRole('button', { name: 'Solicitar viaje', exact: true }).click();
        await expect(page.getByRole('alert')).toContainText(/pausa|cancelaciones/i);
      } finally {
        flushPausedRequestConsoleErrors(page);
        pausedRequestExpected.delete(page);
      }
      expect(browserAudit.get(page)?.expectedBlockedRequests).toBe(1);
      const blockedRequest = await passengerClient.from('solicitudes_viaje').select('id')
        .eq('origen_referencia', blockedOrigin).maybeSingle();
      if (blockedRequest.error) throw blockedRequest.error;
      expect(blockedRequest.data).toBeNull();

      const supportContext = await browser.newContext(testContextOptions);
      supportPage = await supportContext.newPage();
      await trackBrowserErrors(supportPage, 'soporte.jonacatepec@nemi.test');
      addRelatedBrowserPage(page, supportPage);
      await blockMapTiles(supportPage);
      await login(supportPage, 'soporte.jonacatepec@nemi.test');
      await supportPage.goto('/soporte/casos-cancelacion');
      const targetCancellation = supportPage.locator('li').filter({ hasText: supportMarker });
      await expect(targetCancellation).toHaveCount(1);
      await targetCancellation.getByRole('button', { name: /Revisar cancelación/ }).click();
      const review = supportPage.getByRole('region', { name: 'Revisión de cancelación' });
      await expect(review).toContainText('Contador vigente');
      await expect(review.getByText('5', { exact: true })).toBeVisible();
      await expect(review.getByText('Activa hasta')).toBeVisible();
      await expect(review.getByRole('button', { name: 'Revertir atribución' })).toBeDisabled();
      await supportPage.locator('#motivo-reversion').fill(reversalReason);
      await review.getByRole('button', { name: 'Revertir atribución' }).click();
      await expect(supportPage.getByRole('heading', { name: '¿Revertir esta cancelación?' })).toBeVisible();
      await supportPage.getByRole('button', { name: 'Confirmar', exact: true }).click();
      await expect(
        supportPage.getByRole('status').filter({ hasText: 'Contador vigente: 4' }),
      ).toContainText('Contador vigente: 4');
      await expect(
        supportPage.getByRole('status').filter({ hasText: 'La pausa por cancelaciones fue retirada' }),
      ).toContainText('La pausa por cancelaciones fue retirada');
      await expect(supportPage.getByText(reversalReason)).toBeVisible();
      const reversedCancellation = supportPage.locator('li').filter({ hasText: supportMarker });
      await expect(reversedCancellation).toContainText('Revertida');
      await expect(reversedCancellation.getByRole('button')).toHaveCount(0);

      if (!supportCancellationId) throw new Error('No se guardó el identificador de cancelación para verificar la reversión.');
      const afterReversal = await passengerClient.from('cancelaciones')
        .select('revertida')
        .eq('id', supportCancellationId)
        .single();
      if (afterReversal.error) throw afterReversal.error;
      expect(afterReversal.data.revertida).toBe(true);
      const updatedSummary = await passengerClient.rpc('obtener_resumen_cancelaciones', {});
      if (updatedSummary.error) throw updatedSummary.error;
      const summary = Array.isArray(updatedSummary.data) ? updatedSummary.data[0] : updatedSummary.data;
      expect(summary?.contador_vigente).toBe(4);
      expect(summary?.pausa_activa).toBe(false);

      const otherRegionContext = await browser.newContext(testContextOptions);
      otherRegionPage = await otherRegionContext.newPage();
      await trackBrowserErrors(otherRegionPage, 'soporte.tepoztlan@nemi.test');
      addRelatedBrowserPage(page, otherRegionPage);
      await blockMapTiles(otherRegionPage);
      await login(otherRegionPage, 'soporte.tepoztlan@nemi.test');
      await otherRegionPage.goto('/soporte/casos-cancelacion');
      await expect(otherRegionPage.getByText(supportMarker)).toHaveCount(0);

      await createRequestFromUI(page, recoveryOrigin, 'Destino E2E después de reversión');
      const recoveredRequest = await passengerClient.from('solicitudes_viaje').select('id')
        .eq('origen_referencia', recoveryOrigin).maybeSingle();
      if (recoveredRequest.error) throw recoveredRequest.error;
      expect(recoveredRequest.data).not.toBeNull();
    } catch (error) {
      flowError = error;
    }

    const cleanupErrors: string[] = [];
    if (passengerId) {
      try {
        await cleanupCancellationFixtures(adminClient, passengerId, fixtureOrigins);
      } catch (error) {
        cleanupErrors.push(`fixtures de cancelación: ${String(error)}`);
      }
    }
    if (turnoId && turnoCreadoPorPrueba) {
      try {
        const closeTurn = await driverClient.from('turnos_chofer')
          .update({ estado: 'finalizado', fin: new Date().toISOString() }).eq('id', turnoId);
        if (closeTurn.error) throw closeTurn.error;
      } catch (error) {
        cleanupErrors.push(`turno del chofer: ${String(error)}`);
      }
    }
    try {
      await Promise.all([passengerClient.auth.signOut(), driverClient.auth.signOut()]);
    } catch (error) {
      cleanupErrors.push(`sesiones: ${String(error)}`);
    }
    try {
      await driverContext.close();
    } catch (error) {
      cleanupErrors.push(`contexto del chofer: ${String(error)}`);
    }
    for (const relatedPage of [supportPage, otherRegionPage]) {
      if (relatedPage) {
        try {
          await relatedPage.context().close();
        } catch (error) {
          cleanupErrors.push(`contexto de soporte: ${String(error)}`);
        }
      }
    }
    if (flowError) throw flowError;
    if (cleanupErrors.length) {
      throw new Error(`Falló la limpieza de fixtures locales: ${cleanupErrors.join('; ')}`);
    }
  });

  test('comercio publica producto, procesa pedido y repartidor registra cobro con JWT real', async ({ page, browser }) => {
    await login(page, 'comercio.a@nemi.test');

    const productName = `Producto E2E ${randomUUID()}`;
    const orderReference = `Referencia E2E ${randomUUID()}`;
    const customerName = `Cliente E2E ${randomUUID()}`;
    const commerceClient = createClient(supabaseUrl!, anonKey!, {
      auth: { autoRefreshToken: false, persistSession: false, storageKey: `e2e-commerce-${randomUUID()}` },
    });
    const courierClient = createClient(supabaseUrl!, anonKey!, {
      auth: { autoRefreshToken: false, persistSession: false, storageKey: `e2e-courier-${randomUUID()}` },
    });
    const courierContext = await browser.newContext({ baseURL: appBaseURL });
    const courierPage = await courierContext.newPage();
    await trackBrowserErrors(courierPage, 'repartidor.a@nemi.test');
    addRelatedBrowserPage(page, courierPage);

    let pedidoId: string | null = null;
    let turnoId: string | null = null;
    let orderDelivered = false;
    let flowError: unknown;
    try {
      await page.getByRole('button', { name: '📋 Catálogo' }).click();
      await expect(page).toHaveURL(/\/comercio\/productos$/);
      await expect(page.getByRole('heading', { name: 'Productos', exact: true })).toBeVisible();
      await page.getByLabel('Nombre').fill(productName);
      await expect(page.getByLabel('Nombre')).toHaveValue(productName);
      await page.getByLabel('Descripción').fill('Fixture sintético local');
      await page.getByLabel('Precio ($)').fill('25');
      await page.getByRole('button', { name: '➕ Agregar' }).click();
      await page.getByRole('button', { name: 'Agregar producto' }).click();
      await expect(page.getByRole('status')).toContainText('Producto agregado al catálogo');

      const commerceLogin = await commerceClient.auth.signInWithPassword({
        email: 'comercio.a@nemi.test',
        password: password!,
      });
      if (commerceLogin.error) throw commerceLogin.error;
      const commerce = await commerceClient.from('comercios').select('id')
        .eq('perfil_id', commerceLogin.data.user.id).single();
      if (commerce.error) throw commerce.error;
      const savedProduct = await commerceClient.from('productos').select('id')
        .eq('comercio_id', commerce.data.id).eq('nombre', productName).single();
      if (savedProduct.error) throw savedProduct.error;

      const order = await commerceClient.from('pedidos').insert({
        comercio_id: commerce.data.id,
        cliente_nombre: customerName,
        cliente_telefono: '5550100',
        cliente_lat: 18.79,
        cliente_lng: -98.91,
        cliente_referencia: orderReference,
        articulos: [{ nombre: productName, cantidad: 1, precio: 25 }],
        total_pedido: 25,
        estado: 'pendiente',
        metodo_pago: 'efectivo',
      }).select('id').single();
      if (order.error) throw order.error;
      pedidoId = order.data.id;

      await page.getByRole('button', { name: '← Atrás' }).click();
      await expect(page.getByText(customerName, { exact: true })).toBeVisible();
      await page.getByText(customerName, { exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/comercio/pedido/${pedidoId}$`));
      await expect(page.getByText(productName)).toBeVisible();
      await page.getByRole('button', { name: '✅ Confirmar Pedido' }).click();
      await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
      await expect(page.getByText('✅ Confirmado')).toBeVisible();
      await page.getByRole('button', { name: '👨‍🍳 Comenzar Preparación' }).click();
      await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
      await expect(page.getByText('👨‍🍳 Preparando')).toBeVisible();
      await page.getByRole('button', { name: '📦 Marcar Listo' }).click();
      await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
      await expect(page.getByText('📦 Listo')).toBeVisible();

      const courierLogin = await courierClient.auth.signInWithPassword({
        email: 'repartidor.a@nemi.test',
        password: password!,
      });
      if (courierLogin.error) throw courierLogin.error;
      const courier = await courierClient.from('repartidores').select('id')
        .eq('perfil_id', courierLogin.data.user.id).single();
      if (courier.error) throw courier.error;
      const assignment = await commerceClient.from('pedidos')
        .update({ repartidor_id: courier.data.id, estado: 'asignado' })
        .eq('id', pedidoId).eq('estado', 'listo').select('id').single();
      if (assignment.error) throw assignment.error;

      await login(courierPage, 'repartidor.a@nemi.test');
      await courierPage.goto('/repartidor/turno');
      await courierPage.getByRole('button', { name: '🟢 Iniciar Turno de Reparto' }).click();
      await courierPage.getByRole('button', { name: 'Confirmar', exact: true }).click();
      await expect(courierPage).toHaveURL(/\/repartidor\/dashboard$/);
      await expect(courierPage.getByRole('navigation')).toBeVisible();
      const activeTurn = await courierClient.from('turnos_reparto').select('id')
        .eq('repartidor_id', courier.data.id).eq('estado', 'activo').single();
      if (activeTurn.error) throw activeTurn.error;
      turnoId = activeTurn.data.id;

      await courierPage.goto('/repartidor/asignaciones');
      await expect(courierPage.getByText(`Cliente: ${customerName}`).first()).toBeVisible();
      await courierPage.getByRole('button', { name: '→ 📦 Recogido' }).click();
      await courierPage.getByRole('button', { name: 'Confirmar', exact: true }).click();
      await courierPage.getByRole('button', { name: '→ 🚗 En camino' }).click();
      await courierPage.getByRole('button', { name: 'Confirmar', exact: true }).click();
      await courierPage.getByRole('button', { name: '💳 Cobrar y marcar entregado' }).click();
      await expect(courierPage.getByRole('status')).toContainText('Cobro registrado');

      const [payment, deliveredOrder] = await Promise.all([
        courierClient.from('cobros').select('id, monto, pedido_id')
          .eq('pedido_id', pedidoId).single(),
        courierClient.from('pedidos').select('estado')
          .eq('id', pedidoId).single(),
      ]);
      if (payment.error) throw payment.error;
      if (deliveredOrder.error) throw deliveredOrder.error;
      expect(payment.data.monto).toBe(25);
      expect(deliveredOrder.data.estado).toBe('entregado');
      orderDelivered = true;
    } catch (error) {
      flowError = error;
    }

    const cleanupErrors: string[] = [];
    if (turnoId) {
      try {
        const cleanupTurn = await courierClient.from('turnos_reparto')
          .update({ estado: 'finalizado', fin: new Date().toISOString() }).eq('id', turnoId);
        if (cleanupTurn.error) throw cleanupTurn.error;
      } catch (error) {
        cleanupErrors.push(`turno de reparto: ${String(error)}`);
      }
    }
    if (pedidoId && !orderDelivered) {
      try {
        const currentOrder = await commerceClient.from('pedidos').select('estado').eq('id', pedidoId).single();
        if (currentOrder.error) throw currentOrder.error;
        if (currentOrder.data.estado !== 'cancelado' && currentOrder.data.estado !== 'entregado') {
          const cancelled = await commerceClient.from('pedidos')
            .update({ estado: 'cancelado' }).eq('id', pedidoId);
          if (cancelled.error) throw cancelled.error;
        }
      } catch (error) {
        cleanupErrors.push(`pedido: ${String(error)}`);
      }
    }
    try {
      await Promise.all([commerceClient.auth.signOut(), courierClient.auth.signOut()]);
    } catch (error) {
      cleanupErrors.push(`sesiones: ${String(error)}`);
    }
    try {
      await courierContext.close();
    } catch (error) {
      cleanupErrors.push(`contexto de reparto: ${String(error)}`);
    }

    if (flowError) throw flowError;
    if (cleanupErrors.length) {
      throw new Error(`Falló la limpieza de fixtures locales: ${cleanupErrors.join('; ')}`);
    }
  });

  for (const support of [
    { email: 'soporte.jonacatepec@nemi.test', region: 'Jonacatepec', hidden: 'Tepoztlán' },
    { email: 'soporte.tepoztlan@nemi.test', region: 'Tepoztlán', hidden: 'Jonacatepec' },
  ]) {
    test(`soporte ${support.region} ve únicamente las incidencias locales`, async ({ page }) => {
      await login(page, support.email);
      await expect(page.getByText(`NEMI Auth regional fixture ${support.region}`)).toBeVisible();
      await expect(page.getByText(`NEMI Auth regional fixture ${support.hidden}`)).toHaveCount(0);
    });
  }
});
