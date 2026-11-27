# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: core-flows.spec.ts >> NEMI App - E2E Tests >> UI Components >> should render navbar
- Location: tests\e2e\core-flows.spec.ts:209:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('nav')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" locator('nav') with timeout 5000ms
  - waiting for locator('nav')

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
  185 |     });
  186 |   });
  187 | 
  188 |   test.describe('Soporte Flow', () => {
  189 |     test('should show soporte dashboard', async ({ page }) => {
  190 |       const soporteLink = page.locator('a:has-text("Soporte")');
  191 |       
  192 |       if (await soporteLink.isVisible()) {
  193 |         await soporteLink.click();
  194 |         await expect(page).toHaveURL(/soporte/);
  195 |       }
  196 |     });
  197 | 
  198 |     test('should navigate to incidencias', async ({ page }) => {
  199 |       const incidenciasLink = page.locator('a:has-text("Incidencias")');
  200 |       
  201 |       if (await incidenciasLink.isVisible()) {
  202 |         await incidenciasLink.click();
  203 |         await expect(page).toHaveURL(/incidencias/);
  204 |       }
  205 |     });
  206 |   });
  207 | 
  208 |   test.describe('UI Components', () => {
  209 |     test('should render navbar', async ({ page }) => {
  210 |       const navbar = page.locator('nav');
> 211 |       await expect(navbar).toBeVisible();
      |                            ^ Error: expect(locator).toBeVisible() failed
  212 |     });
  213 | 
  214 |     test('should have logo/branding visible', async ({ page }) => {
  215 |       const logo = page.locator('text=/nemi/i');
  216 |       await expect(logo).toBeVisible();
  217 |     });
  218 | 
  219 |     test('should load page without errors', async ({ page }) => {
  220 |       let errorCount = 0;
  221 |       
  222 |       page.on('console', msg => {
  223 |         if (msg.type() === 'error') {
  224 |           errorCount++;
  225 |           console.error(`Console error: ${msg.text()}`);
  226 |         }
  227 |       });
  228 |       
  229 |       // Wait for page to stabilize
  230 |       await page.waitForLoadState('networkidle');
  231 |       
  232 |       // Should have minimal console errors
  233 |       expect(errorCount).toBeLessThan(3);  // Allow some framework warnings
  234 |     });
  235 |   });
  236 | 
  237 |   test.describe('Offline Detection', () => {
  238 |     test('should show offline indicator when network is down', async ({ page }) => {
  239 |       // Simulate offline
  240 |       await page.context().setOffline(true);
  241 |       
  242 |       // Look for offline indicator
  243 |       const _offlineIndicator = page.locator('text=/offline|sin conexión/i');
  244 |       
  245 |       // May or may not be visible depending on implementation
  246 |       // This test verifies it won't crash
  247 |       await page.waitForTimeout(500);
  248 |       
  249 |       // Go back online
  250 |       await page.context().setOffline(false);
  251 |     });
  252 |   });
  253 | 
  254 |   test.describe('Performance', () => {
  255 |     test('page should load within reasonable time', async ({ page }) => {
  256 |       const startTime = Date.now();
  257 |       await page.goto(BASE_URL);
  258 |       await page.waitForLoadState('networkidle');
  259 |       const loadTime = Date.now() - startTime;
  260 |       
  261 |       // Should load within 5 seconds
  262 |       expect(loadTime).toBeLessThan(5000);
  263 |     });
  264 | 
  265 |     test('should not have layout shifts', async ({ page }) => {
  266 |       let layoutShifts = 0;
  267 |       
  268 |       // This is a simplified check
  269 |       const element = page.locator('body');
  270 |       const initialRect = await element.boundingBox();
  271 |       
  272 |       await page.waitForTimeout(1000);
  273 |       
  274 |       const finalRect = await element.boundingBox();
  275 |       
  276 |       if (initialRect && finalRect) {
  277 |         if (initialRect.width !== finalRect.width || initialRect.height !== finalRect.height) {
  278 |           layoutShifts++;
  279 |         }
  280 |       }
  281 |       
  282 |       expect(layoutShifts).toBe(0);
  283 |     });
  284 |   });
  285 | 
  286 |   test.describe('Accessibility', () => {
  287 |     test('should have proper heading hierarchy', async ({ page }) => {
  288 |       // Check for h1
  289 |       const _h1 = page.locator('h1');
  290 |       
  291 |       // Page should have at least structure
  292 |       const hasHeadings = await page.locator('h1, h2, h3').count() > 0;
  293 |       expect(hasHeadings).toBe(true);
  294 |     });
  295 | 
  296 |     test('should have accessible form labels', async ({ page }) => {
  297 |       const inputs = page.locator('input');
  298 |       const count = await inputs.count();
  299 |       
  300 |       if (count > 0) {
  301 |         // Check if first input has associated label or placeholder
  302 |         const firstInput = inputs.first();
  303 |         const hasLabel = await firstInput.evaluate((el) => {
  304 |           return !!(el.placeholder || el.getAttribute('aria-label'));
  305 |         });
  306 |         
  307 |         expect(hasLabel).toBe(true);
  308 |       }
  309 |     });
  310 |   });
  311 | });
```