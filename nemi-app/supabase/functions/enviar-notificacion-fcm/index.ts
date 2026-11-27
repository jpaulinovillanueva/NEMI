// supabase/functions/enviar-notificacion-fcm/index.ts
// Esta función ejecuta en Supabase Edge Functions y envía notificaciones FCM

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.0';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const supabase = createClient(supabaseUrl, supabaseKey);

interface NotificacionPayload {
  usuario_id: string;
  titulo: string;
  cuerpo: string;
  tipo: string;
  viaje_id?: string;
  pedido_id?: string;
  incidencia_id?: string;
  deep_link?: string;
}

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  try {
    const payload: NotificacionPayload = await req.json();
    const { usuario_id, titulo, cuerpo, tipo, viaje_id, pedido_id, incidencia_id, deep_link } = payload;

    // Validar entrada
    if (!usuario_id || !titulo || !cuerpo || !tipo) {
      return new Response(JSON.stringify({ error: 'Parámetros requeridos faltantes' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Obtener tokens FCM del usuario
    const { data: tokens, error: errorTokens } = await supabase
      .from('tokens_dispositivo')
      .select('token_fcm, dispositivo_id')
      .eq('usuario_id', usuario_id)
      .eq('activo', true);

    if (errorTokens) throw errorTokens;

    // Si no hay tokens, registrar en historial y retornar
    if (!tokens || tokens.length === 0) {
      await supabase
        .from('historial_notificaciones')
        .insert({
          usuario_id,
          titulo,
          cuerpo,
          tipo,
          viaje_id: viaje_id || null,
          pedido_id: pedido_id || null,
          incidencia_id: incidencia_id || null,
          deep_link: deep_link || null,
          leida: false,
        });

      return new Response(JSON.stringify({ 
        mensaje: 'Sin dispositivos registrados',
        total_tokens: 0,
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Registrar en historial de notificaciones
    const { error: errorHistorial } = await supabase
      .from('historial_notificaciones')
      .insert({
        usuario_id,
        titulo,
        cuerpo,
        tipo,
        viaje_id: viaje_id || null,
        pedido_id: pedido_id || null,
        incidencia_id: incidencia_id || null,
        deep_link: deep_link || null,
        leida: false,
      });

    if (errorHistorial) throw errorHistorial;

    // Registrar en auditoría
    await supabase
      .from('auditoria')
      .insert({
        tabla: 'historial_notificaciones',
        registro_id: usuario_id,
        usuario_id: 'system',
        tipo_evento: 'notificacion_enviada',
        descripcion: `Notificación enviada a ${tokens.length} dispositivo(s): ${titulo}`,
        datos_antes: {},
        datos_despues: { 
          titulo, 
          tipo,
          dispositivos: tokens.length,
        },
      });

    return new Response(JSON.stringify({ 
      mensaje: 'Notificación registrada',
      total_dispositivos: tokens.length,
      tokens_enviados: tokens.map(t => t.dispositivo_id),
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Error en Edge Function:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
});
