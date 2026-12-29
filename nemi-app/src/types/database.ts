export interface Perfil {
  id: string;
  email: string;
  tipo_usuario: 'pasajero' | 'chofer' | 'comercio' | 'repartidor' | 'soporte' | 'admin';
  nombre: string;
  telefono: string;
  foto_perfil: string | null;
  activo: boolean;
  region_id: string;
  zona_habitual_id: string | null;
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
  placa: string | null;
  chasis: string | null;
  numero_economico: string | null;
  color: string | null;
  capacidad_plazas: number | null;
  capacidad_vigente_desde: string | null;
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
  acepta_pasajeros: boolean;
  acepta_mandados: boolean;
  ubicacion_inicio: { lat: number; lng: number } | null;
  creado_en: string;
  actualizado_en: string;
}

export type TipoMandado = 'solo_llevar' | 'compra_adelanto' | 'compra_chofer';
export type MetodoPagoMercancia =
  | 'no_aplica'
  | 'transferencia_comercio'
  | 'efectivo_adelantado'
  | 'chofer_pone';
export type EstadoMandado =
  | 'solicitado'
  | 'precio_propuesto'
  | 'aceptado'
  | 'recogido'
  | 'en_camino'
  | 'entregado'
  | 'cancelado'
  | 'rechazado';

export interface Mandado {
  id: string;
  region_id: string;
  cliente_id: string;
  chofer_id: string | null;
  chofer_propuesto_id: string | null;
  vehiculo_id: string | null;
  turno_id: string | null;
  tipo_mandado: TipoMandado;
  descripcion: string;
  zona_origen_id: string;
  origen_lat: number;
  origen_lng: number;
  origen_referencia: string;
  zona_destino_id: string;
  destino_lat: number;
  destino_lng: number;
  destino_referencia: string;
  comercio_id: string | null;
  comercio_nombre: string | null;
  precio_mandado: number | null;
  metodo_pago_mandado: 'efectivo';
  pago_mercancia_metodo: MetodoPagoMercancia;
  monto_mercancia_estimado: number | null;
  monto_mercancia_confirmado: number | null;
  monto_adelantado: number | null;
  cambio_entregado: number;
  pago_mercancia_estado:
    | 'no_aplica'
    | 'pendiente'
    | 'declarado_por_cliente'
    | 'confirmado_por_comercio'
    | 'recibido_por_chofer'
    | 'pagado_al_entregar';
  pago_mandado_estado: 'pendiente' | 'pagado' | 'no_pagado';
  compra_estado: 'no_aplica' | 'por_comprar' | 'esperando_confirmacion' | 'comprado';
  estado: EstadoMandado;
  foto_carga_url: string | null;
  foto_ticket_url: string | null;
  foto_entrega_url: string | null;
  motivo_pago_pendiente: string | null;
  idempotency_key: string;
  solicitado_en: string;
  precio_propuesto_en: string | null;
  aceptado_en: string | null;
  transferencia_confirmada_en: string | null;
  adelanto_recibido_en: string | null;
  monto_compra_confirmado_en: string | null;
  compra_confirmada_en: string | null;
  mercancia_confirmada_chofer_en: string | null;
  recogido_en: string | null;
  en_camino_en: string | null;
  entregado_en: string | null;
  cancelado_en: string | null;
  cancelado_por: string | null;
  motivo_cancelacion: string | null;
  motivo_rechazo: string | null;
  creado_en: string;
  actualizado_en: string;
}

export interface MandadoDisponible {
  id: string;
  region_id: string;
  zona_origen_id: string;
  zona_destino_id: string;
  tipo_mandado: TipoMandado;
  descripcion: string;
  pago_mercancia_metodo: MetodoPagoMercancia;
  monto_mercancia_estimado: number | null;
  comercio_nombre: string | null;
  monto_maximo_compra_chofer: number;
  solicitado_en: string;
}

export interface ConfiguracionMandados {
  permitir_mandados: boolean;
  permitir_compra_adelanto: boolean;
  permitir_compra_chofer: boolean;
  permitir_transferencia_comercio: boolean;
  monto_maximo_compra_chofer: number;
}

export interface ComercioMandado {
  id: string;
  nombre: string;
  direccion: string;
  abierto: boolean;
  horario_apertura: string;
  horario_cierre: string;
}

export interface TransferenciaMandadoComercio {
  id: string;
  descripcion: string;
  monto_mercancia_estimado: number;
  monto_mercancia_confirmado: number | null;
  pago_mercancia_estado: Mandado['pago_mercancia_estado'];
  estado: EstadoMandado;
  creado_en: string;
}

export interface PrecioSugeridoMandado {
  observaciones: number;
  mediana: number | null;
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
  tarifa_estimada: number | null;
  estado: 'pendiente' | 'ofertada' | 'cancelada' | 'aceptada' | 'rechazada';
  razon_cancelacion: string | null;
  region_id: string | null;
  zona_origen_id: string | null;
  zona_destino_id: string | null;
  plazas_ocupadas: number | null;
  bebes_sin_plaza: number;
  chofer_id: string | null;
  turno_chofer_id: string | null;
  vehiculo_id: string | null;
  capacidad_efectiva: number | null;
  precio_por_pasajero_propuesto: number | null;
  fuente_precio: 'informado_chofer' | 'precio_habitual_chofer' | null;
  precio_habitual_id: string | null;
  idempotency_key: string | null;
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
  region_id: string | null;
  zona_origen_id: string | null;
  zona_destino_id: string | null;
  vehiculo_id: string | null;
  plazas_ocupadas: number | null;
  bebes_sin_plaza: number | null;
  capacidad_efectiva: number | null;
  precio_por_pasajero: number | null;
  incremento_nocturno_total: number | null;
  total_acordado: number | null;
  moneda: 'MXN' | null;
  fuente_precio: 'informado_chofer' | 'precio_habitual_chofer' | null;
  precio_habitual_id: string | null;
  regla_precio_version: 'pasajero_v1' | null;
  precio_acordado_en: string | null;
  pago_confirmado_pasajero_en: string | null;
  pago_confirmado_chofer_en: string | null;
  pago_revertido_en: string | null;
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
  abierto: boolean;
  horario_apertura: string;
  horario_cierre: string;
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
  cliente_lat: number;
  cliente_lng: number;
  cliente_referencia: string;
  articulos: Array<{
    nombre: string;
    cantidad: number;
    precio?: number;
    producto_id?: string;
    precio_unitario?: number;
  }>;
  total_pedido: number;
  repartidor_id: string | null;
  estado: 'pendiente' | 'confirmado' | 'preparando' | 'listo' | 'asignado' | 'recogido' | 'en_camino' | 'entregado' | 'cancelado';
  metodo_pago: 'efectivo' | 'transferencia' | 'otro';
  creado_en: string;
  actualizado_en: string;
}

export interface TurnoReparto {
  id: string;
  repartidor_id: string;
  inicio: string;
  fin: string | null;
  estado: 'activo' | 'pausado' | 'finalizado';
  creado_en: string;
  actualizado_en: string;
}

export interface Incidencia {
  id: string;
  region_id: string;
  origen_id: string;
  origen_tipo: 'pasajero' | 'chofer' | 'comercio' | 'repartidor';
  tipo: 'viaje' | 'pedido' | 'seguridad' | 'otro';
  descripcion: string;
  viaje_id: string | null;
  pedido_id: string | null;
  fotos: string[];
  estado: 'abierta' | 'en_revision' | 'resuelta' | 'cerrada';
  asignado_a: string | null;
  resolucion: string | null;
  urgencia: 'baja' | 'media' | 'alta' | 'critica';
  notas_soporte: Array<{
    usuario_id: string;
    usuario: string;
    fecha: string;
    contenido: string;
  }>;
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
  origen_id: string;
  origen_tipo: 'pasajero' | 'chofer';
  lat: number;
  lng: number;
  descripcion: string | null;
  estado: 'abierto' | 'en_proceso' | 'cancelacion_solicitada' | 'resuelto' | 'cancelado';
  resuelto_por: string | null;
  fecha_resolucion: string | null;
  notas_soporte: string | null;
  creado_en: string;
}

export interface CompartirViaje {
  id: string;
  viaje_id: string;
  pasajero_id: string;
  token_acceso: string;
  expire_en: string;
  accesos: number;
  revoked_at: string | null;
  revoked_by: string | null;
  revocation_reason: string | null;
  creado_en: string;
  actualizado_en: string;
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
  codigo: string | null;
  pais: string;
  zona_horaria: string;
  operativa: boolean;
  es_region_prueba: boolean;
  vigente_desde: string;
  creado_en: string;
  actualizado_en: string;
}

export interface Zona {
  id: string;
  region_id: string;
  nombre: string;
  nombre_normalizado: string;
  tipo_zona: 'colonia' | 'localidad' | 'zona_tarifaria' | 'comunidad' | 'barrio';
  activa: boolean;
  operativa: boolean;
  es_sintetica: boolean;
}

export interface LugarGuardado {
  id: string;
  perfil_id: string;
  nombre: string;
  referencia_local: string;
  lat: number;
  lng: number;
  region_id: string | null;
  zona_id: string | null;
  creado_en: string;
  actualizado_en: string;
}

export interface ConfiguracionRegional {
  id: string;
  region_id: string;
  tarifa_base: number;
  tarifa_por_km: number;
  max_pasajeros_cobrables: number | null;
  metodos_pago_permitidos: string[];
  documentos_requeridos: string[];
  vocabulario_local: Record<string, string>;
  tipos_vehiculo_permitidos: string[];
  creado_en: string;
  actualizado_en: string;
}
