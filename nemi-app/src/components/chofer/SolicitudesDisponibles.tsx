import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { viajeService } from '../../services/viaje';
import { NavBar } from '../common/NavBar';
import { Loading, EmptyState } from '../common/States';
import type { SolicitudViaje } from '../../types/database';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocurrió un error inesperado';
}

export const SolicitudesDisponibles: React.FC = () => {
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const [solicitudes, setSolicitudes] = useState<SolicitudViaje[]>([]);
  const [precios, setPrecios] = useState<Record<string, string>>({});
  const [guardarComoHabitual, setGuardarComoHabitual] = useState<Record<string, boolean>>({});
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [ofertandoId, setOfertandoId] = useState<string | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);

  const cargarSolicitudes = useCallback(async () => {
    if (!perfil || !usuario) return;
    if (!navigator.onLine) {
      setError('Sin conexión: las ofertas requieren conexión en tiempo real.');
      setCargando(false);
      return;
    }

    try {
      setError(null);
      const disponibles = await viajeService.obtenerSolicitudesPendientes(perfil.region_id);
      setSolicitudes(disponibles);
    } catch (caught) {
      console.error('Error cargando solicitudes:', caught);
      setError(getErrorMessage(caught));
    } finally {
      setCargando(false);
    }
  }, [perfil, usuario]);

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    void cargarSolicitudes();
    const intervalId = window.setInterval(() => void cargarSolicitudes(), 5000);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, [cargarSolicitudes]);

  const handleProponerPrecio = async (solicitudId: string) => {
    if (!usuario || !online) {
      setError('Se requiere sesión y conexión para proponer un precio.');
      return;
    }
    const precio = Number(precios[solicitudId]);
    if (!Number.isFinite(precio) || precio <= 0) {
      setError('Ingresa un precio por plaza mayor que cero.');
      return;
    }

    setOfertandoId(solicitudId);
    setError(null);
    setMensaje(null);
    try {
      const { data: chofer, error: driverError } = await supabase
        .from('choferes')
        .select('id')
        .eq('perfil_id', usuario.id)
        .single();
      if (driverError) throw driverError;

      const { data: turno, error: shiftError } = await supabase
        .from('turnos_chofer')
        .select('id')
        .eq('chofer_id', chofer.id)
        .eq('estado', 'activo')
        .maybeSingle();
      if (shiftError) throw shiftError;
      if (!turno) throw new Error('No tienes un turno activo. Inicia turno antes de ofertar.');

      await viajeService.proponerPrecio(
        solicitudId,
        turno.id,
        precio,
        guardarComoHabitual[solicitudId] ?? false,
      );
      setSolicitudes(current => current.filter(solicitud => solicitud.id !== solicitudId));
      setMensaje('Oferta enviada al pasajero. El viaje solo se crea cuando confirme.');
    } catch (caught) {
      console.error('Error proponiendo precio:', caught);
      setError(getErrorMessage(caught));
    } finally {
      setOfertandoId(null);
    }
  };

  if (cargando) return <Loading />;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Solicitudes disponibles" mostrarRetorno={true} />
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          La tarifa la propones por plaza. No se aplica comisión ni precio automático; el pasajero confirma antes de crear el viaje.
        </p>
        {error && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
        {mensaje && <p role="status" className="rounded-lg bg-green-50 p-3 text-green-900">{mensaje}</p>}
        {!online && (
          <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-900">
            Sin conexión: no puedes enviar ofertas.
          </p>
        )}

        {solicitudes.length === 0 ? (
          <EmptyState titulo="Sin solicitudes" mensaje="No hay solicitudes disponibles en tu región en este momento." />
        ) : (
          <div className="space-y-3">
            {solicitudes.map(solicitud => (
              <article key={solicitud.id} className="space-y-4 rounded-lg border-l-4 border-amber-500 bg-white p-4 shadow-md">
                <h3 className="font-bold text-lg text-gray-800">Nueva solicitud</h3>
                <div className="space-y-2">
                  <div>
                    <p className="text-sm text-gray-500">Origen</p>
                    <p className="font-semibold text-gray-800">{solicitud.origen_referencia}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Destino</p>
                    <p className="font-semibold text-gray-800">{solicitud.destino_referencia}</p>
                  </div>
                  <p className="text-sm text-gray-700">
                    {solicitud.plazas_ocupadas ?? 0} plazas ocupadas · {solicitud.bebes_sin_plaza} bebés sin plaza
                  </p>
                  <p className="text-sm text-gray-700">
                    Distancia estimada: {Number(solicitud.distancia_estimada).toFixed(1)} km
                  </p>
                </div>

                <div className="space-y-3 border-t border-gray-200 pt-3">
                  <label className="block text-sm font-medium text-gray-700">
                    Tu precio por pasajero (MXN)
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={precios[solicitud.id] ?? ''}
                      onChange={event => setPrecios(current => ({ ...current, [solicitud.id]: event.target.value }))}
                      className="mt-1 w-full rounded border border-gray-300 p-2"
                      disabled={!online || ofertandoId === solicitud.id}
                    />
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={guardarComoHabitual[solicitud.id] ?? false}
                      onChange={event => setGuardarComoHabitual(current => ({
                        ...current,
                        [solicitud.id]: event.target.checked,
                      }))}
                      disabled={!online || ofertandoId === solicitud.id}
                    />
                    Guardar este precio como habitual para esta ruta y vehículo
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleProponerPrecio(solicitud.id)}
                    disabled={!online || ofertandoId === solicitud.id}
                    className="w-full rounded-lg bg-green-900 py-3 font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {ofertandoId === solicitud.id ? 'Enviando oferta...' : 'Proponer precio por plaza'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
