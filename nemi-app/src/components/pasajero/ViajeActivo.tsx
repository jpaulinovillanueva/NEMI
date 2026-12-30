import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useAuth } from '../../hooks';
import { notificationService } from '../../services/notifications/notification';
import { viajeService, type IdentidadChoferViaje } from '../../services/viaje';
import { mensajeErrorSencillo } from '../../utils/userFacingError';
import type { Viaje } from '../../types/database';
import { NavBar } from '../common/NavBar';
import { ErrorState, Loading } from '../common/States';

const ESTADOS_TERMINALES = new Set<Viaje['estado']>(['completado', 'cancelado']);
const ESTADOS_CANCELABLES = new Set<Viaje['estado']>([
  'pendiente',
  'asignado',
  'en_camino',
  'llegue',
  'iniciado',
]);

const DETALLE_ESTADO: Record<Viaje['estado'], { etiqueta: string; icono: string; color: string }> = {
  pendiente: { etiqueta: 'Buscando chofer', icono: '🔎', color: 'bg-amber-100 text-amber-900' },
  asignado: { etiqueta: 'Chofer asignado', icono: '📲', color: 'bg-blue-100 text-blue-900' },
  en_camino: { etiqueta: 'En camino a recogerte', icono: '🚗', color: 'bg-amber-100 text-amber-900' },
  llegue: { etiqueta: 'Chofer en el punto de origen', icono: '📍', color: 'bg-purple-100 text-purple-900' },
  iniciado: { etiqueta: 'Viaje en curso', icono: '▶️', color: 'bg-green-100 text-green-900' },
  completado: { etiqueta: 'Viaje completado', icono: '✅', color: 'bg-green-200 text-green-900' },
  cancelado: { etiqueta: 'Viaje cancelado', icono: '✖️', color: 'bg-red-100 text-red-900' },
};

function describirError(error: unknown) {
  const details = typeof error === 'object' && error !== null ? error : {};
  const code = 'code' in details ? details.code : undefined;
  const status = 'status' in details ? Number(details.status) : undefined;

  if (code === 'PGRST116' || status === 404) {
    return 'No encontramos este viaje o no tienes permiso para consultarlo.';
  }
  return mensajeErrorSencillo(
    error,
    'No se pudo actualizar la información del viaje. Revisa tu conexión e inténtalo de nuevo.',
  );
}

function registrarAvisoDeViaje(
  perfilId: string,
  tipo: 'chofer_asignado' | 'chofer_llego',
  viajeId: string,
) {
  try {
    notificationService.registrarAvisoLocal(perfilId, 'pasajero', tipo, viajeId);
  } catch (error) {
    console.warn('No se pudo mostrar el aviso del viaje:', error);
  }
}

export const ViajeActivo: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const usuarioId = usuario?.id;
  const [viaje, setViaje] = useState<Viaje | null>(null);
  const [identidadChofer, setIdentidadChofer] = useState<IdentidadChoferViaje | null>(null);
  const [errorIdentidad, setErrorIdentidad] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actualizando, setActualizando] = useState(false);
  const viajeActual = useRef<Viaje | null>(null);
  const consultaEnCurso = useRef(false);
  const requestGeneration = useRef(0);

  const cargarViaje = useCallback(async (): Promise<boolean> => {
    if (!id || !usuarioId || consultaEnCurso.current) return false;
    const generation = ++requestGeneration.current;
    consultaEnCurso.current = true;
    if (!viajeActual.current) setCargando(true);

    try {
      const resultado = await viajeService.obtenerViajePasajero(id, usuarioId);
      if (generation !== requestGeneration.current) return false;
      if (!resultado) {
        viajeActual.current = null;
        setViaje(null);
        setError('No encontramos este viaje o no tienes permiso para consultarlo.');
        return false;
      }

      const viajeAnterior = viajeActual.current;
      viajeActual.current = resultado;
      if (
        viajeAnterior?.pasajero_id === usuarioId
        && resultado.pasajero_id === usuarioId
      ) {
        if (!viajeAnterior.chofer_id && resultado.chofer_id) {
          registrarAvisoDeViaje(usuarioId, 'chofer_asignado', resultado.id);
        }
        if (viajeAnterior.estado !== 'llegue' && resultado.estado === 'llegue') {
          registrarAvisoDeViaje(usuarioId, 'chofer_llego', resultado.id);
        }
      }
      setViaje(resultado);
      setError(null);
      if (resultado.chofer_id) {
        try {
          const identity = await viajeService.obtenerIdentidadChoferViaje(resultado.id);
          if (generation !== requestGeneration.current) return false;
          setIdentidadChofer(identity);
          setErrorIdentidad(identity ? null : 'Los datos del chofer todavía no llegan. Vuelve a revisar en un momento.');
        } catch (caught) {
          if (generation !== requestGeneration.current) return false;
          console.warn('Error consultando la identidad del chofer:', caught);
          setIdentidadChofer(null);
          setErrorIdentidad(mensajeErrorSencillo(
            caught,
            'No se pudo cargar la identificación del chofer. Revisa tu conexión e inténtalo de nuevo.',
          ));
        }
      } else {
        setIdentidadChofer(null);
        setErrorIdentidad(null);
      }
      return true;
    } catch (caught) {
      if (generation !== requestGeneration.current) return false;
      const message = describirError(caught);
      setError(message);
      console.warn('Error consultando el viaje:', caught);
      return false;
    } finally {
      consultaEnCurso.current = false;
      if (generation === requestGeneration.current) setCargando(false);
    }
  }, [id, usuarioId]);

  useEffect(() => {
    requestGeneration.current += 1;
    viajeActual.current = null;
    setViaje(null);
    setIdentidadChofer(null);
    setErrorIdentidad(null);
    setError(null);
    setCargando(true);

    if (!id || !usuarioId) {
      setError('Inicia sesión para consultar este viaje.');
      setCargando(false);
      return;
    }

    let active = true;
    let channel: RealtimeChannel | null = null;
    let timer: number | null = null;
    let realtimeConnected = false;
    let fallbackDelay = 15_000;

    const clearTimer = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const scheduleRefresh = (delay: number) => {
      clearTimer();
      if (!active || document.hidden || (viajeActual.current && ESTADOS_TERMINALES.has(viajeActual.current.estado))) {
        return;
      }
      timer = window.setTimeout(() => {
        void refresh();
      }, delay);
    };

    const refresh = async () => {
      if (!active) return;
      const updated = await cargarViaje();
      if (!active) return;
      if (updated) fallbackDelay = 15_000;
      else fallbackDelay = Math.min(fallbackDelay * 2, 60_000);
      scheduleRefresh(realtimeConnected ? 60_000 : fallbackDelay);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        clearTimer();
      } else {
        void refresh();
      }
    };

    channel = viajeService.suscribirCambiosViaje(id, () => {
      clearTimer();
      void refresh();
    }, status => {
      realtimeConnected = status === 'SUBSCRIBED';
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        scheduleRefresh(fallbackDelay);
      } else if (realtimeConnected) {
        scheduleRefresh(60_000);
      }
    });
    document.addEventListener('visibilitychange', handleVisibility);
    void refresh();

    return () => {
      active = false;
      requestGeneration.current += 1;
      clearTimer();
      document.removeEventListener('visibilitychange', handleVisibility);
      if (channel) void channel.unsubscribe();
    };
  }, [id, usuarioId, cargarViaje]);

  if (cargando) return <Loading mensaje="Cargando tu viaje..." />;
  if (!viaje) {
    return (
      <ErrorState
        titulo="Viaje no disponible"
        mensaje={error ?? 'No encontramos este viaje.'}
        onReintentar={() => void cargarViaje()}
      />
    );
  }

  const estado = DETALLE_ESTADO[viaje.estado] ?? {
    etiqueta: 'Estado actualizado',
    icono: 'ℹ️',
    color: 'bg-gray-100 text-gray-800',
  };
  const esPasajero = viaje.pasajero_id === usuario?.id;
  const puedeCancelar = esPasajero && ESTADOS_CANCELABLES.has(viaje.estado);
  const puedeCompartir = esPasajero && !ESTADOS_TERMINALES.has(viaje.estado);
  const puedeCalificar = esPasajero && viaje.estado === 'completado';

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar
        titulo="Detalles del viaje"
        mostrarRetorno
        ayudaContexto={{
          tipo: 'viaje',
          id: viaje.id,
          resumen: `${viaje.estado}; ${viaje.origen_referencia} → ${viaje.destino_referencia}`,
        }}
      />

      <main className="max-w-2xl mx-auto p-4 space-y-6">
        {error && (
          <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void cargarViaje()}
              disabled={actualizando}
              className="mt-2 min-h-11 underline"
            >
              Reintentar ahora
            </button>
          </div>
        )}

        <section className="rounded-lg bg-white p-6 shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-gray-900">Estado del viaje</h1>
            <span className={`rounded-lg px-4 py-2 font-semibold ${estado.color}`}>
              {estado.icono} {estado.etiqueta}
            </span>
          </div>
          <p className="mt-3 text-sm text-gray-600">
            Solicitado el {new Date(viaje.creado_en).toLocaleString('es-MX')}
          </p>
          <button
            type="button"
            onClick={() => {
              setActualizando(true);
              void cargarViaje().finally(() => setActualizando(false));
            }}
            disabled={actualizando}
            aria-label="Actualizar estado del viaje"
            className="mt-4 min-h-11 rounded-lg border border-gray-300 px-4 font-semibold text-gray-800 disabled:opacity-50"
          >
            {actualizando ? 'Actualizando…' : 'Actualizar estado'}
          </button>
        </section>

        {viaje.chofer_id && (
          identidadChofer ? (
            <section
              aria-label="Identificación del chofer"
              className="space-y-4 rounded-2xl border-2 border-green-800 bg-white p-5 shadow-md"
            >
              <h2 className="text-2xl font-extrabold text-green-950">Tu chofer</h2>
              <p className="text-lg font-semibold text-gray-700">Reconócelo al llegar.</p>
              <div className="flex items-center gap-5">
                {identidadChofer.foto_perfil ? (
                  <img
                    src={identidadChofer.foto_perfil}
                    alt={`Foto de ${identidadChofer.nombre}`}
                    className="h-28 w-28 shrink-0 rounded-full border-4 border-green-200 object-cover"
                  />
                ) : (
                  <div
                    aria-label="Foto del chofer no disponible"
                    className="flex h-28 w-28 shrink-0 items-center justify-center rounded-full border-4 border-green-200 bg-gray-100 text-center text-sm font-semibold text-gray-600"
                  >
                    Foto no disponible
                  </div>
                )}
                <div className="min-w-0">
                  <p className="break-words text-3xl font-extrabold text-gray-950">{identidadChofer.nombre}</p>
                  <p className="mt-2 text-lg font-bold text-amber-800">
                    {identidadChofer.cantidad_calificaciones > 0 && identidadChofer.calificacion_promedio !== null
                      ? `★ ${Number(identidadChofer.calificacion_promedio).toFixed(1)} de 5 · ${identidadChofer.cantidad_calificaciones} calificaciones`
                      : 'Sin calificaciones todavía'}
                  </p>
                </div>
              </div>
              <dl className="grid gap-3 rounded-xl bg-green-50 p-4 text-lg sm:grid-cols-3">
                <div>
                  <dt className="text-sm font-medium text-gray-600">Número económico</dt>
                  <dd className="font-extrabold">{identidadChofer.numero_economico?.trim() || 'No registrado'}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-gray-600">Color</dt>
                  <dd className="font-extrabold">{identidadChofer.color?.trim() || 'No registrado'}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-gray-600">Placa</dt>
                  <dd className="font-extrabold">{identidadChofer.placa?.trim() || 'Sin placa'}</dd>
                </div>
              </dl>
            </section>
          ) : (
            <section role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950">
              {errorIdentidad ?? 'Cargando la identificación del chofer...'}
            </section>
          )
        )}

        <section className="rounded-lg bg-white p-6 shadow-md">
          <h2 className="text-lg font-bold text-gray-900">Ruta</h2>
          <div className="mt-4 space-y-4">
            <div>
              <p className="text-sm text-gray-500">Origen</p>
              <p className="font-semibold text-gray-900">{viaje.origen_referencia}</p>
            </div>
            <div>
              <p className="text-sm text-gray-500">Destino</p>
              <p className="font-semibold text-gray-900">{viaje.destino_referencia}</p>
            </div>
            <div className="grid grid-cols-2 gap-4 border-t border-gray-200 pt-4">
              <div>
                <p className="text-sm text-gray-500">Distancia</p>
                <p className="font-bold text-green-900">{viaje.distancia_km.toFixed(2)} km</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Tarifa total</p>
                <p className="font-bold text-green-900">
                  ${Number(viaje.total_acordado ?? viaje.tarifa_total).toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-lg bg-white p-6 shadow-md">
          <h2 className="text-lg font-bold text-gray-900">
            {viaje.regla_precio_version === 'pasajero_v1' ? 'Precio acordado' : 'Desglose de tarifa histórica'}
          </h2>
          {viaje.regla_precio_version === 'pasajero_v1' ? (
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt>Precio por plaza</dt>
                <dd className="font-semibold">${Number(viaje.precio_por_pasajero ?? 0).toFixed(2)} MXN</dd>
              </div>
              <div className="flex justify-between">
                <dt>Plazas ocupadas</dt>
                <dd className="font-semibold">{viaje.plazas_ocupadas ?? 0}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Bebés sin plaza (no cobrables)</dt>
                <dd className="font-semibold">{viaje.bebes_sin_plaza ?? 0}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Recargo nocturno</dt>
                <dd className="font-semibold">$0.00 MXN</dd>
              </div>
              <div className="flex justify-between border-t border-gray-200 pt-2 font-bold">
                <dt>Total acordado, sin comisión</dt>
                <dd>${Number(viaje.total_acordado ?? viaje.tarifa_total).toFixed(2)} MXN</dd>
              </div>
            </dl>
          ) : (
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt>Tarifa base</dt>
                <dd className="font-semibold">${viaje.tarifa_base.toFixed(2)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Por kilómetro ({viaje.distancia_km.toFixed(2)} km)</dt>
                <dd className="font-semibold">${(viaje.tarifa_por_km * viaje.distancia_km).toFixed(2)}</dd>
              </div>
              <div className="flex justify-between border-t border-gray-200 pt-2 font-bold">
                <dt>Total</dt>
                <dd>${viaje.tarifa_total.toFixed(2)}</dd>
              </div>
            </dl>
          )}
        </section>

        {(esPasajero || puedeCancelar || puedeCompartir || puedeCalificar) && (
          <section className="rounded-lg bg-white p-6 shadow-md">
            <h2 className="text-lg font-bold text-gray-900">Acciones</h2>
            <div className="mt-3 space-y-3">
              {esPasajero && (
                <button
                  type="button"
                  onClick={() => navigate('/pasajero/sos')}
                  className="min-h-14 w-full rounded-lg bg-red-700 px-4 text-lg font-bold text-white hover:bg-red-800"
                >
                  SOS · Necesito ayuda urgente
                </button>
              )}
              {puedeCancelar && (
                <button
                  type="button"
                  onClick={() => navigate(`/pasajero/viaje/${viaje.id}/cancelar`)}
                  className="min-h-14 w-full rounded-lg bg-red-600 px-4 text-lg font-semibold text-white hover:bg-red-700"
                >
                  Cancelar viaje
                </button>
              )}
              {puedeCompartir && (
                <button
                  type="button"
                  onClick={() => navigate(`/pasajero/viaje/${viaje.id}/compartir`)}
                  className="min-h-14 w-full rounded-lg bg-blue-700 px-4 text-lg font-semibold text-white hover:bg-blue-800"
                >
                  Compartir mi viaje
                </button>
              )}
              {puedeCalificar && (
                <button
                  type="button"
                  onClick={() => navigate(`/pasajero/viaje/${viaje.id}/calificar`)}
                  className="min-h-14 w-full rounded-lg bg-amber-600 px-4 text-lg font-semibold text-white hover:bg-amber-700"
                >
                  Calificar chofer
                </button>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
