// supabase/functions/on-viaje-cambio-estado/index.ts
// Trigger automático cuando cambia el estado de un viaje

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.0';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const supabase = createClient(supabaseUrl, supabaseKey);

const notificacionesPorEstado: Record<string, { titulo: string; cuerpo: string; tipo: string }> = {
  asignado: {
    titulo: '🚗 Chofer asignado',
    cuerpo: 'Tu chofer está en camino',
    tipo: 'chofer_asignado',
  },
  en_camino: {
    titulo: '📍 En camino',
    cuerpo: 'Tu chofer está llegando',
    tipo: 'en_camino',
  },
  llegue: {
    titulo: '✋ Chofer llegó',
    cuerpo: 'Tu chofer ha llegado a la ubicación',
    tipo: 'chofer_llego',
  },
  iniciado: {
    titulo: '🚙 Viaje iniciado',
    cuerpo: 'Tu viaje ha comenzado',
    tipo: 'viaje_iniciado',
  },
  completado: {
    titulo: '✅ Viaje completado',
    cuerpo: 'Tu viaje ha terminado',
    tipo: 'viaje_completado',
  },
  cancelado: {
    titulo: '❌ Viaje cancelado',
    cuerpo: 'Tu viaje ha sido cancelado',
    tipo: 'viaje_cancelado',
  },
};

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  try {
    const { record, old_record } = await req.json();

    // Si no cambió el estado, no hacer nada
    if (record.estado === old_record?.estado) {
      return new Response(JSON.stringify({ mensaje: 'Sin cambio de estado' }), {
        status: 200,
      });
    }

    const { estado, pasajero_id, chofer_id } = record;
    const notificacion = notificacionesPorEstado[estado];

    if (!notificacion) {
      return new Response(JSON.stringify({ mensaje: 'Estado desconocido' }), {
        status: 200,
      });
    }

    // Enviar notificación al pasajero
    if (pasajero_id) {
      await supabase.functions.invoke('enviar-notificacion-fcm', {
        body: {
          usuario_id: pasajero_id,
          titulo: notificacion.titulo,
          cuerpo: notificacion.cuerpo,
          tipo: notificacion.tipo,
          viaje_id: record.id,
          deep_link: `/pasajero/viaje/${record.id}`,
        },
      });
    }

    // Enviar notificación al chofer (en algunos estados)
    if (chofer_id && ['completado', 'cancelado'].includes(estado)) {
      await supabase.functions.invoke('enviar-notificacion-fcm', {
        body: {
          usuario_id: chofer_id,
          titulo: notificacion.titulo,
          cuerpo: notificacion.cuerpo,
          tipo: notificacion.tipo,
          viaje_id: record.id,
          deep_link: `/chofer/viaje/${record.id}`,
        },
      });
    }

    return new Response(JSON.stringify({ 
      mensaje: 'Notificaciones despachadas',
      estado,
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Error:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
});
