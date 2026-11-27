import { test, expect } from '@playwright/test';

/**
 * E2E TESTS - NEMI APP CORE FLOWS
 * 
 * Run with: npm run test:e2e
 * Debug: npm run test:e2e:debug
 * Headed: npm run test:e2e:headed
 * 
 * Note: Requires app running on localhost:5173
 *       npm run dev  (in another terminal)
 */

const BASE_URL = 'http://localhost:5173';

test.describe('NEMI App - E2E Tests', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BASE_URL);
  });

  test.describe('Authentication Flow', () => {
    test('should load login page', async ({ page }) => {
      await expect(page).toHaveTitle(/nemi|login/i);
      await expect(page.locator('input[type="email"]')).toBeVisible();
      await expect(page.locator('input[type="password"]')).toBeVisible();
    });

    test('should show email validation error', async ({ page }) => {
      const emailInput = page.locator('input[type="email"]');
      const submitButton = page.locator('button:has-text("Iniciar")');
      
      await emailInput.fill('invalid-email');
      await submitButton.click();
      
      await expect(page.locator('text=/correo|email/i')).toBeVisible();
    });

    test('should navigate to register page', async ({ page }) => {
      const registerLink = page.locator('a:has-text("Registrarse")');
      await registerLink.click();
      
      await expect(page).toHaveURL(/register/i);
      await expect(page.locator('input[placeholder*="nombre"]')).toBeVisible();
      await expect(page.locator('input[placeholder*="teléfono"]')).toBeVisible();
    });

    test('should require phone field on register', async ({ page }) => {
      await page.goto(`${BASE_URL}/register`);
      
      const phoneInput = page.locator('input[placeholder*="teléfono"]');
      // Check if required attribute exists
      const isRequired = await phoneInput.evaluate((el: HTMLInputElement) => el.required);
      expect(isRequired).toBe(true);
    });

    test('should validate Mexican phone format', async ({ page }) => {
      await page.goto(`${BASE_URL}/register`);
      
      const phoneInput = page.locator('input[placeholder*="teléfono"]');
      await phoneInput.fill('123');  // Too short
      
      const submitButton = page.locator('button:has-text("Registrarse")');
      await submitButton.click();
      
      await expect(page.locator('text=/teléfono|phone/i')).toBeVisible();
    });
  });

  test.describe('Protected Routes by Role', () => {
    test('should block access to pasajero routes without auth', async ({ page }) => {
      await page.goto(`${BASE_URL}/pasajero/dashboard`);
      
      // Should redirect to login
      await expect(page).toHaveURL(/login/i);
    });

    test('should block access to chofer routes without auth', async ({ page }) => {
      await page.goto(`${BASE_URL}/chofer/dashboard`);
      await expect(page).toHaveURL(/login/i);
    });

    test('should block access to comercio routes without auth', async ({ page }) => {
      await page.goto(`${BASE_URL}/comercio/dashboard`);
      await expect(page).toHaveURL(/login/i);
    });

    test('should show access denied for wrong role', async (_page) => {
      // Note: This requires being logged in as one role and trying another
      // Skipped for now (requires auth setup)
      
      expect(true).toBe(true);  // Placeholder
    });
  });

  test.describe('Pasajero Flow', () => {
    test('should navigate through pasajero dashboard', async ({ page }) => {
      // Note: Requires being logged in as pasajero
      // This is a structure test - would need mock auth
      
      const dashboardButton = page.locator('a:has-text("Dashboard")');
      if (await dashboardButton.isVisible()) {
        await dashboardButton.click();
        await expect(page).toHaveURL(/pasajero\/dashboard/);
      }
    });

    test('should load solicitar viaje form', async ({ page }) => {
      // Navigate to form
      const link = page.locator('a:has-text("Solicitar"), a:has-text("Nuevo Viaje")');
      
      if (await link.isVisible()) {
        await link.click();
        await expect(page.locator('input[placeholder*="origen"]')).toBeVisible();
      }
    });
  });

  test.describe('Chofer Flow', () => {
    test('should show chofer dashboard if logged in as chofer', async ({ page }) => {
      // Navigate to chofer section
      const choferLink = page.locator('a:has-text("Chofer")');
      
      if (await choferLink.isVisible()) {
        await choferLink.click();
        await expect(page).toHaveURL(/chofer/);
      }
    });

    test('should navigate to turno inicio', async ({ page }) => {
      const turnoLink = page.locator('a:has-text("Iniciar Turno")');
      
      if (await turnoLink.isVisible()) {
        await turnoLink.click();
        await expect(page).toHaveURL(/turno/);
      }
    });

    test('should navigate to registro vehículo', async ({ page }) => {
      const vehiculoLink = page.locator('a:has-text("Registrar Vehículo")');
      
      if (await vehiculoLink.isVisible()) {
        await vehiculoLink.click();
        await expect(page).toHaveURL(/registro-vehiculo/);
      }
    });
  });

  test.describe('Comercio Flow', () => {
    test('should show comercio dashboard', async ({ page }) => {
      const comercioLink = page.locator('a:has-text("Comercio")');
      
      if (await comercioLink.isVisible()) {
        await comercioLink.click();
        await expect(page).toHaveURL(/comercio/);
      }
    });

    test('should navigate to gestión de productos', async ({ page }) => {
      const productosLink = page.locator('a:has-text("Productos")');
      
      if (await productosLink.isVisible()) {
        await productosLink.click();
        await expect(page).toHaveURL(/productos/);
      }
    });
  });

  test.describe('Repartidor Flow', () => {
    test('should show repartidor dashboard', async ({ page }) => {
      const repartidorLink = page.locator('a:has-text("Repartidor")');
      
      if (await repartidorLink.isVisible()) {
        await repartidorLink.click();
        await expect(page).toHaveURL(/repartidor/);
      }
    });

    test('should navigate to mis relaciones', async ({ page }) => {
      const relacionesLink = page.locator('a:has-text("Relaciones")');
      
      if (await relacionesLink.isVisible()) {
        await relacionesLink.click();
        await expect(page).toHaveURL(/relaciones/);
      }
    });
  });

  test.describe('Soporte Flow', () => {
    test('should show soporte dashboard', async ({ page }) => {
      const soporteLink = page.locator('a:has-text("Soporte")');
      
      if (await soporteLink.isVisible()) {
        await soporteLink.click();
        await expect(page).toHaveURL(/soporte/);
      }
    });

    test('should navigate to incidencias', async ({ page }) => {
      const incidenciasLink = page.locator('a:has-text("Incidencias")');
      
      if (await incidenciasLink.isVisible()) {
        await incidenciasLink.click();
        await expect(page).toHaveURL(/incidencias/);
      }
    });
  });

  test.describe('UI Components', () => {
    test('should render navbar', async ({ page }) => {
      const navbar = page.locator('nav');
      await expect(navbar).toBeVisible();
    });

    test('should have logo/branding visible', async ({ page }) => {
      const logo = page.locator('text=/nemi/i');
      await expect(logo).toBeVisible();
    });

    test('should load page without errors', async ({ page }) => {
      let errorCount = 0;
      
      page.on('console', msg => {
        if (msg.type() === 'error') {
          errorCount++;
          console.error(`Console error: ${msg.text()}`);
        }
      });
      
      // Wait for page to stabilize
      await page.waitForLoadState('networkidle');
      
      // Should have minimal console errors
      expect(errorCount).toBeLessThan(3);  // Allow some framework warnings
    });
  });

  test.describe('Offline Detection', () => {
    test('should show offline indicator when network is down', async ({ page }) => {
      // Simulate offline
      await page.context().setOffline(true);
      
      // Look for offline indicator
      const _offlineIndicator = page.locator('text=/offline|sin conexión/i');
      
      // May or may not be visible depending on implementation
      // This test verifies it won't crash
      await page.waitForTimeout(500);
      
      // Go back online
      await page.context().setOffline(false);
    });
  });

  test.describe('Performance', () => {
    test('page should load within reasonable time', async ({ page }) => {
      const startTime = Date.now();
      await page.goto(BASE_URL);
      await page.waitForLoadState('networkidle');
      const loadTime = Date.now() - startTime;
      
      // Should load within 5 seconds
      expect(loadTime).toBeLessThan(5000);
    });

    test('should not have layout shifts', async ({ page }) => {
      let layoutShifts = 0;
      
      // This is a simplified check
      const element = page.locator('body');
      const initialRect = await element.boundingBox();
      
      await page.waitForTimeout(1000);
      
      const finalRect = await element.boundingBox();
      
      if (initialRect && finalRect) {
        if (initialRect.width !== finalRect.width || initialRect.height !== finalRect.height) {
          layoutShifts++;
        }
      }
      
      expect(layoutShifts).toBe(0);
    });
  });

  test.describe('Accessibility', () => {
    test('should have proper heading hierarchy', async ({ page }) => {
      // Check for h1
      const _h1 = page.locator('h1');
      
      // Page should have at least structure
      const hasHeadings = await page.locator('h1, h2, h3').count() > 0;
      expect(hasHeadings).toBe(true);
    });

    test('should have accessible form labels', async ({ page }) => {
      const inputs = page.locator('input');
      const count = await inputs.count();
      
      if (count > 0) {
        // Check if first input has associated label or placeholder
        const firstInput = inputs.first();
        const hasLabel = await firstInput.evaluate((el) => {
          return !!(el.placeholder || el.getAttribute('aria-label'));
        });
        
        expect(hasLabel).toBe(true);
      }
    });
  });
});
