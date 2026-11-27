import { type Perfil } from '../types/database';

export const rolService = {
  /**
   * Verifica si el usuario tiene el rol necesario
   */
  tieneRol(perfil: Perfil | null, rolesPermitidos: string[]): boolean {
    if (!perfil) return false;
    return rolesPermitidos.includes(perfil.tipo_usuario);
  },

  /**
   * Obtiene la ruta del dashboard según el rol
   */
  obtenerRutaDashboard(tipoUsuario: string): string {
    const rutas: Record<string, string> = {
      pasajero: '/pasajero/dashboard',
      chofer: '/chofer/dashboard',
      comercio: '/comercio/dashboard',
      repartidor: '/repartidor/dashboard',
      soporte: '/soporte/dashboard',
      admin: '/admin/dashboard',
    };
    return rutas[tipoUsuario] || '/';
  },

  /**
   * Obtiene las rutas permitidas según el rol
   */
  obtenerRutasPermitidas(tipoUsuario: string): string[] {
    const rutasPorRol: Record<string, string[]> = {
      pasajero: [
        '/pasajero/dashboard',
        '/pasajero/viaje-activo',
        '/pasajero/historial',
        '/pasajero/viaje/:id',
        '/pasajero/calificacion',
        '/pasajero/incidencias',
        '/pasajero/sos',
        '/pasajero/compartir-viaje',
      ],
      chofer: [
        '/chofer/dashboard',
        '/chofer/registro-vehiculo',
        '/chofer/seleccionar-vehiculo',
        '/chofer/turno',
        '/chofer/solicitudes',
        '/chofer/viaje-progreso',
        '/chofer/historial',
        '/chofer/calificacion',
      ],
      comercio: [
        '/comercio/dashboard',
        '/comercio/registro',
        '/comercio/catalogo',
        '/comercio/productos',
        '/comercio/pedidos',
        '/comercio/pedido/:id',
        '/comercio/repartidores',
        '/comercio/historial',
      ],
      repartidor: [
        '/repartidor/dashboard',
        '/repartidor/comercios',
        '/repartidor/turno',
        '/repartidor/asignaciones',
        '/repartidor/pedido/:id',
        '/repartidor/cobro',
        '/repartidor/historial',
      ],
      soporte: [
        '/soporte/dashboard',
        '/soporte/incidencias',
        '/soporte/incidencia/:id',
        '/soporte/sos',
        '/soporte/cancelaciones',
        '/soporte/regiones',
      ],
      admin: [
        '/admin/dashboard',
        '/admin/usuarios',
        '/admin/regiones',
        '/admin/configuracion',
        '/admin/reportes',
      ],
    };
    return rutasPorRol[tipoUsuario] || [];
  },

  /**
   * Verifica si una ruta es permitida para un rol
   */
  esRutaPermitida(tipoUsuario: string, ruta: string): boolean {
    const rutasPermitidas = this.obtenerRutasPermitidas(tipoUsuario);
    return rutasPermitidas.some(rp => {
      // Reemplazar parámetros dinámicos
      const regex = new RegExp(`^${rp.replace(/:(\w+)/g, '[^/]+')}$`);
      return regex.test(ruta);
    });
  },
};
