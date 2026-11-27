# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: basic-flows.test.ts >> E2E - Chofer Flow >> Chofer can navigate structure
- Location: tests\e2e\basic-flows.test.ts:76:3

# Error details

```
Error: expect(received).toBeTruthy()

Received: false
```

# Page snapshot

```yaml
- generic [ref=e5]:
  - heading "Nemi" [level=1] [ref=e6]
  - paragraph [ref=e7]: Plataforma de Movilidad Rural
  - generic [ref=e8]:
    - generic [ref=e9]:
      - text: Nombre Completo
      - textbox "Tu nombre" [ref=e10]
    - generic [ref=e11]:
      - text: Correo Electrónico
      - textbox "tu@correo.com" [ref=e12]
    - generic [ref=e13]:
      - text: Teléfono (obligatorio)
      - textbox "+52 ..." [ref=e14]
    - generic [ref=e15]:
      - text: Contraseña
      - textbox "••••••••" [ref=e16]
    - generic [ref=e17]:
      - text: ¿Qué eres?
      - combobox [ref=e18]:
        - option "Pasajero" [selected]
        - option "Chofer"
        - option "Comercio"
        - option "Repartidor"
    - generic [ref=e19]:
      - text: Región
      - combobox [ref=e20]:
        - option "Jonacatepec, Morelos" [selected]
    - button "Registrarse" [ref=e21]
```

# Test source

```ts
  1   | /**
  2   |  * E2E Tests with Playwright - Basic Flows
  3   |  * Tests main user workflows: auth, navigation, core actions
  4   |  * 
  5   |  * Requirements:
  6   |  * - Supabase local running (npx supabase start)
  7   |  * - Vite dev server running (npm run dev) or build serving
  8   |  * - Playwright installed
  9   |  * 
  10  |  * Run: npx playwright test tests/e2e/*.test.ts
  11  |  */
  12  | import { test, expect } from '@playwright/test';
  13  | 
  14  | const BASE_URL = 'http://localhost:5173';
  15  | 
  16  | test.describe('E2E - Authentication and Navigation', () => {
  17  |   test('Landing page loads', async ({ page }) => {
  18  |     await page.goto(BASE_URL);
  19  |     
  20  |     // Page should load without errors
  21  |     expect(page).not.toBe(null);
  22  |     
  23  |     // Should have main content (login or dashboard)
  24  |     const bodyContent = await page.textContent('body');
  25  |     expect(bodyContent).toBeTruthy();
  26  |   });
  27  | 
  28  |   test('Can navigate to login', async ({ page }) => {
  29  |     await page.goto(BASE_URL);
  30  |     
  31  |     // Look for login button or link
  32  |     const loginLink = page.locator('a:has-text("Iniciar sesión"), button:has-text("Iniciar sesión")');
  33  |     if (await loginLink.isVisible().catch(() => false)) {
  34  |       await loginLink.click();
  35  |       await page.waitForURL('**/login', { timeout: 5000 }).catch(() => null);
  36  |     }
  37  |     
  38  |     // Page should have email input or similar auth element
  39  |     const hasAuthElement = await page.locator('input[type="email"], input[name="email"]').isVisible().catch(() => false);
  40  |     expect(hasAuthElement || await page.url()).toBeTruthy();
  41  |   });
  42  | });
  43  | 
  44  | test.describe('E2E - Pasajero Flow', () => {
  45  |   test('Pasajero dashboard should display key elements', async ({ page }) => {
  46  |     // Navigate to pasajero dashboard (would require login in real scenario)
  47  |     // For now, just verify page structure
  48  |     await page.goto(`${BASE_URL}/pasajero/dashboard`);
  49  |     
  50  |     // Should not error on 404 (indicates route exists)
  51  |     const statusCode = await page.context().request.head(`${BASE_URL}/pasajero/dashboard`).then(r => r.status());
  52  |     expect([200, 304, 404]).toContain(statusCode); // 404 is ok if route exists but needs auth
  53  |   });
  54  | 
  55  |   test('Pasajero can navigate to Solicitar Viaje', async ({ page }) => {
  56  |     // This would work with proper authentication
  57  |     // For E2E mock, verify URL structure
  58  |     const targetUrl = `${BASE_URL}/pasajero/solicitar-viaje`;
  59  |     
  60  |     // Try to navigate (may redirect to login)
  61  |     await page.goto(targetUrl).catch(() => null);
  62  |     
  63  |     // Check if we're on login or target page
  64  |     const url = page.url();
  65  |     expect(url).toContain('localhost:5173');
  66  |   });
  67  | });
  68  | 
  69  | test.describe('E2E - Chofer Flow', () => {
  70  |   test('Chofer dashboard route exists', async ({ page }) => {
  71  |     const response = await page.context().request.head(`${BASE_URL}/chofer/dashboard`).catch(e => null);
  72  |     // Route should exist (may need auth)
  73  |     expect(response).not.toBeNull();
  74  |   });
  75  | 
  76  |   test('Chofer can navigate structure', async ({ page }) => {
  77  |     // Verify nav structure exists
  78  |     await page.goto(BASE_URL);
  79  |     
  80  |     // Check if navigation component exists
  81  |     const navbar = page.locator('[role="navigation"], nav, .navbar, .header').first();
  82  |     const isNavVisible = await navbar.isVisible().catch(() => false);
  83  |     
  84  |     // Either nav exists or we redirect to login
> 85  |     expect(isNavVisible || (await page.url()).includes('login')).toBeTruthy();
      |                                                                  ^ Error: expect(received).toBeTruthy()
  86  |   });
  87  | });
  88  | 
  89  | test.describe('E2E - App Structure and Navigation', () => {
  90  |   test('App has basic layout structure', async ({ page }) => {
  91  |     await page.goto(BASE_URL);
  92  |     
  93  |     // Should have main app container
  94  |     const mainContent = page.locator('main, [role="main"], .app, #app, #root');
  95  |     const hasContent = await mainContent.first().isVisible().catch(() => false);
  96  |     
  97  |     // Even if redirected to login, should have content
  98  |     const bodyHtml = await page.innerHTML('body');
  99  |     expect(bodyHtml.length).toBeGreaterThan(100);
  100 |   });
  101 | 
  102 |   test('App does not have uncaught errors on load', async ({ page }) => {
  103 |     let errorCount = 0;
  104 |     
  105 |     page.on('pageerror', (error) => {
  106 |       console.error('Uncaught error:', error);
  107 |       errorCount++;
  108 |     });
  109 | 
  110 |     page.on('requestfailed', (request) => {
  111 |       // Some requests may fail (api calls without auth), that's ok
  112 |       if (!request.url().includes('http://127.0.0.1') && 
  113 |           !request.url().includes('/api/') &&
  114 |           request.url().includes('http')) {
  115 |         console.log('Request failed:', request.url());
  116 |       }
  117 |     });
  118 | 
  119 |     await page.goto(BASE_URL);
  120 |     await page.waitForTimeout(1000);
  121 | 
  122 |     // Allow some errors (like API auth failures), but not critical JS errors
  123 |     // In a real E2E test, would need proper mock auth setup
  124 |     expect(errorCount).toBeLessThan(5);
  125 |   });
  126 | 
  127 |   test('All route modules load without syntax errors', async ({ page }) => {
  128 |     await page.goto(BASE_URL);
  129 | 
  130 |     // Check if critical JS bundles loaded
  131 |     const scripts = await page.locator('script[src]').all();
  132 |     expect(scripts.length).toBeGreaterThan(0);
  133 | 
  134 |     // No major console errors
  135 |     const logs: string[] = [];
  136 |     page.on('console', (msg) => {
  137 |       if (msg.type() === 'error') {
  138 |         logs.push(msg.text());
  139 |       }
  140 |     });
  141 | 
  142 |     await page.waitForTimeout(500);
  143 |     
  144 |     // Some errors are ok (auth failures), but no major crashes
  145 |     const criticalErrors = logs.filter(l => 
  146 |       l.includes('Cannot read properties') || 
  147 |       l.includes('is not a function') ||
  148 |       l.includes('Unexpected token')
  149 |     );
  150 |     expect(criticalErrors.length).toBe(0);
  151 |   });
  152 | });
  153 | 
  154 | test.describe('E2E - Responsive Layout', () => {
  155 |   test('Mobile viewport works', async ({ page }) => {
  156 |     await page.setViewportSize({ width: 375, height: 667 });
  157 |     await page.goto(BASE_URL);
  158 | 
  159 |     // Should render without layout issues
  160 |     const bodyWidth = await page.evaluate(() => document.body.offsetWidth);
  161 |     expect(bodyWidth).toBeLessThanOrEqual(375 + 50); // Allow small margin
  162 |   });
  163 | 
  164 |   test('Desktop viewport works', async ({ page }) => {
  165 |     await page.setViewportSize({ width: 1920, height: 1080 });
  166 |     await page.goto(BASE_URL);
  167 | 
  168 |     const bodyWidth = await page.evaluate(() => document.body.offsetWidth);
  169 |     expect(bodyWidth).toBeGreaterThan(100);
  170 |   });
  171 | });
  172 | 
  173 | test.describe('E2E - Components Render', () => {
  174 |   test('App can render components without errors', async ({ page }) => {
  175 |     await page.goto(BASE_URL);
  176 | 
  177 |     // Check if React app mounted
  178 |     const appRoot = page.locator('#app, #root, [data-testid="app"]').first();
  179 |     const hasAppRoot = await appRoot.isVisible().catch(() => false);
  180 | 
  181 |     if (!hasAppRoot) {
  182 |       // Check for any content (login page, etc)
  183 |       const content = await page.textContent('body');
  184 |       expect(content?.length || 0).toBeGreaterThan(50);
  185 |     } else {
```