# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: basic-flows.test.ts >> E2E - Components Render >> Navigation doesn't crash
- Location: tests\e2e\basic-flows.test.ts:190:3

# Error details

```
Error: expect(received).toBeGreaterThan(expected)

Expected: > 0
Received:   0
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
  186 |       expect(hasAppRoot).toBe(true);
  187 |     }
  188 |   });
  189 | 
  190 |   test('Navigation doesn\'t crash', async ({ page }) => {
  191 |     await page.goto(BASE_URL);
  192 | 
  193 |     // Try clicking various elements without errors
  194 |     const links = await page.locator('a, button').count();
> 195 |     expect(links).toBeGreaterThan(0);
      |                   ^ Error: expect(received).toBeGreaterThan(expected)
  196 | 
  197 |     // Page should still be responsive after interaction
  198 |     const isStable = await page.evaluate(() => {
  199 |       return document.readyState === 'complete';
  200 |     }).catch(() => false);
  201 |     
  202 |     expect(isStable || links > 0).toBeTruthy();
  203 |   });
  204 | });
  205 | 
```