export interface Perfil {
  id: string;
  email: string;
  tipo_usuario: 'pasajero' | 'chofer' | 'comercio' | 'repartidor' | 'soporte' | 'admin';
  nombre: string;
  telefono: string;
  foto_perfil: string | null;
  activo: boolean;
  region_id: string;
  creado_en: string;
  actualizado_en: string;
}

export interface Pasajero {
  id: string;
  perfil_id: string;
  calificacion_promedio: number;
  total_viajes: number;
  cancelaciones_30d: number;
  ultima_ubicacion: { lat: number; lng: number } | null;
  creado_en: string;
  actualizado_en: string;
}

export interface Chofer {
  id: string;
  perfil_id: string;
  calificacion_promedio: number;
  total_viajes: number;
  turno_activo_id: string | null;
  activo_en_app: boolean;
  region_id?: string;
  creado_en: string;
  actualizado_en: string;
}

export interface Vehiculo {
  id: string;
  region_id: string;
  tipo: string;
  placa: string;
  chasis: string;
  foto_unidad: string | null;
  foto_chasis: string | null;
  activo: boolean;
  creado_en: string;
  actualizado_en: string;
}

export interface TurnoChofer {
  id: string;
  chofer_id: string;
  vehiculo_id: string;
  inicio: string;
  fin: string | null;
  estado: 'activo' | 'cerrado';
  ubicacion_inicio: { lat: number; lng: number } | null;
  creado_en: string;
  actualizado_en: string;
}

export interface SolicitudViaje {
  id: string;
  pasajero_id: string;
  origen_lat: number;
  origen_lng: number;
  origen_referencia: string;
  destino_lat: number;
  destino_lng: number;
  destino_referencia: string;
  distancia_estimada: number;
  tarifa_estimada: number;
  estado: 'pendiente' | 'cancelada' | 'aceptada';
  razon_cancelacion: string | null;
  creado_en: string;
}

// Alias para compatibilidad
export type Solicitud = SolicitudViaje;

export interface Viaje {
  id: string;
  pasajero_id: string;
  chofer_id: string | null;
  turno_chofer_id: string | null;
  origen_lat: number;
  origen_lng: number;
  origen_referencia: string;
  destino_lat: number;
  destino_lng: number;
  destino_referencia: string;
  distancia_km: number;
  tarifa_base: number;
  tarifa_por_km: number;
  tarifa_total: number;
  tarifa_chofer: number;
  tarifa_plataforma: number;
  estado: 'pendiente' | 'asignado' | 'en_camino' | 'llegue' | 'iniciado' | 'completado' | 'cancelado';
  inicio_viaje: string | null;
  fin_viaje: string | null;
  razon_cancelacion: string | null;
  quien_cancelo: 'pasajero' | 'chofer' | null;
  idempotency_key: string;
  creado_en: string;
  actualizado_en: string;
}

export interface Comercio {
  id: string;
  perfil_id: string;
  nombre_establecimiento: string;
  direccion: string;
  lat: number;
  lng: number;
  telefono_contacto: string;
  activo: boolean;
  creado_en: string;
  actualizado_en: string;
}

export interface Repartidor {
  id: string;
  perfil_id: string;
  calificacion_promedio: number;
  total_entregas: number;
  comercios: string[];
  creado_en: string;
  actualizado_en: string;
}

export interface Producto {
  id: string;
  comercio_id: string;
  nombre: string;
  descripcion: string;
  precio: number;
  disponible: boolean;
  foto: string | null;
  creado_en: string;
  actualizado_en: string;
}

export interface Pedido {
  id: string;
  comercio_id: string;
  cliente_nombre: string;
  cliente_telefono: string;
  productos: Array<{
    producto_id: string;
    cantidad: number;
    precio_unitario: number;
  }>;
  total: number;
  direccion_entrega: string;
  lat_entrega: number;
  lng_entrega: number;
  repartidor_id: string | null;
  estado: 'pendiente' | 'confirmado' | 'preparando' | 'listo' | 'en_camino' | 'entregado' | 'cancelado';
  notas: string;
  idempotency_key: string;
  creado_en: string;
  actualizado_en: string;
}

export interface TurnoReparto {
  id: string;
  repartidor_id: string;
  inicio: string;
  fin: string | null;
  estado: 'activo' | 'cerrado';
  creado_en: string;
  actualizado_en: string;
}

export interface Incidencia {
  id: string;
  usuario_id: string;
  tipo: 'acoso' | 'accidente' | 'cancelacion_injusta' | 'perdida' | 'otro';
  descripcion: string;
  viaje_id: string | null;
  pedido_id: string | null;
  estado: 'abierta' | 'en_proceso' | 'resuelta' | 'cerrada';
  asignado_a: string | null;
  resolucion: string | null;
  prioridad: 'baja' | 'media' | 'alta' | 'critica';
  creado_en: string;
  actualizado_en: string;
}

export interface Calificacion {
  id: string;
  viaje_id: string | null;
  pedido_id: string | null;
  de_usuario_id: string;
  para_usuario_id: string;
  puntuacion: number;
  comentario: string;
  creado_en: string;
}

export interface SosEvento {
  id: string;
  usuario_id: string;
  region_id: string;
  ubicacion_lat: number;
  ubicacion_lng: number;
  viaje_id: string | null;
  descripcion: string;
  estado: 'abierto' | 'atendido' | 'cerrado';
  creado_en: string;
  actualizado_en: string;
}

export interface CompartirViaje {
  id: string;
  viaje_id: string;
  usuario_creador_id: string;
  token_acceso: string;
  expira_en: string;
  revocado: boolean;
  creado_en: string;
}

export interface TokenDispositivo {
  id: string;
  usuario_id: string;
  token_fcm: string;
  dispositivo_id: string;
  dispositivo_tipo: 'web' | 'android' | 'ios';
  activo: boolean;
  ultimo_uso: string;
  creado_en: string;
  actualizado_en: string;
}

export interface PreferenciaNotificacion {
  id: string;
  usuario_id: string;
  tipo_notificacion: string;
  silenciado: boolean;
  creado_en: string;
  actualizado_en: string;
}

export interface HistorialNotificacion {
  id: string;
  usuario_id: string;
  titulo: string;
  cuerpo: string;
  tipo: string;
  viaje_id: string | null;
  pedido_id: string | null;
  incidencia_id: string | null;
  leida: boolean;
  deep_link: string | null;
  creado_en: string;
}

export interface Auditoria {
  id: string;
  tabla: string;
  registro_id: string;
  usuario_id: string;
  tipo_evento: string;
  descripcion: string;
  datos_antes: Record<string, any>;
  datos_despues: Record<string, any>;
  creado_en: string;
}

export interface Region {
  id: string;
  nombre: string;
  estado: string;
  lat_centro: number;
  lng_centro: number;
  zoom_mapa: number;
  activo: boolean;
  creado_en: string;
  actualizado_en: string;
}

export interface ConfiguracionRegional {
  id: string;
  region_id: string;
  tarifa_base: number;
  tarifa_por_km: number;
  metodos_pago_permitidos: string[];
  documentos_requeridos: string[];
  vocabulario_local: Record<string, string>;
  tipos_vehiculo_permitidos: string[];
  creado_en: string;
  actualizado_en: string;
}
