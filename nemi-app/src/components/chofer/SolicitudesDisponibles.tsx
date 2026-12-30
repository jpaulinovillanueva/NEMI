import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { viajeService } from '../../services/viaje';
import { notificationService } from '../../services/notifications/notification';
import { comisionService, type ResumenComision } from '../../services/comision';
import { mensajeErrorSencillo } from '../../utils/userFacingError';
import { NavBar } from '../common/NavBar';
import { Loading, EmptyState } from '../common/States';
import type { SolicitudViaje } from '../../types/database';
import type { RangoPrecio } from '../../services/viaje';

interface RangoSolicitud {
  rango: RangoPrecio | null;
  error: string | null;
}

function formatoPrecio(amount: number): string {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(amount);
}

function mensajeCuota(resumen: ResumenComision): string {
  if (!resumen.configuracion_disponible) {
    return 'No hay una regla de comisión configurada para esta región; no se cobra ninguna cuota.';
  }
  const cuota = formatoPrecio(resumen.cuota_viaje);
  if (!resumen.cobro_habilitado) {
    return `Cuota Nemi de este viaje: ${cuota}; se muestra como simulación porque el cobro real está apagado.`;
  }
  if (resumen.simulacion_activa) {
    return `Cuota Nemi de este viaje: ${cuota} (simulada y gratis durante el lanzamiento).`;
  }
  return `Cuota Nemi de este viaje: ${cuota}; se acumula a tu saldo.`;
}

function getErrorMessage(error: unknown): string {
  return mensajeErrorSencillo(
    error,
    'No se pudieron cargar las solicitudes. Revisa tu conexión e inténtalo de nuevo.',
  );
}

export const SolicitudesDisponibles: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const [solicitudes, setSolicitudes] = useState<SolicitudViaje[]>([]);
  const [precios, setPrecios] = useState<Record<string, string>>({});
  const [rangos, setRangos] = useState<Record<string, RangoSolicitud>>({});
  const [tipoVehiculoActivo, setTipoVehiculoActivo] = useState<string | null>(null);
  const [choferId, setChoferId] = useState<string | null>(null);
  const [turnoActivoId, setTurnoActivoId] = useState<string | null>(null);
  const [resumenComision, setResumenComision] = useState<ResumenComision | null>(null);
  const [guardarComoHabitual, setGuardarComoHabitual] = useState<Record<string, boolean>>({});
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [ofertandoId, setOfertandoId] = useState<string | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const solicitudesConocidas = useRef<{ perfilId: string; ids: Set<string> } | null>(null);

  const cargarSolicitudes = useCallback(async () => {
    if (!perfil || perfil.tipo_usuario !== 'chofer' || !usuario) return;
    if (!navigator.onLine) {
      setError('No hay señal. Revisa tu conexión para ver solicitudes y enviar ofertas.');
      setCargando(false);
      return;
    }

    try {
      setError(null);
      setResumenComision(await comisionService.obtenerResumen());
      const disponibles = await viajeService.obtenerSolicitudesPendientes(perfil.region_id);
      setSolicitudes(disponibles);

      if (disponibles.length === 0) {
        const conocidas = solicitudesConocidas.current;
        if (!conocidas || conocidas.perfilId !== perfil.id) {
          solicitudesConocidas.current = { perfilId: perfil.id, ids: new Set() };
        }
        setRangos({});
        setTipoVehiculoActivo(null);
        setChoferId(null);
        setTurnoActivoId(null);
        return;
      }

      const conocidas = solicitudesConocidas.current;
      const idsConocidos = conocidas?.perfilId === perfil.id ? conocidas.ids : new Set<string>();
      const solicitudesNuevas = conocidas?.perfilId === perfil.id
        ? disponibles.filter(solicitud => !idsConocidos.has(solicitud.id))
        : [];
      for (const solicitud of disponibles) idsConocidos.add(solicitud.id);
      solicitudesConocidas.current = { perfilId: perfil.id, ids: idsConocidos };

      const { data: chofer, error: driverError } = await supabase
        .from('choferes')
        .select('id')
        .eq('perfil_id', usuario.id)
        .maybeSingle();
      if (driverError) throw driverError;
      if (!chofer) throw new Error('No hay un perfil de chofer vinculado a esta cuenta.');
      setChoferId(chofer.id);

      const { data: turno, error: shiftError } = await supabase
        .from('turnos_chofer')
        .select('id, vehiculo_id')
        .eq('chofer_id', chofer.id)
        .eq('estado', 'activo')
        .maybeSingle();
      if (shiftError) throw shiftError;
      if (!turno) {
        setTipoVehiculoActivo(null);
        setTurnoActivoId(null);
        setRangos({});
        return;
      }
      setTurnoActivoId(turno.id);

      const { data: vehiculo, error: vehicleError } = await supabase
        .from('vehiculos')
        .select('tipo')
        .eq('id', turno.vehiculo_id)
        .single();
      if (vehicleError) throw vehicleError;
      if (!vehiculo?.tipo) throw new Error('No se pudo identificar el vehículo de tu turno activo.');
      setTipoVehiculoActivo(vehiculo.tipo);

      for (const solicitud of solicitudesNuevas) {
        try {
          notificationService.registrarAvisoLocal(perfil.id, 'chofer', 'nueva_solicitud', solicitud.id);
        } catch (caught) {
          console.warn('No se pudo mostrar el aviso de viaje nuevo:', caught);
        }
      }

      const results = await Promise.all(disponibles.map(async solicitud => {
        if (!solicitud.zona_origen_id) {
          return [solicitud.id, { rango: null, error: 'Esta solicitud no tiene una zona de origen.' }] as const;
        }
        try {
          const rango = await viajeService.obtenerRangoPrecio(
            solicitud.zona_origen_id,
            solicitud.zona_destino_id,
            vehiculo.tipo,
          );
          return [solicitud.id, { rango, error: null }] as const;
        } catch (caught) {
          console.error('Error cargando rango de precio:', caught);
          return [solicitud.id, { rango: null, error: getErrorMessage(caught) }] as const;
        }
      }));
      const rangosPorId = Object.fromEntries(results);
      setRangos(rangosPorId);
      setPrecios(current => {
        const next = { ...current };
        for (const [solicitudId, result] of results) {
          if (!(solicitudId in next) && result.rango?.mediana !== null && result.rango?.mediana !== undefined) {
            next[solicitudId] = result.rango.mediana.toFixed(2);
          }
        }
        return next;
      });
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
    if (!usuario) {
      setError('Tu sesión venció. Inicia sesión de nuevo para proponer un precio.');
      return;
    }
    if (!online) {
      setError('No hay señal. Revisa tu conexión para enviar la oferta.');
      return;
    }
    if (!choferId) {
      setError(mensajeErrorSencillo(new Error('No hay un perfil de chofer vinculado a esta cuenta.')));
      return;
    }
    if (!turnoActivoId) {
      setError('No tienes un turno activo. Inicia turno antes de ofertar.');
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
      await viajeService.proponerPrecio(
        solicitudId,
        turnoActivoId,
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
        <button
          type="button"
          onClick={() => navigate('/chofer/mandados-disponibles')}
          className="w-full rounded-lg border border-green-900 bg-white py-3 font-semibold text-green-900"
        >
          Ver mandados disponibles
        </button>
        <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          El precio lo propones por plaza y tú puedes cambiar la sugerencia. El pasajero confirma el total antes de crear el viaje; la cuota Nemi no se suma a su tarifa.
        </p>
        {resumenComision && (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            {mensajeCuota(resumenComision)}
          </p>
        )}
        {error && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
        {mensaje && <p role="status" className="rounded-lg bg-green-50 p-3 text-green-900">{mensaje}</p>}
        {!online && (
          <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-900">
            No hay señal. Revisa tu conexión para enviar ofertas.
          </p>
        )}

        {solicitudes.length === 0 ? (
          <EmptyState titulo="Sin solicitudes" mensaje="No hay solicitudes disponibles en tu región en este momento." />
        ) : (
          <div className="space-y-3">
            {solicitudes.map(solicitud => {
              const resultadoRango = rangos[solicitud.id];
              const rango = resultadoRango?.rango;
              const precioPorPlaza = Number(precios[solicitud.id]);
              const tienePrecioValido = Number.isFinite(precioPorPlaza) && precioPorPlaza > 0;
              const totalPropuesto = tienePrecioValido
                ? formatoPrecio(precioPorPlaza * (solicitud.plazas_ocupadas ?? 0))
                : null;
              return (
                <article key={solicitud.id} className="space-y-4 rounded-lg border-l-4 border-amber-500 bg-white p-4 shadow-md">
                <h3 className="font-bold text-lg text-gray-800">Nueva solicitud</h3>
                <section aria-label="Ruta y plazas de la solicitud" className="space-y-3 rounded-xl bg-amber-50 p-4">
                  <div>
                    <p className="text-sm font-semibold text-gray-600">Punto de recogida</p>
                    <p className="text-xl font-bold text-gray-950">{solicitud.origen_referencia}</p>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-600">Destino</p>
                    <p className="text-xl font-bold text-gray-950">{solicitud.destino_referencia}</p>
                  </div>
                  <p className="text-lg font-bold text-gray-900">
                    {solicitud.plazas_ocupadas ?? 0} plazas ocupadas · {solicitud.bebes_sin_plaza}{' '}
                    {solicitud.bebes_sin_plaza === 1 ? 'bebé' : 'bebés'} sin plaza (no se cobran)
                  </p>
                  <p className="text-sm text-gray-700">
                    Distancia estimada: {Number(solicitud.distancia_estimada).toFixed(1)} km
                  </p>
                </section>

                <div className="rounded bg-blue-50 p-3 text-sm text-blue-900">
                  {!tipoVehiculoActivo
                    ? 'Inicia un turno con un vehículo seleccionado para consultar el precio habitual de la ruta.'
                    : !solicitud.zona_origen_id
                      ? 'Ruta nueva: propón el precio que ya se cobra en la zona. Nemi está aprendiendo esta ruta.'
                      : !resultadoRango
                        ? 'Consultando el precio habitual de esta ruta...'
                        : resultadoRango.error
                          ? `No se pudo consultar la sugerencia: ${resultadoRango.error}`
                          : rango && rango.mediana !== null
                            ? `Precio habitual de esta ruta: ${formatoPrecio(rango.mediana)} por plaza (mediana de ${rango.cantidad_observaciones} viajes pagados; rango ${formatoPrecio(rango.minimo ?? 0)}-${formatoPrecio(rango.maximo ?? 0)}). Es una sugerencia, no un precio obligatorio.`
                            : `Ruta nueva: propón el precio que ya se cobra en la zona. Nemi está aprendiendo esta ruta (${rango?.cantidad_observaciones ?? 0} de 10 viajes pagados).`}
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
                  <section aria-label="Total y pago de la solicitud" className="space-y-3 rounded-xl border-2 border-green-300 bg-green-50 p-4">
                    <h4 className="text-lg font-bold text-green-950">Antes de enviar tu oferta</h4>
                    <dl className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <dt className="text-sm font-medium text-gray-700">Precio por plaza</dt>
                        <dd className="text-2xl font-extrabold text-gray-950">
                          {tienePrecioValido ? formatoPrecio(precioPorPlaza) : 'Escribe el precio'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-sm font-medium text-gray-700">Total propuesto</dt>
                        <dd className="text-2xl font-extrabold text-gray-950">
                          {totalPropuesto ?? 'Se calcula al ingresar el precio'}
                        </dd>
                      </div>
                    </dl>
                    <p className="text-lg font-bold text-green-950">El pasajero paga en efectivo al chofer.</p>
                  </section>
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
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
