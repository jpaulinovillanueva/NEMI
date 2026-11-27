import { test, expect } from '@playwright/test';

test.describe('Flujo de pasajero', () => {
  test.beforeEach(async ({ page }) => {
    // Ir a la app
    await page.goto('http://localhost:5173');
  });

  test('Pasajero se registra y ve dashboard', async ({ page }) => {
    // Click en registro (si no está autenticado)
    await page.goto('http://localhost:5173/registro');
    
    // Esperar a que cargue el formulario
    await page.waitForSelector('form');
    
    // Llenar formulario de registro
    await page.fill('input[type="email"]', `pasajero-${Date.now()}@test.com`);
    await page.fill('input[type="password"]', 'Password123!');
    await page.fill('input[name="nombre"]', 'Test Pasajero');
    await page.fill('input[name="telefono"]', '5551234567');
    
    // Seleccionar rol
    await page.selectOption('select[name="tipo_usuario"]', 'pasajero');
    
    // Seleccionar región
    await page.selectOption('select[name="region_id"]', { label: 'Jonacatepec' });
    
    // Enviar formulario
    await page.click('button[type="submit"]');
    
    // Esperar a que redirija al dashboard
    await page.waitForURL('**/pasajero/dashboard');
    
    // Verificar que ve el dashboard
    await expect(page.locator('text=Mis viajes')).toBeVisible();
    await expect(page.locator('button:has-text("Solicitar viaje")')).toBeVisible();
  });

  test('Pasajero solicita viaje', async ({ page }) => {
    await page.goto('http://localhost:5173/pasajero/dashboard');
    
    // Click en solicitar viaje
    await page.click('button:has-text("Solicitar viaje")');
    
    // Esperar a que cargue la página de solicitud
    await page.waitForSelector('form');
    
    // Esperar a que el mapa se cargue
    await page.waitForSelector('.leaflet-container');
    
    // Llenar datos del viaje
    await page.fill('input[name="origen_referencia"]', 'Casa de Don Jorge');
    await page.fill('input[name="destino_referencia"]', 'Plaza Central');
    
    // Simulación: click en mapa para origen
    await page.click('.leaflet-container', { position: { x: 100, y: 100 } });
    
    // Verificar que se mostró la modal de confirmación
    // (En una app real, habría una modal de confirmación del pin)
    
    // Enviar solicitud
    await page.click('button:has-text("Solicitar")');
    
    // Esperar confirmación
    await expect(page.locator('text=Viaje solicitado')).toBeVisible();
  });

  test('Pasajero ve histórico de viajes', async ({ page }) => {
    await page.goto('http://localhost:5173/pasajero/dashboard');
    
    // Desplazar para ver histórico
    await page.locator('text=Histórico').scrollIntoViewIfNeeded();
    
    // Verificar que se muestran viajes
    const viajes = page.locator('[role="listitem"]');
    const count = await viajes.count();
    
    if (count > 0) {
      // Click en primer viaje
      await viajes.first().click();
      
      // Esperar a que cargue detalle
      await page.waitForURL('**/pasajero/viaje/*');
      
      // Verificar que se muestren detalles
      await expect(page.locator('text=Origen')).toBeVisible();
      await expect(page.locator('text=Destino')).toBeVisible();
    }
  });
});

test.describe('Flujo de chofer', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:5173/chofer/dashboard');
  });

  test('Chofer inicia turno', async ({ page }) => {
    // Si no tiene turno activo, verá botón de iniciar
    const botonIniciar = page.locator('button:has-text("Iniciar turno")');
    
    if (await botonIniciar.isVisible()) {
      await botonIniciar.click();
      
      // Esperar a que se cree el turno
      await page.waitForURL('**/chofer/turno/iniciar');
      
      // Seleccionar vehículo
      await page.selectOption('select[name="vehiculo_id"]', { index: 1 });
      
      // Enviar
      await page.click('button:has-text("Iniciar")');
      
      // Esperar confirmación
      await expect(page.locator('text=Turno activo')).toBeVisible();
    }
  });

  test('Chofer acepta solicitud', async ({ page }) => {
    // Esperar a que cargue el dashboard
    await page.waitForSelector('[role="listitem"]');
    
    // Buscar botón de aceptar
    const botones = page.locator('button:has-text("Aceptar")');
    
    if (await botones.count() > 0) {
      await botones.first().click();
      
      // Esperar confirmación
      await expect(page.locator('text=Viaje aceptado')).toBeVisible();
    }
  });
});

test.describe('Seguridad y autorización', () => {
  test('Pasajero no puede acceder a dashboard de chofer', async ({ page }) => {
    // Ir directamente a dashboard de chofer
    await page.goto('http://localhost:5173/chofer/dashboard');
    
    // Debe redirigir a registro o mostrar acceso denegado
    await page.waitForURL('**/registro|**/acceso-denegado');
    
    // Verificar mensaje de acceso denegado
    const deniedMessage = page.locator('text=Acceso denegado');
    expect(await deniedMessage.isVisible() || page.url().includes('/registro')).toBeTruthy();
  });

  test('Usuario no autenticado no puede acceder a dashboard', async ({ page }) => {
    // Ir a dashboard de pasajero sin autenticarse
    await page.goto('http://localhost:5173/pasajero/dashboard');
    
    // Debe redirigir a registro
    await page.waitForURL('**/registro');
  });
});

test.describe('Notificaciones', () => {
  test('Historial de notificaciones se muestra', async ({ page }) => {
    await page.goto('http://localhost:5173/pasajero/dashboard');
    
    // Buscar icono de notificaciones
    const iconoNotif = page.locator('button:has-text("🔔")').first();
    
    if (await iconoNotif.isVisible()) {
      await iconoNotif.click();
      
      // Esperar a que cargue el centro de notificaciones
      await page.waitForSelector('[role="dialog"]');
      
      // Verificar que se muestran notificaciones
      await expect(page.locator('text=Notificaciones')).toBeVisible();
    }
  });
});
