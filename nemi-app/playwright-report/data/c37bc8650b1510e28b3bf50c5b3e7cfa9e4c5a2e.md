# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: core-flows.spec.ts >> NEMI App - E2E Tests >> Protected Routes by Role >> should block access to comercio routes without auth
- Location: tests\e2e\core-flows.spec.ts:82:5

# Error details

```
Error: expect(page).toHaveURL(expected) failed

Expected pattern: /login/i
Received string:  "http://localhost:5173/registro"
Timeout: 5000ms

Call log:
  - Expect "toHaveURL" with timeout 5000ms
    3 × locator resolved to <html lang="es">…</html>
      - unexpected value "http://localhost:5173/comercio/dashboard"
    10 × locator resolved to <html lang="es">…</html>
       - unexpected value "http://localhost:5173/registro"

```

```yaml
- heading "Nemi" [level=1]
- paragraph: Plataforma de Movilidad Rural
- text: Nombre Completo
- textbox "Tu nombre"
- text: Correo Electrónico
- textbox "tu@correo.com"
- text: Teléfono (obligatorio)
- textbox "+52 ..."
- text: Contraseña
- textbox "••••••••"
- text: ¿Qué eres?
- combobox:
  - option "Pasajero" [selected]
  - option "Chofer"
  - option "Comercio"
  - option "Repartidor"
- text: Región
- combobox:
  - option "Jonacatepec, Morelos" [selected]
- button "Registrarse"
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | 
  3   | /**
  4   |  * E2E TESTS - NEMI APP CORE FLOWS
  5   |  * 
  6   |  * Run with: npm run test:e2e
  7   |  * Debug: npm run test:e2e:debug
  8   |  * Headed: npm run test:e2e:headed
  9   |  * 
  10  |  * Note: Requires app running on localhost:5173
  11  |  *       npm run dev  (in another terminal)
  12  |  */
  13  | 
  14  | const BASE_URL = 'http://localhost:5173';
  15  | 
  16  | test.describe('NEMI App - E2E Tests', () => {
  17  |   test.beforeEach(async ({ page }) => {
  18  |     await page.goto(BASE_URL);
  19  |   });
  20  | 
  21  |   test.describe('Authentication Flow', () => {
  22  |     test('should load login page', async ({ page }) => {
  23  |       await expect(page).toHaveTitle(/nemi|login/i);
  24  |       await expect(page.locator('input[type="email"]')).toBeVisible();
  25  |       await expect(page.locator('input[type="password"]')).toBeVisible();
  26  |     });
  27  | 
  28  |     test('should show email validation error', async ({ page }) => {
  29  |       const emailInput = page.locator('input[type="email"]');
  30  |       const submitButton = page.locator('button:has-text("Iniciar")');
  31  |       
  32  |       await emailInput.fill('invalid-email');
  33  |       await submitButton.click();
  34  |       
  35  |       await expect(page.locator('text=/correo|email/i')).toBeVisible();
  36  |     });
  37  | 
  38  |     test('should navigate to register page', async ({ page }) => {
  39  |       const registerLink = page.locator('a:has-text("Registrarse")');
  40  |       await registerLink.click();
  41  |       
  42  |       await expect(page).toHaveURL(/register/i);
  43  |       await expect(page.locator('input[placeholder*="nombre"]')).toBeVisible();
  44  |       await expect(page.locator('input[placeholder*="teléfono"]')).toBeVisible();
  45  |     });
  46  | 
  47  |     test('should require phone field on register', async ({ page }) => {
  48  |       await page.goto(`${BASE_URL}/register`);
  49  |       
  50  |       const phoneInput = page.locator('input[placeholder*="teléfono"]');
  51  |       // Check if required attribute exists
  52  |       const isRequired = await phoneInput.evaluate((el: HTMLInputElement) => el.required);
  53  |       expect(isRequired).toBe(true);
  54  |     });
  55  | 
  56  |     test('should validate Mexican phone format', async ({ page }) => {
  57  |       await page.goto(`${BASE_URL}/register`);
  58  |       
  59  |       const phoneInput = page.locator('input[placeholder*="teléfono"]');
  60  |       await phoneInput.fill('123');  // Too short
  61  |       
  62  |       const submitButton = page.locator('button:has-text("Registrarse")');
  63  |       await submitButton.click();
  64  |       
  65  |       await expect(page.locator('text=/teléfono|phone/i')).toBeVisible();
  66  |     });
  67  |   });
  68  | 
  69  |   test.describe('Protected Routes by Role', () => {
  70  |     test('should block access to pasajero routes without auth', async ({ page }) => {
  71  |       await page.goto(`${BASE_URL}/pasajero/dashboard`);
  72  |       
  73  |       // Should redirect to login
  74  |       await expect(page).toHaveURL(/login/i);
  75  |     });
  76  | 
  77  |     test('should block access to chofer routes without auth', async ({ page }) => {
  78  |       await page.goto(`${BASE_URL}/chofer/dashboard`);
  79  |       await expect(page).toHaveURL(/login/i);
  80  |     });
  81  | 
  82  |     test('should block access to comercio routes without auth', async ({ page }) => {
  83  |       await page.goto(`${BASE_URL}/comercio/dashboard`);
> 84  |       await expect(page).toHaveURL(/login/i);
      |                          ^ Error: expect(page).toHaveURL(expected) failed
  85  |     });
  86  | 
  87  |     test('should show access denied for wrong role', async ({ page }) => {
  88  |       // Note: This requires being logged in as one role and trying another
  89  |       // Skipped for now (requires auth setup)
  90  |       
  91  |       expect(true).toBe(true);  // Placeholder
  92  |     });
  93  |   });
  94  | 
  95  |   test.describe('Pasajero Flow', () => {
  96  |     test('should navigate through pasajero dashboard', async ({ page }) => {
  97  |       // Note: Requires being logged in as pasajero
  98  |       // This is a structure test - would need mock auth
  99  |       
  100 |       const dashboardButton = page.locator('a:has-text("Dashboard")');
  101 |       if (await dashboardButton.isVisible()) {
  102 |         await dashboardButton.click();
  103 |         await expect(page).toHaveURL(/pasajero\/dashboard/);
  104 |       }
  105 |     });
  106 | 
  107 |     test('should load solicitar viaje form', async ({ page }) => {
  108 |       // Navigate to form
  109 |       const link = page.locator('a:has-text("Solicitar"), a:has-text("Nuevo Viaje")');
  110 |       
  111 |       if (await link.isVisible()) {
  112 |         await link.click();
  113 |         await expect(page.locator('input[placeholder*="origen"]')).toBeVisible();
  114 |       }
  115 |     });
  116 |   });
  117 | 
  118 |   test.describe('Chofer Flow', () => {
  119 |     test('should show chofer dashboard if logged in as chofer', async ({ page }) => {
  120 |       // Navigate to chofer section
  121 |       const choferLink = page.locator('a:has-text("Chofer")');
  122 |       
  123 |       if (await choferLink.isVisible()) {
  124 |         await choferLink.click();
  125 |         await expect(page).toHaveURL(/chofer/);
  126 |       }
  127 |     });
  128 | 
  129 |     test('should navigate to turno inicio', async ({ page }) => {
  130 |       const turnoLink = page.locator('a:has-text("Iniciar Turno")');
  131 |       
  132 |       if (await turnoLink.isVisible()) {
  133 |         await turnoLink.click();
  134 |         await expect(page).toHaveURL(/turno/);
  135 |       }
  136 |     });
  137 | 
  138 |     test('should navigate to registro vehículo', async ({ page }) => {
  139 |       const vehiculoLink = page.locator('a:has-text("Registrar Vehículo")');
  140 |       
  141 |       if (await vehiculoLink.isVisible()) {
  142 |         await vehiculoLink.click();
  143 |         await expect(page).toHaveURL(/registro-vehiculo/);
  144 |       }
  145 |     });
  146 |   });
  147 | 
  148 |   test.describe('Comercio Flow', () => {
  149 |     test('should show comercio dashboard', async ({ page }) => {
  150 |       const comercioLink = page.locator('a:has-text("Comercio")');
  151 |       
  152 |       if (await comercioLink.isVisible()) {
  153 |         await comercioLink.click();
  154 |         await expect(page).toHaveURL(/comercio/);
  155 |       }
  156 |     });
  157 | 
  158 |     test('should navigate to gestión de productos', async ({ page }) => {
  159 |       const productosLink = page.locator('a:has-text("Productos")');
  160 |       
  161 |       if (await productosLink.isVisible()) {
  162 |         await productosLink.click();
  163 |         await expect(page).toHaveURL(/productos/);
  164 |       }
  165 |     });
  166 |   });
  167 | 
  168 |   test.describe('Repartidor Flow', () => {
  169 |     test('should show repartidor dashboard', async ({ page }) => {
  170 |       const repartidorLink = page.locator('a:has-text("Repartidor")');
  171 |       
  172 |       if (await repartidorLink.isVisible()) {
  173 |         await repartidorLink.click();
  174 |         await expect(page).toHaveURL(/repartidor/);
  175 |       }
  176 |     });
  177 | 
  178 |     test('should navigate to mis relaciones', async ({ page }) => {
  179 |       const relacionesLink = page.locator('a:has-text("Relaciones")');
  180 |       
  181 |       if (await relacionesLink.isVisible()) {
  182 |         await relacionesLink.click();
  183 |         await expect(page).toHaveURL(/relaciones/);
  184 |       }
```