# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: flujos.spec.ts >> Flujo de pasajero >> Pasajero ve histórico de viajes
- Location: tests\e2e\flujos.spec.ts:68:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.scrollIntoViewIfNeeded: Test timeout of 30000ms exceeded.
Call log:
  - waiting for locator('text=Histórico')

```

# Page snapshot

```yaml
- generic [ref=f1e5]:
  - heading "Nemi" [level=1] [ref=f1e6]
  - paragraph [ref=f1e7]: Plataforma de Movilidad Rural
  - generic [ref=f1e8]:
    - generic [ref=f1e9]:
      - text: Nombre Completo
      - textbox "Tu nombre" [ref=f1e10]
    - generic [ref=f1e11]:
      - text: Correo Electrónico
      - textbox "tu@correo.com" [ref=f1e12]
    - generic [ref=f1e13]:
      - text: Teléfono (obligatorio)
      - textbox "+52 ..." [ref=f1e14]
    - generic [ref=f1e15]:
      - text: Contraseña
      - textbox "••••••••" [ref=f1e16]
    - generic [ref=f1e17]:
      - text: ¿Qué eres?
      - combobox [ref=f1e18]:
        - option "Pasajero" [selected]
        - option "Chofer"
        - option "Comercio"
        - option "Repartidor"
    - generic [ref=f1e19]:
      - text: Región
      - combobox [ref=f1e20]:
        - option "Jonacatepec, Morelos" [selected]
    - button "Registrarse" [ref=f1e21]
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | 
  3   | test.describe('Flujo de pasajero', () => {
  4   |   test.beforeEach(async ({ page }) => {
  5   |     // Ir a la app
  6   |     await page.goto('http://localhost:5173');
  7   |   });
  8   | 
  9   |   test('Pasajero se registra y ve dashboard', async ({ page }) => {
  10  |     // Click en registro (si no está autenticado)
  11  |     await page.goto('http://localhost:5173/registro');
  12  |     
  13  |     // Esperar a que cargue el formulario
  14  |     await page.waitForSelector('form');
  15  |     
  16  |     // Llenar formulario de registro
  17  |     await page.fill('input[type="email"]', `pasajero-${Date.now()}@test.com`);
  18  |     await page.fill('input[type="password"]', 'Password123!');
  19  |     await page.fill('input[name="nombre"]', 'Test Pasajero');
  20  |     await page.fill('input[name="telefono"]', '5551234567');
  21  |     
  22  |     // Seleccionar rol
  23  |     await page.selectOption('select[name="tipo_usuario"]', 'pasajero');
  24  |     
  25  |     // Seleccionar región
  26  |     await page.selectOption('select[name="region_id"]', { label: 'Jonacatepec' });
  27  |     
  28  |     // Enviar formulario
  29  |     await page.click('button[type="submit"]');
  30  |     
  31  |     // Esperar a que redirija al dashboard
  32  |     await page.waitForURL('**/pasajero/dashboard');
  33  |     
  34  |     // Verificar que ve el dashboard
  35  |     await expect(page.locator('text=Mis viajes')).toBeVisible();
  36  |     await expect(page.locator('button:has-text("Solicitar viaje")')).toBeVisible();
  37  |   });
  38  | 
  39  |   test('Pasajero solicita viaje', async ({ page }) => {
  40  |     await page.goto('http://localhost:5173/pasajero/dashboard');
  41  |     
  42  |     // Click en solicitar viaje
  43  |     await page.click('button:has-text("Solicitar viaje")');
  44  |     
  45  |     // Esperar a que cargue la página de solicitud
  46  |     await page.waitForSelector('form');
  47  |     
  48  |     // Esperar a que el mapa se cargue
  49  |     await page.waitForSelector('.leaflet-container');
  50  |     
  51  |     // Llenar datos del viaje
  52  |     await page.fill('input[name="origen_referencia"]', 'Casa de Don Jorge');
  53  |     await page.fill('input[name="destino_referencia"]', 'Plaza Central');
  54  |     
  55  |     // Simulación: click en mapa para origen
  56  |     await page.click('.leaflet-container', { position: { x: 100, y: 100 } });
  57  |     
  58  |     // Verificar que se mostró la modal de confirmación
  59  |     // (En una app real, habría una modal de confirmación del pin)
  60  |     
  61  |     // Enviar solicitud
  62  |     await page.click('button:has-text("Solicitar")');
  63  |     
  64  |     // Esperar confirmación
  65  |     await expect(page.locator('text=Viaje solicitado')).toBeVisible();
  66  |   });
  67  | 
  68  |   test('Pasajero ve histórico de viajes', async ({ page }) => {
  69  |     await page.goto('http://localhost:5173/pasajero/dashboard');
  70  |     
  71  |     // Desplazar para ver histórico
> 72  |     await page.locator('text=Histórico').scrollIntoViewIfNeeded();
      |                                          ^ Error: locator.scrollIntoViewIfNeeded: Test timeout of 30000ms exceeded.
  73  |     
  74  |     // Verificar que se muestran viajes
  75  |     const viajes = page.locator('[role="listitem"]');
  76  |     const count = await viajes.count();
  77  |     
  78  |     if (count > 0) {
  79  |       // Click en primer viaje
  80  |       await viajes.first().click();
  81  |       
  82  |       // Esperar a que cargue detalle
  83  |       await page.waitForURL('**/pasajero/viaje/*');
  84  |       
  85  |       // Verificar que se muestren detalles
  86  |       await expect(page.locator('text=Origen')).toBeVisible();
  87  |       await expect(page.locator('text=Destino')).toBeVisible();
  88  |     }
  89  |   });
  90  | });
  91  | 
  92  | test.describe('Flujo de chofer', () => {
  93  |   test.beforeEach(async ({ page }) => {
  94  |     await page.goto('http://localhost:5173/chofer/dashboard');
  95  |   });
  96  | 
  97  |   test('Chofer inicia turno', async ({ page }) => {
  98  |     // Si no tiene turno activo, verá botón de iniciar
  99  |     const botonIniciar = page.locator('button:has-text("Iniciar turno")');
  100 |     
  101 |     if (await botonIniciar.isVisible()) {
  102 |       await botonIniciar.click();
  103 |       
  104 |       // Esperar a que se cree el turno
  105 |       await page.waitForURL('**/chofer/turno/iniciar');
  106 |       
  107 |       // Seleccionar vehículo
  108 |       await page.selectOption('select[name="vehiculo_id"]', { index: 1 });
  109 |       
  110 |       // Enviar
  111 |       await page.click('button:has-text("Iniciar")');
  112 |       
  113 |       // Esperar confirmación
  114 |       await expect(page.locator('text=Turno activo')).toBeVisible();
  115 |     }
  116 |   });
  117 | 
  118 |   test('Chofer acepta solicitud', async ({ page }) => {
  119 |     // Esperar a que cargue el dashboard
  120 |     await page.waitForSelector('[role="listitem"]');
  121 |     
  122 |     // Buscar botón de aceptar
  123 |     const botones = page.locator('button:has-text("Aceptar")');
  124 |     
  125 |     if (await botones.count() > 0) {
  126 |       await botones.first().click();
  127 |       
  128 |       // Esperar confirmación
  129 |       await expect(page.locator('text=Viaje aceptado')).toBeVisible();
  130 |     }
  131 |   });
  132 | });
  133 | 
  134 | test.describe('Seguridad y autorización', () => {
  135 |   test('Pasajero no puede acceder a dashboard de chofer', async ({ page }) => {
  136 |     // Ir directamente a dashboard de chofer
  137 |     await page.goto('http://localhost:5173/chofer/dashboard');
  138 |     
  139 |     // Debe redirigir a registro o mostrar acceso denegado
  140 |     await page.waitForURL('**/registro|**/acceso-denegado');
  141 |     
  142 |     // Verificar mensaje de acceso denegado
  143 |     const deniedMessage = page.locator('text=Acceso denegado');
  144 |     expect(await deniedMessage.isVisible() || page.url().includes('/registro')).toBeTruthy();
  145 |   });
  146 | 
  147 |   test('Usuario no autenticado no puede acceder a dashboard', async ({ page }) => {
  148 |     // Ir a dashboard de pasajero sin autenticarse
  149 |     await page.goto('http://localhost:5173/pasajero/dashboard');
  150 |     
  151 |     // Debe redirigir a registro
  152 |     await page.waitForURL('**/registro');
  153 |   });
  154 | });
  155 | 
  156 | test.describe('Notificaciones', () => {
  157 |   test('Historial de notificaciones se muestra', async ({ page }) => {
  158 |     await page.goto('http://localhost:5173/pasajero/dashboard');
  159 |     
  160 |     // Buscar icono de notificaciones
  161 |     const iconoNotif = page.locator('button:has-text("🔔")').first();
  162 |     
  163 |     if (await iconoNotif.isVisible()) {
  164 |       await iconoNotif.click();
  165 |       
  166 |       // Esperar a que cargue el centro de notificaciones
  167 |       await page.waitForSelector('[role="dialog"]');
  168 |       
  169 |       // Verificar que se muestran notificaciones
  170 |       await expect(page.locator('text=Notificaciones')).toBeVisible();
  171 |     }
  172 |   });
```