import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../hooks';
import { supabase } from '../../config/supabase';
import { offlineDb } from '../../services/offline/database';
import { mensajeErrorSencillo } from '../../utils/userFacingError';
import { viajeService } from '../../services/viaje';
import { useViajeStore, useAuthStore } from '../../stores';
import type { SolicitudViaje, Viaje, Zona } from '../../types/database';
import { LugaresGuardados, useLugaresGuardados } from '../common/LugaresGuardados';
import MapPinSelector from '../common/MapPinSelector';

interface PuntoMapa {
  lat: number;
  lng: number;
  referencia: string;
}

function getErrorMessage(error: unknown): string {
  return mensajeErrorSencillo(
    error,
    'No se pudo completar la solicitud. Revisa los datos e inténtalo de nuevo.',
  );
}

function isNetworkFailure(error: unknown): boolean {
  return typeof navigator !== 'undefined' && !navigator.onLine
    || /network|fetch|connection|timeout/i.test(getErrorMessage(error));
}

export const SolicitarViaje: React.FC = () => {
  const { usuario } = useAuth();
  const regionId = useAuthStore(state => state.regionId);
  const lugaresGuardados = useLugaresGuardados(Boolean(usuario && regionId), usuario?.id);
  const setViajeActivo = useViajeStore(state => state.setViajeActivo);
  const [zonas, setZonas] = useState<Zona[]>([]);
  const [maxPasajeros, setMaxPasajeros] = useState<number | null>(null);
  const [centroRegional, setCentroRegional] = useState<{ lat: number; lng: number } | null>(null);
  const [zonaOrigenId, setZonaOrigenId] = useState('');
  const [zonaDestinoId, setZonaDestinoId] = useState('');
  const [origen, setOrigen] = useState<PuntoMapa | null>(null);
  const [destino, setDestino] = useState<PuntoMapa | null>(null);
  const [plazasOcupadas, setPlazasOcupadas] = useState(1);
  const [bebesSinPlaza, setBebesSinPlaza] = useState(0);
  const [nombreZonaPropuesta, setNombreZonaPropuesta] = useState('');
  const [solicitud, setSolicitud] = useState<SolicitudViaje | null>(null);
  const [viajeConfirmado, setViajeConfirmado] = useState<Viaje | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [solicitudPendiente, setSolicitudPendiente] = useState(false);

  const cargarCatalogo = useCallback(async () => {
    if (!regionId) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError('Sin conexión. Al volver la señal se cargarán las zonas para pedir el viaje.');
      return;
    }
    try {
      setError(null);
      const [
        { data: config, error: configError },
        { data: region, error: regionError },
        zonasRegion,
      ] = await Promise.all([
        supabase
          .from('configuracion_regional')
          .select('max_pasajeros_cobrables')
          .eq('region_id', regionId)
          .single(),
        supabase
          .from('regiones')
          .select('lat_centro, lng_centro')
          .eq('id', regionId)
          .eq('activo', true)
          .single(),
        viajeService.obtenerZonas(regionId),
      ]);
      if (configError) throw configError;
      if (regionError) throw regionError;
      if (!config?.max_pasajeros_cobrables) {
        throw new Error('La región no tiene un límite de plazas configurado');
      }
      const center = { lat: Number(region?.lat_centro), lng: Number(region?.lng_centro) };
      if (!Number.isFinite(center.lat) || !Number.isFinite(center.lng)) {
        throw new Error('La región no tiene un centro de mapa válido.');
      }
      setCentroRegional(center);
      setOrigen(current => current ?? { ...center, referencia: '' });
      setDestino(current => current ?? { ...center, referencia: '' });
      setMaxPasajeros(config.max_pasajeros_cobrables);
      setZonas(zonasRegion);
      setZonaOrigenId(current => current || zonasRegion[0]?.id || '');
      setZonaDestinoId(current => current || zonasRegion[1]?.id || zonasRegion[0]?.id || '');
    } catch (caught) {
      setError(getErrorMessage(caught));
    }
  }, [regionId]);

  useEffect(() => {
    void cargarCatalogo();
  }, [cargarCatalogo]);

  useEffect(() => {
    const recargarCatalogo = () => void cargarCatalogo();
    window.addEventListener('online', recargarCatalogo);
    return () => window.removeEventListener('online', recargarCatalogo);
  }, [cargarCatalogo]);

  useEffect(() => {
    if (!solicitud || solicitud.estado !== 'pendiente' || !navigator.onLine) return;
    let active = true;
    const refresh = async () => {
      try {
        const latest = await viajeService.obtenerSolicitud(solicitud.id);
        if (active && latest) setSolicitud(latest);
      } catch (caught) {
        if (active) setError(getErrorMessage(caught));
      }
    };
    const intervalId = window.setInterval(() => void refresh(), 5000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [solicitud]);

  useEffect(() => {
    if (!usuario || !solicitudPendiente) return;
    let active = true;
    const revisarCola = async () => {
      try {
        const operaciones = await offlineDb.obtenerOperaciones(usuario.id);
        const operacion = operaciones.find(item => item.idempotency_key === idempotencyKey);
        if (!active || !operacion) return;
        if (operacion.estado === 'confirmado') {
          setSolicitudPendiente(false);
          setIdempotencyKey(crypto.randomUUID());
          setMensaje('Solicitud enviada. Ya puedes pedir otro viaje.');
        } else if (operacion.estado === 'error_definitivo') {
          setSolicitudPendiente(false);
          setIdempotencyKey(crypto.randomUUID());
          setError(`No se pudo enviar la solicitud: ${operacion.error ?? 'intenta de nuevo.'}`);
        }
      } catch (caught) {
        if (active) setError(getErrorMessage(caught));
      }
    };
    window.addEventListener('nemi:offline-queue-change', revisarCola);
    window.addEventListener('online', revisarCola);
    void revisarCola();
    return () => {
      active = false;
      window.removeEventListener('nemi:offline-queue-change', revisarCola);
      window.removeEventListener('online', revisarCola);
    };
  }, [usuario, idempotencyKey, solicitudPendiente]);

  const handleSolicitar = async () => {
    if (cargando || solicitudPendiente) return;
    if (!usuario || !regionId) {
      setError('Debes iniciar sesión y tener una región asignada');
      return;
    }
    if (!zonaOrigenId || !zonaDestinoId) {
      setError('Selecciona las zonas de origen y destino');
      return;
    }
    if (!origen || !destino) {
      setError('No se pudo cargar el centro del mapa de tu región.');
      return;
    }
    if (!origen.referencia.trim() || !destino.referencia.trim()) {
      setError('Las referencias locales son obligatorias');
      return;
    }
    if (!maxPasajeros || !Number.isInteger(plazasOcupadas) || plazasOcupadas < 1 || plazasOcupadas > maxPasajeros) {
      setError(`Las plazas ocupadas deben ser un número entre 1 y ${maxPasajeros ?? 'el límite regional'}`);
      return;
    }
    if (!Number.isInteger(bebesSinPlaza) || bebesSinPlaza < 0) {
      setError('El número de bebés sin plaza debe ser cero o mayor');
      return;
    }

    setCargando(true);
    setError(null);
    setMensaje(null);

    const input = {
      regionId,
      zonaOrigenId,
      zonaDestinoId,
      origen,
      destino,
      plazasOcupadas,
      bebesSinPlaza,
      idempotencyKey,
    };
    const encolarSolicitud = () => offlineDb.agregarACola({
      usuarioId: usuario.id,
      tipo: 'crear',
      tabla: 'rpc:crear_solicitud_viaje',
      datos: {
        regionId,
        zonaOrigenId,
        zonaDestinoId,
        origen,
        destino,
        plazasOcupadas,
        bebesSinPlaza,
      },
      idempotencyKey,
    });

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const queued = await encolarSolicitud();
        if (queued.estado === 'confirmado') {
          setIdempotencyKey(crypto.randomUUID());
          setMensaje('Solicitud enviada. Ya puedes pedir otro viaje.');
        } else if (queued.estado === 'error_definitivo') {
          setIdempotencyKey(crypto.randomUUID());
          setError(`No se pudo enviar la solicitud: ${queued.error ?? 'intenta de nuevo.'}`);
        } else {
          setSolicitudPendiente(true);
          setMensaje('Pendiente de enviar. Se enviará automáticamente cuando vuelva la señal.');
        }
      } else {
        try {
          const created = await viajeService.crearSolicitud(input);
          setSolicitud(created);
          setViajeConfirmado(null);
          setViajeActivo(created);
          setIdempotencyKey(crypto.randomUUID());
          setMensaje('Solicitud creada. El chofer propone el precio por plaza y tú confirmas el total antes de crear el viaje.');
        } catch (caught) {
          if (!isNetworkFailure(caught)) throw caught;
          const queued = await encolarSolicitud();
          if (queued.estado === 'confirmado') {
            setIdempotencyKey(crypto.randomUUID());
            setMensaje('Solicitud enviada. Ya puedes pedir otro viaje.');
          } else if (queued.estado === 'error_definitivo') {
            setIdempotencyKey(crypto.randomUUID());
            setError(`No se pudo enviar la solicitud: ${queued.error ?? 'intenta de nuevo.'}`);
          } else {
            setSolicitudPendiente(true);
            setMensaje('Pendiente de enviar. Se enviará automáticamente cuando vuelva la señal.');
          }
        }
      }
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setCargando(false);
    }
  };

  const handleConfirmarOferta = async () => {
    if (!solicitud) return;
    setCargando(true);
    setError(null);
    try {
      const trip = await viajeService.confirmarOferta(solicitud.id);
      setViajeConfirmado(trip);
      setViajeActivo(trip);
      setSolicitud(current => current ? { ...current, estado: 'aceptada' } : current);
      setMensaje('Oferta confirmada. El precio acordado quedó guardado en el viaje.');
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setCargando(false);
    }
  };

  const handleRechazarOferta = async () => {
    if (!solicitud) return;
    setCargando(true);
    setError(null);
    try {
      await viajeService.rechazarOferta(solicitud.id);
      setSolicitud(current => current ? { ...current, estado: 'rechazada' } : current);
      setMensaje('Oferta rechazada. Puedes crear una nueva solicitud cuando estés listo.');
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setCargando(false);
    }
  };

  const handleProponerZona = async () => {
    if (!regionId || nombreZonaPropuesta.trim().length < 2) {
      setError('Escribe un nombre de zona de al menos dos caracteres');
      return;
    }
    setCargando(true);
    setError(null);
    try {
      const matches = await viajeService.buscarCoincidenciasZona(regionId, nombreZonaPropuesta);
      if (matches.length) {
        setMensaje(`Ya existe una zona coincidente: ${matches.map(match => match.nombre).join(', ')}`);
        return;
      }
      await viajeService.crearPropuestaZona(regionId, nombreZonaPropuesta);
      setNombreZonaPropuesta('');
      setMensaje('Propuesta enviada para revisión de soporte regional.');
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setCargando(false);
    }
  };

  const zonaNombre = (id: string | null) => zonas.find(zona => zona.id === id)?.nombre ?? 'Sin zona';
  const puedeSolicitar = (!solicitud || solicitud.estado === 'rechazada' || solicitud.estado === 'cancelada')
    && !solicitudPendiente;

  return (
    <div className="p-4 space-y-6 pb-24">
      <div>
        <h2 className="text-2xl font-bold text-green-900 mb-2">Solicitar viaje</h2>
        <p className="text-sm text-gray-600">
          El precio es por plaza y lo propone el chofer. El total se calcula con tus plazas ocupadas; los bebés sin plaza no se cobran. Confirmas el total antes de crear el viaje.
        </p>
        <a
          href="/pasajero/mandados"
          className="mt-3 rounded-lg border border-green-800 px-4 py-2 font-semibold text-green-900"
        >
          Solicitar un mandado
        </a>
      </div>

      {zonas.length > 0 && (
        <section className="grid gap-4 rounded-lg bg-white p-4 shadow-sm sm:grid-cols-2">
          <label className="text-sm font-medium text-gray-700">
            Zona de origen
            <select
              value={zonaOrigenId}
              onChange={event => setZonaOrigenId(event.target.value)}
              className="mt-1 w-full rounded border border-gray-300 p-2"
              disabled={!puedeSolicitar}
            >
              {zonas.map(zona => <option key={zona.id} value={zona.id}>{zona.nombre}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium text-gray-700">
            Zona de destino
            <select
              value={zonaDestinoId}
              onChange={event => setZonaDestinoId(event.target.value)}
              className="mt-1 w-full rounded border border-gray-300 p-2"
              disabled={!puedeSolicitar}
            >
              <option value="">Sin zona específica</option>
              {zonas.map(zona => <option key={zona.id} value={zona.id}>{zona.nombre}</option>)}
            </select>
          </label>
        </section>
      )}

      {centroRegional && origen && destino ? (
        <>
          {usuario && regionId && (
            <>
              <LugaresGuardados
                titulo="Punto de partida"
                lugares={lugaresGuardados.lugares}
                cargando={lugaresGuardados.cargando}
                regionId={regionId}
                zonaId={zonaOrigenId}
                zonas={zonas}
                punto={origen}
                disabled={!puedeSolicitar}
                onGuardar={lugaresGuardados.guardar}
                onSeleccionar={lugar => {
                  if (lugar.region_id !== regionId) return;
                  setOrigen({
                    lat: lugar.lat,
                    lng: lugar.lng,
                    referencia: lugar.referencia_local,
                  });
                  if (lugar.zona_id) setZonaOrigenId(lugar.zona_id);
                }}
              />
              <LugaresGuardados
                titulo="Destino"
                lugares={lugaresGuardados.lugares}
                cargando={lugaresGuardados.cargando}
                regionId={regionId}
                zonaId={zonaDestinoId}
                zonas={zonas}
                punto={destino}
                disabled={!puedeSolicitar}
                onGuardar={lugaresGuardados.guardar}
                onSeleccionar={lugar => {
                  if (lugar.region_id !== regionId) return;
                  setDestino({
                    lat: lugar.lat,
                    lng: lugar.lng,
                    referencia: lugar.referencia_local,
                  });
                  if (lugar.zona_id) setZonaDestinoId(lugar.zona_id);
                }}
              />
            </>
          )}
          <MapPinSelector
            titulo="Punto de partida"
            lat={origen.lat}
            lng={origen.lng}
            referencia={origen.referencia}
            onReferenciaChange={referencia => setOrigen(current => current ? { ...current, referencia } : current)}
            onUbicacionSeleccionada={(lat, lng) => setOrigen(current => current ? { ...current, lat, lng } : current)}
          />

          <MapPinSelector
            titulo="Destino"
            lat={destino.lat}
            lng={destino.lng}
            referencia={destino.referencia}
            onReferenciaChange={referencia => setDestino(current => current ? { ...current, referencia } : current)}
            onUbicacionSeleccionada={(lat, lng) => setDestino(current => current ? { ...current, lat, lng } : current)}
          />
        </>
      ) : (
        <p role="status" className="rounded border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
         {navigator.onLine
           ? 'Cargando el centro del mapa de tu región...'
           : 'Sin señal. Se cargará el mapa cuando vuelva la conexión.'}
        </p>
      )}

      <section className="grid gap-4 rounded-lg bg-white p-4 shadow-sm sm:grid-cols-2">
        <label className="text-sm font-medium text-gray-700">
          Plazas ocupadas (máximo regional: {maxPasajeros ?? 'cargando'})
          <input
            type="number"
            min={1}
            max={maxPasajeros ?? undefined}
            step={1}
            value={plazasOcupadas}
            onChange={event => setPlazasOcupadas(Number(event.target.value))}
            className="mt-1 w-full rounded border border-gray-300 p-2"
            disabled={!puedeSolicitar}
          />
        </label>
        <label className="text-sm font-medium text-gray-700">
          Bebés sin plaza (no se cobran)
          <input
            type="number"
            min={0}
            step={1}
            value={bebesSinPlaza}
            onChange={event => setBebesSinPlaza(Number(event.target.value))}
            className="mt-1 w-full rounded border border-gray-300 p-2"
            disabled={!puedeSolicitar}
          />
        </label>
      </section>

      {zonas.length === 0 && (
        <section className="rounded-lg border border-amber-300 bg-amber-50 p-4">
          <p className="mb-3 text-sm text-amber-900">No hay zonas disponibles en tu región. Puedes proponer una para revisión.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={nombreZonaPropuesta}
              onChange={event => setNombreZonaPropuesta(event.target.value)}
              placeholder="Nombre de la zona"
              className="min-w-0 flex-1 rounded border border-amber-400 p-2"
            />
            <button type="button" onClick={() => void handleProponerZona()} disabled={cargando} className="rounded bg-amber-800 px-4 py-2 font-semibold text-white disabled:opacity-50">
              Proponer zona
            </button>
          </div>
        </section>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">
          <p>{error}</p>
          {error.startsWith('No hay choferes en línea') && (
            <button
              type="button"
              onClick={() => void handleSolicitar()}
              disabled={cargando || solicitudPendiente}
              className="mt-4 min-h-14 w-full rounded-lg bg-green-800 px-5 text-lg font-bold text-white hover:bg-green-900 disabled:opacity-50"
            >
              Volver a intentar
            </button>
          )}
        </div>
      )}
      {lugaresGuardados.error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">
          No se pudieron cargar tus lugares guardados: {lugaresGuardados.error}
        </div>
      )}
      {lugaresGuardados.avisoOffline && (
        <p role="status" className="rounded-lg bg-amber-50 p-4 text-amber-900">
          {lugaresGuardados.avisoOffline}
        </p>
      )}
      {mensaje && <p role="status" className="rounded-lg bg-green-50 p-4 text-green-800">{mensaje}</p>}

      {solicitud && (
        <section className="space-y-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-blue-950">
          <h3 className="font-bold">Estado: {solicitud.estado}</h3>
          <p>{zonaNombre(solicitud.zona_origen_id)} → {zonaNombre(solicitud.zona_destino_id)}</p>
          <p>{solicitud.plazas_ocupadas ?? 0} plazas ocupadas; {solicitud.bebes_sin_plaza} bebés sin plaza</p>
          {solicitud.estado === 'ofertada' && solicitud.precio_por_pasajero_propuesto !== null && (
            <div className="space-y-4 rounded-lg border-2 border-blue-300 bg-white p-4">
              <h4 className="text-xl font-bold">Revisa el precio antes de confirmar</h4>
              <dl className="grid gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-sm font-medium text-gray-700">Precio por plaza</dt>
                  <dd className="text-2xl font-extrabold">
                    ${Number(solicitud.precio_por_pasajero_propuesto).toFixed(2)} MXN
                  </dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-gray-700">Plazas ocupadas</dt>
                  <dd className="text-2xl font-extrabold">{solicitud.plazas_ocupadas ?? plazasOcupadas}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-gray-700">Bebés sin plaza</dt>
                  <dd className="text-xl font-bold">{solicitud.bebes_sin_plaza} · no se cobran</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-gray-700">Total del viaje</dt>
                  <dd className="text-2xl font-extrabold">
                    {solicitud.tarifa_estimada === null
                      ? 'Por confirmar'
                      : `$${Number(solicitud.tarifa_estimada).toFixed(2)} MXN`}
                  </dd>
                </div>
              </dl>
              <p className="text-lg font-bold">Pagas en efectivo al chofer.</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button type="button" onClick={() => void handleConfirmarOferta()} disabled={cargando} className="rounded bg-green-800 px-4 py-2 font-semibold text-white disabled:opacity-50">
                  Confirmar oferta
                </button>
                <button type="button" onClick={() => void handleRechazarOferta()} disabled={cargando} className="rounded border border-blue-900 px-4 py-2 font-semibold text-blue-900 disabled:opacity-50">
                  Rechazar oferta
                </button>
              </div>
            </div>
          )}
          {viajeConfirmado && (
            <p className="font-semibold">
              Precio guardado: ${Number(viajeConfirmado.total_acordado ?? viajeConfirmado.tarifa_total).toFixed(2)} MXN
              ({Number(viajeConfirmado.plazas_ocupadas ?? 0)} plazas).
            </p>
          )}
        </section>
      )}

      <section
        aria-label="Resumen de precio y pago"
        className="space-y-3 rounded-lg border-2 border-green-300 bg-green-50 p-4 text-green-950"
      >
        <h3 className="text-xl font-bold">Resumen antes de solicitar</h3>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-sm font-medium">Precio por plaza</dt>
            <dd className="text-2xl font-extrabold">
              {solicitud?.precio_por_pasajero_propuesto == null
                ? 'Lo propone el chofer'
                : `$${Number(solicitud.precio_por_pasajero_propuesto).toFixed(2)} MXN`}
            </dd>
          </div>
          <div>
            <dt className="text-sm font-medium">Plazas ocupadas</dt>
            <dd className="text-2xl font-extrabold">{plazasOcupadas}</dd>
          </div>
          <div>
            <dt className="text-sm font-medium">Bebés sin plaza</dt>
            <dd className="text-xl font-bold">{bebesSinPlaza} · no se cobran</dd>
          </div>
          <div>
            <dt className="text-sm font-medium">Total del viaje</dt>
            <dd className="text-2xl font-extrabold">
              {solicitud?.tarifa_estimada == null
                ? 'Por definir'
                : `$${Number(solicitud.tarifa_estimada).toFixed(2)} MXN`}
            </dd>
          </div>
        </dl>
        <p className="text-lg font-bold">Pagas en efectivo al chofer.</p>
        <p>
          El chofer propone el precio; verás el total calculado y podrás aceptarlo o rechazarlo antes de crear el viaje.
        </p>
      </section>

      {(puedeSolicitar || solicitudPendiente) && (
        <button
          type="button"
          onClick={() => void handleSolicitar()}
          disabled={cargando || solicitudPendiente || !usuario || !regionId || !maxPasajeros || !centroRegional || zonas.length === 0}
          className="w-full rounded-lg bg-green-700 py-3 font-semibold text-white hover:bg-green-800 disabled:opacity-50"
        >
          {cargando ? 'Procesando...' : solicitudPendiente ? 'Pendiente de enviar' : solicitud ? 'Solicitar otro viaje' : 'Solicitar viaje'}
        </button>
      )}
    </div>
  );
};
