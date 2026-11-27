import { rolService } from '../rol';
import type { Perfil } from '../../types/database';

describe('rolService', () => {
  const perfilPasajero: Perfil = {
    id: 'test-pasajero',
    email: 'pasajero@test.com',
    tipo_usuario: 'pasajero',
    nombre: 'Test Pasajero',
    telefono: '1234567890',
    foto_perfil: null,
    activo: true,
    region_id: 'region-1',
    creado_en: '2024-01-01',
    actualizado_en: '2024-01-01',
  };

  describe('tieneRol', () => {
    it('debe retornar true si el usuario tiene uno de los roles permitidos', () => {
      expect(rolService.tieneRol(perfilPasajero, ['pasajero', 'chofer'])).toBe(true);
    });

    it('debe retornar false si el usuario no tiene ninguno de los roles permitidos', () => {
      expect(rolService.tieneRol(perfilPasajero, ['chofer', 'comercio'])).toBe(false);
    });

    it('debe retornar false si el perfil es null', () => {
      expect(rolService.tieneRol(null, ['pasajero'])).toBe(false);
    });
  });

  describe('obtenerRutaDashboard', () => {
    it('debe retornar la ruta del dashboard para pasajero', () => {
      expect(rolService.obtenerRutaDashboard('pasajero')).toBe('/pasajero/dashboard');
    });

    it('debe retornar la ruta del dashboard para chofer', () => {
      expect(rolService.obtenerRutaDashboard('chofer')).toBe('/chofer/dashboard');
    });

    it('debe retornar "/" para un rol desconocido', () => {
      expect(rolService.obtenerRutaDashboard('rol-inexistente')).toBe('/');
    });
  });

  describe('obtenerRutasPermitidas', () => {
    it('debe retornar todas las rutas permitidas para pasajero', () => {
      const rutas = rolService.obtenerRutasPermitidas('pasajero');
      expect(rutas).toContain('/pasajero/dashboard');
      expect(rutas).toContain('/pasajero/incidencias');
      expect(rutas).toContain('/pasajero/sos');
    });

    it('debe retornar todas las rutas permitidas para chofer', () => {
      const rutas = rolService.obtenerRutasPermitidas('chofer');
      expect(rutas).toContain('/chofer/dashboard');
      expect(rutas).toContain('/chofer/turno');
      expect(rutas).toContain('/chofer/solicitudes');
    });

    it('debe retornar array vacío para rol desconocido', () => {
      const rutas = rolService.obtenerRutasPermitidas('rol-inexistente');
      expect(rutas).toEqual([]);
    });
  });

  describe('esRutaPermitida', () => {
    it('debe permitir acceso a rutas del rol', () => {
      expect(rolService.esRutaPermitida('pasajero', '/pasajero/dashboard')).toBe(true);
    });

    it('debe permitir acceso a rutas con parámetros dinámicos', () => {
      expect(rolService.esRutaPermitida('pasajero', '/pasajero/viaje/abc-123')).toBe(true);
    });

    it('debe denegar acceso a rutas de otros roles', () => {
      expect(rolService.esRutaPermitida('pasajero', '/chofer/dashboard')).toBe(false);
    });

    it('debe denegar acceso a rutas no registradas', () => {
      expect(rolService.esRutaPermitida('pasajero', '/admin/configuracion')).toBe(false);
    });
  });
});
