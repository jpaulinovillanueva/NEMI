import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { NavBar } from '../common/NavBar';
import { Loading, EmptyState, ErrorState } from '../common/States';
import { mandadoService } from '../../services/mandado';
import { offlineDb } from '../../services/offline/database';
import type { Mandado, Viaje } from '../../types/database';

export const MisViajesPasajero: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const [viajes, setViajes] = useState<Viaje[]>([]);
  const [mandados, setMandados] = useState<Mandado[]>([]);
  const [filtro, setFiltro] = useState<'todos' | 'completados' | 'cancelados'>('todos');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarViajes = useCallback(async () => {
    if (!perfil || !usuario) {
      setCargando(false);
      setError('Inicia sesión para consultar tu historial.');
      return;
    }

    const filtrarMandados = (items: Mandado[]) => items.filter(mandate => {
      if (filtro === 'completados') return mandate.estado === 'entregado';
      if (filtro === 'cancelados') return mandate.estado === 'cancelado';
      return ['entregado', 'cancelado'].includes(mandate.estado);
    });
    const cargarCache = async () => {
      const [cachedTrips, allTrips, cachedMandados, allMandados] = await Promise.all([
        offlineDb.obtenerColeccionUsuario<Viaje[]>(usuario.id, 'historial_viajes', filtro),
        filtro === 'todos'
          ? Promise.resolve(null)
          : offlineDb.obtenerColeccionUsuario<Viaje[]>(usuario.id, 'historial_viajes', 'todos'),
        offlineDb.obtenerColeccionUsuario<Mandado[]>(usuario.id, 'historial_mandados', filtro),
        filtro === 'todos'
          ? Promise.resolve(null)
          : offlineDb.obtenerColeccionUsuario<Mandado[]>(usuario.id, 'historial_mandados', 'todos'),
      ]);
      const trips = cachedTrips ?? (allTrips
        ? allTrips.filter(trip => filtro === 'completados'
          ? trip.estado === 'completado'
          : trip.estado === 'cancelado')
        : null);
      const mandates = cachedMandados ?? (allMandados ? filtrarMandados(allMandados) : null);
      if (trips === null && mandates === null) return false;
      setViajes(trips ?? []);
      setMandados(mandates ?? []);
      return true;
    };

    try {
      setCargando(true);
      setError(null);

      if (!navigator.onLine) {
        if (!await cargarCache()) {
          setError('Sin conexión. No hay historial guardado en este dispositivo.');
        }
        return;
      }

      let query = supabase
        .from('viajes')
        .select('*')
        .eq('pasajero_id', perfil.id);

      // Aplicar filtro
      if (filtro === 'completados') {
        query = query.eq('estado', 'completado');
      } else if (filtro === 'cancelados') {
        query = query.eq('estado', 'cancelado');
      } else {
        // todos
        query = query.in('estado', ['completado', 'cancelado']);
      }

      const { data, error: err } = await query
        .order('creado_en', { ascending: false })
        .limit(50);

      if (err) throw err;
      const viajesCargados = data || [];

      const allMandates = await mandadoService.listarCliente(perfil.id);
      const mandadosCargados = filtrarMandados(allMandates);
      setViajes(viajesCargados);
      setMandados(mandadosCargados);
      try {
        await Promise.all([
          offlineDb.guardarColeccionUsuario(usuario.id, 'historial_viajes', viajesCargados, filtro),
          offlineDb.guardarColeccionUsuario(usuario.id, 'historial_mandados', mandadosCargados, filtro),
        ]);
      } catch (cacheError) {
        console.error('Error guardando copia local del historial:', cacheError);
        setError('El historial se cargó, pero no se pudo guardar para consultarlo sin conexión.');
      }
    } catch (err) {
      console.error('Error cargando viajes:', err);
      const mensaje = err instanceof Error ? err.message : '';
      const falloDeRed = !navigator.onLine || /network|fetch|connection|timeout/i.test(mensaje);
      if (falloDeRed) {
        try {
          if (!await cargarCache()) {
            setError('Sin conexión. No hay historial guardado en este dispositivo.');
          }
        } catch (cacheError) {
          console.error('Error leyendo la copia local del historial:', cacheError);
          setError('No se pudo cargar el historial guardado en este dispositivo.');
        }
      } else {
        setError('Error al cargar viajes. Intenta de nuevo.');
      }
    } finally {
      setCargando(false);
    }
  }, [perfil, usuario, filtro]);

  useEffect(() => {
    cargarViajes();
  }, [cargarViajes]);

  if (cargando) return <Loading />;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Mis viajes" mostrarRetorno={true} />

      <div className="max-w-2xl mx-auto p-4 space-y-4">
        {/* Filtros */}
        <div className="flex gap-2 justify-center">
          <button
            onClick={() => setFiltro('todos')}
            className={`px-4 py-2 rounded font-semibold transition ${
              filtro === 'todos'
                ? 'bg-green-900 text-white'
                : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
            }`}
          >
            Todos ({viajes.length})
          </button>
          <button
            onClick={() => setFiltro('completados')}
            className={`px-4 py-2 rounded font-semibold transition ${
              filtro === 'completados'
                ? 'bg-green-900 text-white'
                : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
            }`}
          >
            Completados
          </button>
          <button
            onClick={() => setFiltro('cancelados')}
            className={`px-4 py-2 rounded font-semibold transition ${
              filtro === 'cancelados'
                ? 'bg-green-900 text-white'
                : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
            }`}
          >
            Cancelados
          </button>
        </div>

        {/* Lista de viajes */}
        {viajes.length === 0 ? (
          <EmptyState 
            titulo="Sin viajes"
            mensaje={`No hay viajes ${filtro === 'todos' ? '' : filtro}`}
            accionLabel="Pedir un viaje"
            hrefAccion="/pasajero/solicitar-viaje"
          />
        ) : (
          <div className="space-y-3">
            {viajes.map(viaje => (
              <div
                key={viaje.id}
                onClick={() => navigate(`/pasajero/viaje/${viaje.id}`)}
                className="bg-white p-4 rounded-lg shadow hover:shadow-lg cursor-pointer transition border-l-4 border-green-900"
              >
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <p className="font-bold text-gray-800">
                      📍 {viaje.origen_referencia}
                    </p>
                    <p className="text-sm text-gray-500 ml-6">
                      ➜ {viaje.destino_referencia}
                    </p>
                  </div>
                  <span className={`px-2 py-1 text-xs rounded font-semibold ${
                    viaje.estado === 'completado'
                      ? 'bg-green-100 text-green-800'
                      : 'bg-red-100 text-red-800'
                  }`}>
                    {viaje.estado.toUpperCase()}
                  </span>
                </div>

                <div className="flex justify-between items-center mt-3 pt-3 border-t border-gray-200">
                  <span className="text-xs text-gray-500">
                    {new Date(viaje.creado_en).toLocaleDateString('es-MX', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </span>
                  <span className="text-lg font-bold text-green-900">
                    ${viaje.tarifa_total.toFixed(2)}
                  </span>
                </div>

                {viaje.chofer_id && (
                  <div className="mt-3 pt-3 border-t border-gray-200 text-sm">
                    <p className="text-gray-600">
                      🚗 {viaje.distancia_km.toFixed(2)} km
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-green-900">Mis mandados</h2>
          {mandados.length === 0 ? (
            <EmptyState
              titulo="Sin mandados"
              mensaje={`No hay mandados ${filtro === 'todos' ? '' : filtro}.`}
              accionLabel="Pedir un mandado"
              hrefAccion="/pasajero/mandados"
            />
          ) : mandados.map(mandado => (
            <button
              type="button"
              key={mandado.id}
              onClick={() => navigate(`/mandado/${mandado.id}`)}
              className="w-full rounded-lg border-l-4 border-emerald-700 bg-white p-4 text-left shadow"
            >
              <span className="flex items-start justify-between gap-3">
                <span>
                  <span className="block font-bold text-gray-800">{mandado.descripcion}</span>
                  <span className="block text-sm text-gray-600">
                    Servicio {mandado.precio_mandado === null ? 'por confirmar' : `$${Number(mandado.precio_mandado).toFixed(2)}`}
                    {mandado.monto_mercancia_confirmado !== null
                      ? ` · mercancía ${Number(mandado.monto_mercancia_confirmado).toFixed(2)} (separada)`
                      : ''}
                  </span>
                </span>
                <span className="rounded bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-900">
                  {mandado.estado === 'entregado' && mandado.pago_mandado_estado === 'pagado'
                    ? 'Entregado y pagado'
                    : mandado.estado === 'entregado'
                      ? 'Entregado · sin pago'
                      : 'Cancelado'}
                </span>
              </span>
            </button>
          ))}
        </section>
      </div>

      {error && (
        <ErrorState 
          titulo="Error"
          mensaje={error}
          onReintentar={cargarViajes}
        />
      )}
    </div>
  );
};
