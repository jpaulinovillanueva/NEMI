import { supabase } from '../config/supabase';

export interface ResumenComision {
  responsable_tipo: 'chofer' | 'comercio';
  responsable_id: string;
  saldo_simulado: number;
  saldo_pendiente: number;
  proximo_vencimiento: string | null;
  cuota_viaje: number;
  cuota_mandado: number;
  cuota_pedido: number;
  tope_deuda: number;
  cobro_habilitado: boolean;
  simulacion_activa: boolean;
  configuracion_disponible: boolean;
}

interface ResumenComisionRaw extends Omit<
  ResumenComision,
  'saldo_simulado' | 'saldo_pendiente' | 'cuota_viaje' | 'cuota_mandado' | 'cuota_pedido' | 'tope_deuda'
> {
  saldo_simulado: number | string;
  saldo_pendiente: number | string;
  cuota_viaje: number | string;
  cuota_mandado: number | string;
  cuota_pedido: number | string;
  tope_deuda: number | string;
}

function parseAmount(value: number | string, field: string): number {
  const amount = Number(value);
  if (!Number.isFinite(amount)) throw new Error(`El resumen de comisiones contiene un valor inválido: ${field}`);
  return amount;
}

export const comisionService = {
  async obtenerResumen(): Promise<ResumenComision> {
    const { data, error } = await supabase.rpc('obtener_resumen_comision');
    if (error) throw error;
    const row = (Array.isArray(data) ? data[0] : data) as ResumenComisionRaw | null;
    if (!row) throw new Error('No se recibió el resumen de comisiones');

    return {
      ...row,
      saldo_simulado: parseAmount(row.saldo_simulado, 'saldo_simulado'),
      saldo_pendiente: parseAmount(row.saldo_pendiente, 'saldo_pendiente'),
      cuota_viaje: parseAmount(row.cuota_viaje, 'cuota_viaje'),
      cuota_mandado: parseAmount(row.cuota_mandado, 'cuota_mandado'),
      cuota_pedido: parseAmount(row.cuota_pedido, 'cuota_pedido'),
      tope_deuda: parseAmount(row.tope_deuda, 'tope_deuda'),
    };
  },
};
