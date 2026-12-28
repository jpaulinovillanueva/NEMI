import { supabase } from '../config/supabase';

export interface ResultadoCancelacion {
  exito: boolean;
  numero_cancelacion?: number | null;
  nivel?: string | null;
  pausa_activa?: boolean | null;
  pausa_hasta?: string | null;
  mensaje?: string | null;
}

export interface ResumenCancelaciones {
  contador_vigente: number;
  nivel_vigente: 'ninguno' | 'aviso' | 'advertencia' | 'pausa';
  pausa_activa: boolean;
  pausa_hasta: string | null;
  ventana_dias: number;
  pausa_levantada_reciente?: boolean;
}

export interface CancelacionRegion {
  id: string;
  usuario_id: string;
  tipo_servicio: string;
  motivo: string;
  atribuible: boolean;
  revertida: boolean;
  numero_en_30d: number;
  nivel: string;
  creado_en: string;
  perfiles?: { nombre: string | null } | null;
}

export interface ViajeBloqueado {
  viaje_id: string;
  estado: string;
  motivo_bloqueo: string;
  chofer_id: string | null;
  creado_en: string;
}

export interface RegistroAuditoria {
  id: string;
  accion: string;
  registro_id: string;
  creado_en: string;
  detalles: Record<string, unknown> | null;
}

const MOTIVOS_BLOQUEO: Record<string, string> = {
  sin_chofer: 'El viaje no tiene chofer asignado',
  turno_nulo: 'El chofer no tiene un turno asociado',
  turno_inexistente: 'El turno asociado ya no existe',
  turno_inconsistente: 'El turno pertenece a otro chofer',
  turno_finalizado: 'El turno del chofer ya finalizó',
};

export function describirMotivoBloqueo(motivo: string): string {
  return MOTIVOS_BLOQUEO[motivo] ?? 'El viaje no puede avanzar';
}

export function formatearFechaHora(valor: string | null | undefined): string {
  if (!valor) return '';
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return '';
  return fecha.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
}

// El mensaje depende únicamente del estado devuelto por PostgreSQL.
export function mensajeResultadoCancelacion(resultado: ResultadoCancelacion): string {
  const vencimiento = formatearFechaHora(resultado.pausa_hasta);
  if (resultado.pausa_activa) {
    return 'Tu cuenta tiene una pausa temporal de 24 horas para solicitar nuevos servicios.'
      + `${vencimiento ? ` La pausa termina el ${vencimiento}.` : ''} Puedes consultar tu historial y comunicarte con soporte.`;
  }
  if (resultado.nivel === 'advertencia') {
    return 'Has acumulado cuatro cancelaciones atribuibles en los últimos 30 días. Una nueva cancelación podría generar una pausa temporal.';
  }
  return 'Tu servicio fue cancelado. Recuerda que las cancelaciones frecuentes pueden generar restricciones temporales.';
}

export function mensajeResumenCancelaciones(resumen: ResumenCancelaciones): string | null {
  const vencimiento = formatearFechaHora(resumen.pausa_hasta);
  if (resumen.pausa_activa) {
    return `Tu cuenta tiene una pausa temporal para solicitar nuevos servicios${vencimiento ? ` hasta el ${vencimiento}` : ''}.`;
  }
  if (resumen.pausa_levantada_reciente) {
    return 'Tu caso fue revisado y la pausa por cancelaciones fue retirada.';
  }
  if (resumen.nivel_vigente === 'advertencia') {
    return 'Tienes cuatro cancelaciones atribuibles en los últimos 30 días. Una nueva cancelación podría generar una pausa temporal.';
  }
  if (resumen.contador_vigente > 0) {
    return `Tienes ${resumen.contador_vigente} ${resumen.contador_vigente === 1 ? 'cancelación atribuible' : 'cancelaciones atribuibles'} en los últimos 30 días.`;
  }
  return null;
}

export function traducirErrorCancelacion(error: unknown): string {
  const codigo = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code ?? '')
    : '';
  const mensaje = error instanceof Error ? error.message : '';
  if (codigo === '42501' || codigo === '28000' || /permission|JWT|not authorized/i.test(mensaje)) {
    return 'No tienes autorización para realizar esta acción. Inicia sesión de nuevo o contacta a soporte.';
  }
  if (codigo === 'P0002') return 'No se encontró el registro solicitado en tu región.';
  if (codigo === '22023') return 'La acción no es válida para el estado actual del registro.';
  if (/fetch|network|failed to|timeout|offline/i.test(mensaje)) {
    return 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.';
  }
  return 'No se pudo completar la acción. Inténtalo de nuevo en unos momentos.';
}

function primeraFila<T>(data: unknown): T | null {
  const fila = Array.isArray(data) ? data[0] : data;
  return (fila ?? null) as T | null;
}

export const cancelacionesService = {
  async obtenerResumen(usuarioId?: string): Promise<ResumenCancelaciones | null> {
    const { data, error } = await supabase.rpc(
      'obtener_resumen_cancelaciones',
      usuarioId ? { p_usuario_id: usuarioId } : {},
    );
    if (error) throw error;
    const resumen = primeraFila<ResumenCancelaciones>(data);
    return resumen && typeof resumen.contador_vigente === 'number' ? resumen : null;
  },

  async listarCancelacionesRegion(dias = 30): Promise<CancelacionRegion[]> {
    const desde = new Date(Date.now() - dias * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('cancelaciones')
      .select('id, usuario_id, tipo_servicio, motivo, atribuible, revertida, numero_en_30d, nivel, creado_en, perfiles!cancelaciones_usuario_id_fkey(nombre)')
      .gte('creado_en', desde)
      .order('creado_en', { ascending: false })
      .limit(200);
    if (error) throw error;
    return (data ?? []) as unknown as CancelacionRegion[];
  },

  async revertir(cancelacionId: string, motivo: string) {
    const { data, error } = await supabase.rpc('revertir_cancelacion_atribuible', {
      p_cancelacion_id: cancelacionId,
      p_motivo: motivo.trim(),
    });
    if (error) throw error;
    return primeraFila<{ id: string; usuario_id: string; revertida: boolean }>(data);
  },

  async listarViajesBloqueados(): Promise<ViajeBloqueado[]> {
    const { data, error } = await supabase.rpc('listar_viajes_bloqueados', {});
    if (error) throw error;
    return (data ?? []) as ViajeBloqueado[];
  },

  async resolverViajeBloqueado(viajeId: string, razon: string) {
    const { data, error } = await supabase.rpc('resolver_viaje_bloqueado', {
      p_viaje_id: viajeId,
      p_razon: razon.trim(),
    });
    if (error) throw error;
    return primeraFila<{ id: string; estado: string }>(data);
  },

  async listarAuditoria(): Promise<RegistroAuditoria[]> {
    const { data, error } = await supabase
      .from('auditoria')
      .select('id, accion, registro_id, creado_en, detalles')
      .in('accion', ['cancelacion_revertida', 'viaje_resuelto_bloqueado'])
      .order('creado_en', { ascending: false })
      .limit(50);
    if (error) throw error;
    return (data ?? []) as unknown as RegistroAuditoria[];
  },
};
