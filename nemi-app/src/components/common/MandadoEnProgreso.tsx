import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { offlineDb } from '../../services/offline/database';
import { mensajeErrorSencillo } from '../../utils/userFacingError';
import { viajeService } from '../../services/viaje';
import {
  mandadoService,
  type CalificacionMandado,
  type ReferenciaClienteMandado,
} from '../../services/mandado';
import { notificationService } from '../../services/notifications/notification';
import { comisionService, type ResumenComision } from '../../services/comision';
import { LugaresGuardados, useLugaresGuardados } from './LugaresGuardados';
import type {
  ComercioMandado,
  ConfiguracionMandados,
  Mandado,
  MandadoDisponible,
  TipoMandado,
  Zona,
} from '../../types/database';
import { NavBar } from './NavBar';
import { EmptyState, Loading } from './States';
import MapPinSelector from './MapPinSelector';

interface MandadoEnProgresoProps {
  modo?: 'solicitar' | 'disponibles' | 'detalle';
}

interface PuntoMapa {
  lat: number;
  lng: number;
  referencia: string;
}

interface ContactoMandado {
  nombre: string;
  telefono: string;
}

function getErrorMessage(error: unknown): string {
  return mensajeErrorSencillo(
    error,
    'No se pudo completar el mandado. Revisa los datos e inténtalo de nuevo.',
  );
}

function isNetworkFailure(error: unknown): boolean {
  return typeof navigator !== 'undefined' && !navigator.onLine
    || /network|fetch|connection|timeout/i.test(getErrorMessage(error));
}

function formatoPrecio(amount: number | null): string {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(amount ?? 0);
}

const nombresTipo: Record<TipoMandado, string> = {
  solo_llevar: 'Solo llevar',
  compra_adelanto: 'Compra con dinero adelantado',
  compra_chofer: 'Compra con dinero del chofer',
};

const etiquetasEstado: Record<Mandado['estado'], string> = {
  solicitado: 'Esperando propuesta',
  precio_propuesto: 'Precio propuesto',
  aceptado: 'Aceptado',
  recogido: 'Recogido',
  en_camino: 'En camino',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
  rechazado: 'Rechazado',
};

export const MandadoEnProgreso: React.FC<MandadoEnProgresoProps> = ({ modo = 'detalle' }) => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const regionId = useAuthStore(state => state.regionId);
  const lugaresGuardados = useLugaresGuardados(
    modo === 'solicitar' && Boolean(usuario && regionId),
    usuario?.id,
  );
  const [zonas, setZonas] = useState<Zona[]>([]);
  const [config, setConfig] = useState<ConfiguracionMandados | null>(null);
  const [comercios, setComercios] = useState<ComercioMandado[]>([]);
  const [mandadosDisponibles, setMandadosDisponibles] = useState<MandadoDisponible[]>([]);
  const mandadosConocidos = useRef<{ perfilId: string; ids: Set<string> } | null>(null);
  const [referenciasCliente, setReferenciasCliente] = useState<Record<string, ReferenciaClienteMandado>>({});
  const [referenciasCargando, setReferenciasCargando] = useState<Record<string, boolean>>({});
  const [resumenComision, setResumenComision] = useState<ResumenComision | null>(null);
  const [observacionesPrecio, setObservacionesPrecio] = useState<Record<string, number>>({});
  const [mandado, setMandado] = useState<Mandado | null>(null);
  const [miCalificacion, setMiCalificacion] = useState<CalificacionMandado | null>(null);
  const [puntuacionMandado, setPuntuacionMandado] = useState(0);
  const [etiquetaPago, setEtiquetaPago] = useState<'paga_completo' | 'pago_tarde' | null>(null);
  const [contacto, setContacto] = useState<ContactoMandado | null>(null);
  const [choferId, setChoferId] = useState<string | null>(null);
  const [centroRegional, setCentroRegional] = useState<{ lat: number; lng: number } | null>(null);
  const [zonaOrigenId, setZonaOrigenId] = useState('');
  const [zonaDestinoId, setZonaDestinoId] = useState('');
  const [origen, setOrigen] = useState<PuntoMapa | null>(null);
  const [destino, setDestino] = useState<PuntoMapa | null>(null);
  const [tipo, setTipo] = useState<TipoMandado>('solo_llevar');
  const [metodoMercancia, setMetodoMercancia] = useState<'efectivo_adelantado' | 'transferencia_comercio' | 'chofer_pone'>('efectivo_adelantado');
  const [comercioId, setComercioId] = useState('');
  const [comercioNombre, setComercioNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [montoEstimado, setMontoEstimado] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [mandadoPendiente, setMandadoPendiente] = useState(false);
  const [precios, setPrecios] = useState<Record<string, string>>({});
  const [motivo, setMotivo] = useState('');
  const [montoReal, setMontoReal] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [cambioEntregado, setCambioEntregado] = useState('');
  const [cargando, setCargando] = useState(true);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const zonaNombre = useCallback((zonaId: string) =>
    zonas.find(zone => zone.id === zonaId)?.nombre ?? 'Zona', [zonas]);

  const cargarCatalogo = useCallback(async () => {
    if (!regionId) {
      setError('Tu cuenta no tiene una región asignada.');
      setCargando(false);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError('Sin conexión. Al volver la señal se cargarán las opciones para pedir el mandado.');
      setCargando(false);
      return;
    }
    try {
      setError(null);
      const [configuracion, comerciosRegion, zonasRegion, regionResult] = await Promise.all([
        mandadoService.obtenerConfiguracion(regionId),
        mandadoService.listarComercios(regionId),
        viajeService.obtenerZonas(regionId),
        supabase.from('regiones')
          .select('lat_centro, lng_centro')
          .eq('id', regionId)
          .eq('activo', true)
          .single(),
      ]);
      if (regionResult.error) throw regionResult.error;
      const centro = {
        lat: Number(regionResult.data.lat_centro),
        lng: Number(regionResult.data.lng_centro),
      };
      if (!Number.isFinite(centro.lat) || !Number.isFinite(centro.lng)) {
        throw new Error('La región no tiene un centro de mapa válido.');
      }
      setConfig(configuracion);
      setComercios(comerciosRegion);
      setZonas(zonasRegion);
      setCentroRegional(centro);
      setOrigen(current => current ?? { ...centro, referencia: '' });
      setDestino(current => current ?? { ...centro, referencia: '' });
      setZonaOrigenId(current => current || zonasRegion[0]?.id || '');
      setZonaDestinoId(current => current || zonasRegion[1]?.id || zonasRegion[0]?.id || '');
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setCargando(false);
    }
  }, [regionId]);

  const cargarDisponibles = useCallback(async () => {
    if (!perfil || perfil.tipo_usuario !== 'chofer') {
      setError('Se requiere una cuenta de chofer para consultar mandados.');
      setCargando(false);
      return;
    }
    try {
      setError(null);
      const [available, zones, driver] = await Promise.all([
        mandadoService.listarDisponibles(),
        viajeService.obtenerZonas(perfil.region_id),
        supabase.from('choferes').select('id').eq('perfil_id', perfil.id).single(),
      ]);
      if (driver.error) throw driver.error;
      const conocidos = mandadosConocidos.current;
      const idsConocidos = conocidos?.perfilId === perfil.id ? conocidos.ids : new Set<string>();
      const mandadosNuevos = conocidos?.perfilId === perfil.id
        ? available.filter(request => !idsConocidos.has(request.id))
        : [];
      for (const request of available) idsConocidos.add(request.id);
      mandadosConocidos.current = { perfilId: perfil.id, ids: idsConocidos };
      for (const request of mandadosNuevos) {
        try {
          notificationService.registrarAvisoLocal(perfil.id, 'chofer', 'nuevo_mandado', request.id);
        } catch (caught) {
          console.warn('No se pudo mostrar el aviso de mandado nuevo:', caught);
        }
      }
      setMandadosDisponibles(available);
      setZonas(zones);
      setChoferId(driver.data.id);
      try {
        setResumenComision(await comisionService.obtenerResumen());
      } catch (caught) {
        console.error('Error consultando la cuota de mandado:', caught);
        setError(getErrorMessage(caught));
      }
      const suggestions = await Promise.all(available.map(async request => {
        try {
          const suggestion = await mandadoService.obtenerPrecioSugerido(
            request.region_id,
            request.zona_origen_id,
            request.zona_destino_id,
            request.tipo_mandado,
          );
          return [request.id, suggestion] as const;
        } catch (caught) {
          console.error('Error consultando precio sugerido de mandado:', caught);
          return [request.id, { observaciones: 0, mediana: null }] as const;
        }
      }));
      setObservacionesPrecio(Object.fromEntries(suggestions.map(([requestId, suggestion]) => [
        requestId,
        suggestion.observaciones,
      ])));
      setPrecios(current => {
        const next = { ...current };
        for (const [requestId, suggestion] of suggestions) {
          if (!(requestId in next) && suggestion.mediana !== null) {
            next[requestId] = suggestion.mediana.toFixed(2);
          }
        }
        return next;
      });
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setCargando(false);
    }
  }, [perfil]);

  const cargarMandado = useCallback(async () => {
    if (!id) {
      setError('No se indicó el mandado que quieres consultar.');
      setCargando(false);
      return;
    }
    try {
      const current = await mandadoService.obtener(id);
      setMandado(current);
      setMiCalificacion(
        current.estado === 'entregado' && usuario?.id
          ? await mandadoService.obtenerMiCalificacion(current.id, usuario.id)
          : null,
      );
      if (current.chofer_id && !contacto
        && current.estado !== 'solicitado' && current.estado !== 'precio_propuesto') {
        try {
          setContacto(await mandadoService.obtenerContacto(id));
        } catch (caught) {
          console.error('Error cargando contacto autorizado del mandado:', caught);
          setContacto(null);
        }
      }
      if (perfil?.tipo_usuario === 'chofer' && usuario) {
        const { data: driver, error: driverError } = await supabase
          .from('choferes')
          .select('id')
          .eq('perfil_id', usuario.id)
          .maybeSingle();
        if (driverError) throw driverError;
        setChoferId(driver?.id ?? null);
      }
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setCargando(false);
    }
  }, [id, perfil, usuario, contacto]);

  useEffect(() => {
    setCargando(true);
    if (modo === 'solicitar') void cargarCatalogo();
    else if (modo === 'disponibles') void cargarDisponibles();
    else void cargarMandado();
  }, [modo, cargarCatalogo, cargarDisponibles, cargarMandado]);

  useEffect(() => {
    if (modo !== 'solicitar') return;
    const recargarCatalogo = () => {
      setCargando(true);
      void cargarCatalogo();
    };
    window.addEventListener('online', recargarCatalogo);
    return () => window.removeEventListener('online', recargarCatalogo);
  }, [modo, cargarCatalogo]);

  useEffect(() => {
    if (modo !== 'disponibles' || !perfil || perfil.tipo_usuario !== 'chofer') return;
    const intervalId = window.setInterval(() => void cargarDisponibles(), 7000);
    return () => window.clearInterval(intervalId);
  }, [modo, perfil, cargarDisponibles]);

  useEffect(() => {
    if (modo !== 'detalle' || !id || !mandado || !['solicitado', 'precio_propuesto', 'aceptado', 'recogido', 'en_camino'].includes(mandado.estado)) return;
    const intervalId = window.setInterval(() => void cargarMandado(), 6000);
    return () => window.clearInterval(intervalId);
  }, [modo, id, mandado, cargarMandado]);

  useEffect(() => {
    if (!usuario || !mandadoPendiente) return;
    let active = true;
    const revisarCola = async () => {
      try {
        const operaciones = await offlineDb.obtenerOperaciones(usuario.id);
        const operacion = operaciones.find(item => item.idempotency_key === idempotencyKey);
        if (!active || !operacion) return;
        if (operacion.estado === 'confirmado') {
          setMandadoPendiente(false);
          setIdempotencyKey(crypto.randomUUID());
          setMensaje('Mandado enviado. Ya puedes pedir otro mandado.');
        } else if (operacion.estado === 'error_definitivo') {
          setMandadoPendiente(false);
          setIdempotencyKey(crypto.randomUUID());
          setError(`No se pudo enviar el mandado: ${operacion.error ?? 'intenta de nuevo.'}`);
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
  }, [usuario, idempotencyKey, mandadoPendiente]);

  const esCliente = Boolean(usuario && mandado?.cliente_id === usuario.id);
  const esChoferAsignado = Boolean(choferId && mandado?.chofer_id === choferId);
  const selectedCommerce = useMemo(
    () => comercios.find(commerce => commerce.id === comercioId) ?? null,
    [comercios, comercioId],
  );

  const crearMandado = async () => {
    if (procesando || mandadoPendiente) return;
    if (!usuario) {
      setError('Inicia sesión para solicitar un mandado.');
      return;
    }
    if (!regionId || !origen || !destino || !zonaOrigenId || !zonaDestinoId) {
      setError('Selecciona el origen y destino, incluidas sus zonas.');
      return;
    }
    if (!descripcion.trim() || !origen.referencia.trim() || !destino.referencia.trim()) {
      setError('La descripción y las referencias locales son obligatorias.');
      return;
    }
    const compra = tipo !== 'solo_llevar';
    const amount = compra ? Number(montoEstimado) : null;
    if (compra && (!Number.isFinite(amount) || (amount ?? 0) <= 0)) {
      setError('Escribe un monto estimado de mercancía mayor que cero.');
      return;
    }
    const metodo: Mandado['pago_mercancia_metodo'] = tipo === 'solo_llevar'
      ? 'no_aplica'
      : tipo === 'compra_chofer'
        ? 'chofer_pone'
        : metodoMercancia;
    if (compra && !selectedCommerce && !comercioNombre.trim()) {
      setError('Selecciona un comercio registrado o escribe el nombre del comercio.');
      return;
    }
    if (compra && selectedCommerce && !selectedCommerce.abierto) {
      setError('El comercio está cerrado y no puede recibir pedidos nuevos. Elige otro o inténtalo cuando abra.');
      return;
    }

    setProcesando(true);
    setError(null);
    setMensaje(null);
    const input = {
      regionId,
      zonaOrigenId,
      zonaDestinoId,
      origen,
      destino,
      tipo,
      descripcion: descripcion.trim(),
      metodoMercancia: metodo,
      montoEstimado: amount,
      comercioId: compra ? selectedCommerce?.id ?? null : null,
      comercioNombre: compra ? selectedCommerce?.nombre ?? (comercioNombre.trim() || null) : null,
      idempotencyKey,
    };
    const encolarMandado = () => offlineDb.agregarACola({
      usuarioId: usuario.id,
      tipo: 'crear',
      tabla: 'rpc:crear_mandado',
      datos: {
        regionId,
        zonaOrigenId,
        zonaDestinoId,
        origen,
        destino,
        tipo,
        descripcion: descripcion.trim(),
        metodoMercancia: metodo,
        montoEstimado: amount,
        comercioId: compra ? selectedCommerce?.id ?? null : null,
        comercioNombre: compra ? selectedCommerce?.nombre ?? (comercioNombre.trim() || null) : null,
      },
      idempotencyKey,
    });
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const queued = await encolarMandado();
        if (queued.estado === 'confirmado') {
          setIdempotencyKey(crypto.randomUUID());
          setMensaje('Mandado enviado. Ya puedes pedir otro mandado.');
        } else if (queued.estado === 'error_definitivo') {
          setIdempotencyKey(crypto.randomUUID());
          setError(`No se pudo enviar el mandado: ${queued.error ?? 'intenta de nuevo.'}`);
        } else {
          setMandadoPendiente(true);
          setMensaje('Pendiente de enviar. Se enviará automáticamente cuando vuelva la señal.');
        }
      } else {
        try {
          const created = await mandadoService.crear(input);
          navigate(`/mandado/${created.id}`);
        } catch (caught) {
          if (!isNetworkFailure(caught)) throw caught;
          const queued = await encolarMandado();
          if (queued.estado === 'confirmado') {
            setIdempotencyKey(crypto.randomUUID());
            setMensaje('Mandado enviado. Ya puedes pedir otro mandado.');
          } else if (queued.estado === 'error_definitivo') {
            setIdempotencyKey(crypto.randomUUID());
            setError(`No se pudo enviar el mandado: ${queued.error ?? 'intenta de nuevo.'}`);
          } else {
            setMandadoPendiente(true);
            setMensaje('Pendiente de enviar. Se enviará automáticamente cuando vuelva la señal.');
          }
        }
      }
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setProcesando(false);
    }
  };

  const ejecutarAccion = async (accion: Parameters<typeof mandadoService.transicionar>[0]['accion'], extra?: {
    precioMandado?: number;
    montoMercancia?: number;
    pagoMandadoEstado?: 'pagado' | 'no_pagado';
    motivo?: string;
    fotoUrl?: string;
    cambioEntregado?: number;
  }) => {
    if (!mandado) return;
    setProcesando(true);
    setError(null);
    setMensaje(null);
    try {
      const updated = await mandadoService.transicionar({
        id: mandado.id,
        accion,
        ...extra,
      });
      setMandado(updated);
      setMensaje('Estado del mandado actualizado.');
      if (updated.chofer_id && !contacto && updated.estado !== 'solicitado' && updated.estado !== 'precio_propuesto') {
        try {
          setContacto(await mandadoService.obtenerContacto(updated.id));
        } catch (contactError) {
          console.error('Error cargando contacto autorizado del mandado:', contactError);
        }
      }
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setProcesando(false);
    }
  };

  const proponerPrecio = async (request: MandadoDisponible) => {
    const price = Number(precios[request.id]);
    if (!Number.isFinite(price) || price <= 0) {
      setError('Propón un precio total mayor que cero.');
      return;
    }
    setProcesando(true);
    setError(null);
    try {
      await mandadoService.transicionar({
        id: request.id,
        accion: 'proponer_precio',
        precioMandado: price,
      });
      setMandadosDisponibles(current => current.filter(item => item.id !== request.id));
      setMensaje('Propuesta enviada al cliente. El mandado solo queda asignado cuando confirme.');
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setProcesando(false);
    }
  };

  const cargarReferenciaCliente = async (mandadoId: string) => {
    setReferenciasCargando(current => ({ ...current, [mandadoId]: true }));
    setError(null);
    try {
      const reference = await mandadoService.obtenerReferenciaCliente(mandadoId);
      setReferenciasCliente(current => ({ ...current, [mandadoId]: reference }));
    } catch (caught) {
      console.error('Error consultando referencia autorizada del cliente:', caught);
      setError(getErrorMessage(caught));
    } finally {
      setReferenciasCargando(current => ({ ...current, [mandadoId]: false }));
    }
  };

  const registrarCalificacion = async () => {
    if (!mandado || !usuario || mandado.estado !== 'entregado' || procesando) return;
    setProcesando(true);
    setError(null);
    setMensaje(null);
    const tag = perfil?.tipo_usuario === 'chofer'
      ? mandado.pago_mandado_estado === 'no_pagado' ? 'no_pago' : etiquetaPago
      : null;
    try {
      await mandadoService.calificar(mandado.id, puntuacionMandado, tag);
      setMiCalificacion({ puntuacion: puntuacionMandado, etiqueta_pago: tag });
      setMensaje('Calificación registrada.');
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setProcesando(false);
    }
  };

  if (cargando) return <Loading />;

  if (modo === 'solicitar') {
    const modosCompraDisponibles = Boolean(config?.permitir_compra_adelanto || config?.permitir_compra_chofer);
    const mostrarTransferencia = tipo === 'compra_adelanto'
      && config?.permitir_transferencia_comercio;
    const montoMercancia = Number(montoEstimado);
    const montoMercanciaValido = montoEstimado.trim() !== ''
      && Number.isFinite(montoMercancia)
      && montoMercancia > 0;
    return (
      <div className="min-h-screen bg-gray-50">
        <NavBar titulo="Solicitar mandado" mostrarRetorno />
        <main className="mx-auto max-w-2xl space-y-5 p-4 pb-24">
          <section className="rounded-lg bg-white p-4 shadow-sm">
            <h1 className="text-2xl font-bold text-green-900">¿Qué necesitas?</h1>
            <p className="mt-2 text-sm text-gray-700">
              El precio del mandado se acuerda con el chofer antes de salir. La mercancía y el servicio se pagan por separado.
            </p>
            {!config?.permitir_mandados && (
              <p role="alert" className="mt-3 rounded bg-amber-50 p-3 text-amber-900">
                Los mandados no están habilitados en esta región.
              </p>
            )}
          </section>

          <label className="block rounded-lg bg-white p-4 shadow-sm">
            <span className="mb-2 block font-semibold text-gray-800">Tipo de mandado</span>
            <select
              value={tipo}
              onChange={event => {
                const next = event.target.value as TipoMandado;
                setTipo(next);
                setMetodoMercancia(next === 'compra_chofer' ? 'chofer_pone' : 'efectivo_adelantado');
              }}
              className="w-full rounded border border-gray-300 p-3"
              disabled={!config?.permitir_mandados}
            >
              <option value="solo_llevar">Solo llevar</option>
              {config?.permitir_compra_adelanto && <option value="compra_adelanto">Compra con dinero adelantado</option>}
              {config?.permitir_compra_chofer && <option value="compra_chofer">Compra con dinero del chofer</option>}
            </select>
          </label>

          <label className="block rounded-lg bg-white p-4 shadow-sm">
            <span className="mb-1 block font-semibold text-gray-800">Qué se lleva o compra</span>
            <textarea
              value={descripcion}
              onChange={event => setDescripcion(event.target.value)}
              maxLength={250}
              rows={2}
              placeholder="Ej. tanque de gas, encargo o lista breve de compra"
              className="w-full rounded border border-gray-300 p-3"
            />
          </label>

          {tipo !== 'solo_llevar' && (
            <section className="space-y-3 rounded-lg bg-white p-4 shadow-sm">
              <h2 className="font-semibold text-gray-800">Pago de mercancía (separado del mandado)</h2>
              {tipo === 'compra_adelanto' ? (
                <div className="space-y-2">
                  <label className="flex items-start gap-2 rounded border p-3">
                    <input
                      type="radio"
                      checked={metodoMercancia === 'efectivo_adelantado'}
                      onChange={() => setMetodoMercancia('efectivo_adelantado')}
                    />
                    <span>Entregaré efectivo al chofer antes de la compra.</span>
                  </label>
                  {mostrarTransferencia && (
                    <label className="flex items-start gap-2 rounded border p-3">
                      <input
                        type="radio"
                        checked={metodoMercancia === 'transferencia_comercio'}
                        onChange={() => setMetodoMercancia('transferencia_comercio')}
                      />
                      <span>Transferiré directamente al comercio; el mandado se paga al chofer al entregar.</span>
                    </label>
                  )}
                </div>
              ) : (
                <p className="rounded bg-blue-50 p-3 text-sm text-blue-900">
                  El chofer adelanta la mercancía y tú la pagas al entregar, separada del precio del mandado. Tope regional: {formatoPrecio(config?.monto_maximo_compra_chofer ?? null)}.
                </p>
              )}
              <label className="block text-sm font-medium text-gray-700">
                Monto estimado de mercancía
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={montoEstimado}
                  onChange={event => setMontoEstimado(event.target.value)}
                  className="mt-1 w-full rounded border border-gray-300 p-3"
                />
              </label>
              <label className="block text-sm font-medium text-gray-700">
                Comercio Nemi (opcional)
                <select
                  value={comercioId}
                  onChange={event => setComercioId(event.target.value)}
                  className="mt-1 w-full rounded border border-gray-300 p-3"
                >
                  <option value="">Comercio no registrado</option>
                  {comercios.map(commerce => {
                    const horario = `${commerce.horario_apertura.slice(0, 5)}–${commerce.horario_cierre.slice(0, 5)}`;
                    return (
                      <option key={commerce.id} value={commerce.id} disabled={!commerce.abierto}>
                        {commerce.nombre} — {commerce.direccion} · {commerce.abierto ? 'Abierto' : 'Cerrado'} · horario {horario}
                      </option>
                    );
                  })}
                </select>
              </label>
              {!comercioId && (
                <label className="block text-sm font-medium text-gray-700">
                  Nombre del comercio
                  <input
                    value={comercioNombre}
                    onChange={event => setComercioNombre(event.target.value)}
                    maxLength={255}
                    className="mt-1 w-full rounded border border-gray-300 p-3"
                  />
                </label>
              )}
            </section>
          )}

          {zonas.length > 0 && (
            <section className="grid gap-3 rounded-lg bg-white p-4 shadow-sm sm:grid-cols-2">
              <label className="text-sm font-medium text-gray-700">
                Zona de origen
                <select value={zonaOrigenId} onChange={event => setZonaOrigenId(event.target.value)} className="mt-1 w-full rounded border p-3">
                  {zonas.map(zone => <option key={zone.id} value={zone.id}>{zone.nombre}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium text-gray-700">
                Zona de destino
                <select value={zonaDestinoId} onChange={event => setZonaDestinoId(event.target.value)} className="mt-1 w-full rounded border p-3">
                  {zonas.map(zone => <option key={zone.id} value={zone.id}>{zone.nombre}</option>)}
                </select>
              </label>
            </section>
          )}

          {centroRegional && origen && destino && (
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
                    disabled={procesando || !config?.permitir_mandados}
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
                    disabled={procesando || !config?.permitir_mandados}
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
          )}

          <section
            aria-label="Resumen de precio y pago"
            className="space-y-4 rounded-lg border-2 border-blue-300 bg-blue-50 p-4 text-blue-950"
          >
            <h2 className="text-xl font-bold">Resumen antes de solicitar</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg bg-white p-3">
                <h3 className="font-semibold">Servicio del mandado</h3>
                <p className="text-2xl font-extrabold">Precio: por proponer</p>
                <p>El chofer propone el precio y tú lo confirmas antes de iniciar.</p>
                <p className="mt-2 text-lg font-bold">Pagas al chofer en efectivo al entregar.</p>
              </div>
              <div className="rounded-lg bg-white p-3">
                <h3 className="font-semibold">Dinero de la mercancía · separado</h3>
                {tipo === 'solo_llevar' ? (
                  <p className="text-lg font-semibold">No aplica: tú ya tienes el encargo.</p>
                ) : (
                  <>
                    <p className="text-2xl font-extrabold">
                      Estimado: {montoMercanciaValido ? formatoPrecio(montoMercancia) : 'Por definir'}
                    </p>
                    <p>
                      {metodoMercancia === 'chofer_pone'
                        ? 'El chofer adelanta el dinero; tú le pagas el monto confirmado al entregar.'
                        : metodoMercancia === 'transferencia_comercio'
                          ? 'Tú pagas la mercancía por transferencia directamente al comercio.'
                          : 'Tú entregas el efectivo al chofer antes de la compra.'}
                    </p>
                  </>
                )}
              </div>
            </div>
            <p className="font-semibold">
              El precio del servicio y el dinero de la mercancía son pagos distintos; no se suman aquí.
            </p>
          </section>
          {error && <p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
          {lugaresGuardados.error && (
            <p role="alert" className="rounded bg-red-50 p-3 text-red-800">
              No se pudieron cargar tus lugares guardados: {lugaresGuardados.error}
            </p>
          )}
          {lugaresGuardados.avisoOffline && (
            <p role="status" className="rounded bg-amber-50 p-3 text-amber-900">
              {lugaresGuardados.avisoOffline}
            </p>
          )}
          {mensaje && <p role="status" className="rounded bg-green-50 p-3 text-green-800">{mensaje}</p>}
          {zonas.length === 0 && (
            <p role="alert" className="rounded bg-amber-50 p-3 text-amber-900">
              No hay zonas operativas en tu región, por lo que no se puede solicitar un mandado.
            </p>
          )}
          <button
            type="button"
            onClick={() => void crearMandado()}
            disabled={procesando || mandadoPendiente || !config?.permitir_mandados || zonas.length === 0 || !centroRegional || !modosCompraDisponibles && tipo !== 'solo_llevar'}
            className="w-full rounded-lg bg-green-900 py-3 font-semibold text-white disabled:opacity-50"
          >
            {procesando ? 'Enviando...' : mandadoPendiente ? 'Pendiente de enviar' : 'Solicitar mandado'}
          </button>
        </main>
      </div>
    );
  }

  if (modo === 'disponibles') {
    return (
      <div className="min-h-screen bg-gray-50">
        <NavBar titulo="Mandados disponibles" mostrarRetorno />
        <main className="mx-auto max-w-2xl space-y-4 p-4">
          <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">
            Aquí solo se muestran tipo, zonas y descripción. El nombre, teléfono y ubicación exacta se comparten después de que el cliente confirme tu precio.
          </p>
          {resumenComision && (
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
              {!resumenComision.configuracion_disponible
                ? 'No hay cuota de mandado configurada; no se registra cobro.'
                : !resumenComision.cobro_habilitado
                  ? `Cuota Nemi por mandado pagado: ${formatoPrecio(resumenComision.cuota_mandado)}; simulada, el cobro real está apagado.`
                  : resumenComision.simulacion_activa
                    ? `Cuota Nemi por mandado pagado: ${formatoPrecio(resumenComision.cuota_mandado)}; simulada y gratis durante el lanzamiento.`
                    : `Cuota Nemi por mandado pagado: ${formatoPrecio(resumenComision.cuota_mandado)}; se acumula a tu saldo.`}
            </p>
          )}
          {error && <p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
          {mensaje && <p role="status" className="rounded bg-green-50 p-3 text-green-800">{mensaje}</p>}
          {mandadosDisponibles.length === 0 ? (
            <EmptyState titulo="Sin mandados" mensaje="No hay mandados disponibles en tu región en este momento." />
          ) : mandadosDisponibles.map(request => (
            <article key={request.id} className="space-y-3 rounded-lg bg-white p-4 shadow">
              <div>
                <h2 className="font-bold text-gray-900">{nombresTipo[request.tipo_mandado]}</h2>
                <p className="text-sm text-gray-700">{request.descripcion}</p>
                <p className="mt-2 text-sm text-gray-600">
                  {zonaNombre(request.zona_origen_id)} → {zonaNombre(request.zona_destino_id)}
                </p>
                {request.comercio_nombre && <p className="text-sm text-gray-600">Comercio: {request.comercio_nombre}</p>}
              </div>
              {referenciasCliente[request.id] ? (
                <div className="rounded border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-950">
                  <p><strong>Cliente:</strong> {referenciasCliente[request.id].nombre}</p>
                  {referenciasCliente[request.id].es_nuevo && <p className="font-semibold">Nuevo, sin historial todavía.</p>}
                  <p>
                    Servicios completados: {referenciasCliente[request.id].servicios_completados}
                    {' · '}Cancelaciones: {referenciasCliente[request.id].cancelaciones_cliente}
                  </p>
                  <p>
                    Promedio:{' '}
                    {referenciasCliente[request.id].promedio_estrellas === null
                      ? 'sin calificaciones'
                      : `${Number(referenciasCliente[request.id].promedio_estrellas).toFixed(2)} de 5`}
                  </p>
                  {referenciasCliente[request.id].ultimo_servicio && (
                    <p>
                      Último servicio:{' '}
                      {new Date(referenciasCliente[request.id].ultimo_servicio!).toLocaleDateString('es-MX')}
                    </p>
                  )}
                  <p>
                    Etiquetas verificadas: paga completo {referenciasCliente[request.id].paga_completo},
                    {' '}pago tarde {referenciasCliente[request.id].pago_tarde},
                    {' '}no pagó {referenciasCliente[request.id].no_pago}.
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void cargarReferenciaCliente(request.id)}
                  disabled={Boolean(referenciasCargando[request.id])}
                  className="w-full rounded border border-indigo-800 p-3 font-semibold text-indigo-900 disabled:opacity-50"
                >
                  {referenciasCargando[request.id] ? 'Consultando referencia…' : 'Ver referencia del cliente'}
                </button>
              )}
              {request.monto_mercancia_estimado !== null && (
                <p className="rounded bg-amber-50 p-2 text-sm text-amber-950">
                  Mercancía estimada: {formatoPrecio(request.monto_mercancia_estimado)}
                  {request.pago_mercancia_metodo === 'chofer_pone'
                    ? ` · adelantas tú (máximo regional ${formatoPrecio(request.monto_maximo_compra_chofer)})`
                    : ' · mercancía separada del precio del mandado'}
                </p>
              )}
              <label className="block text-sm font-medium text-gray-700">
                Precio total del mandado
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={precios[request.id] ?? ''}
                  onChange={event => setPrecios(current => ({ ...current, [request.id]: event.target.value }))}
                  className="mt-1 w-full rounded border border-gray-300 p-3"
                />
              </label>
              <p className="text-xs text-gray-600">
                  {observacionesPrecio[request.id] >= 10 && precios[request.id]
                    ? `Mediana de ${observacionesPrecio[request.id]} mandados pagados: ${formatoPrecio(Number(precios[request.id]))}. Es una sugerencia, no un precio obligatorio.`
                    : `Ruta nueva: ${observacionesPrecio[request.id] ?? 0} de 10 mandados entregados y pagados. Propón el precio total de la zona.`}
              </p>
              <button
                type="button"
                onClick={() => void proponerPrecio(request)}
                disabled={procesando || !choferId}
                className="w-full rounded bg-green-900 py-3 font-semibold text-white disabled:opacity-50"
              >
                Proponer precio total
              </button>
            </article>
          ))}
        </main>
      </div>
    );
  }

  if (!mandado) {
    return (
      <div className="min-h-screen bg-gray-50">
        <NavBar titulo="Mandado" mostrarRetorno />
        <main className="mx-auto max-w-2xl p-4">
          {error && <p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
          <button type="button" onClick={() => void cargarMandado()} className="mt-3 rounded bg-green-900 px-4 py-2 text-white">
            Reintentar
          </button>
        </main>
      </div>
    );
  }

  const driverOwns = esChoferAsignado;
  const clientOwns = esCliente;
  const compra = mandado.tipo_mandado !== 'solo_llevar';
  const puedeCancelar = ['solicitado', 'precio_propuesto', 'aceptado', 'recogido'].includes(mandado.estado);
  const puedeRecoger = driverOwns && mandado.estado === 'aceptado' && (
    !compra
    || (
      mandado.compra_estado === 'comprado'
      && (
        mandado.pago_mercancia_metodo === 'chofer_pone'
        || mandado.pago_mercancia_estado === 'recibido_por_chofer'
        || mandado.pago_mercancia_estado === 'confirmado_por_comercio'
      )
    )
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar
        titulo="Detalle del mandado"
        mostrarRetorno
        ayudaContexto={{
          tipo: 'mandado',
          id: mandado.id,
          resumen: `${etiquetasEstado[mandado.estado]}; ${mandado.origen_referencia} → ${mandado.destino_referencia}`,
        }}
      />
      <main className="mx-auto max-w-2xl space-y-4 p-4 pb-24">
        <section className="space-y-2 rounded-lg bg-white p-4 shadow">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-green-900">{nombresTipo[mandado.tipo_mandado]}</h1>
              <p className="text-sm text-gray-600">Estado: {etiquetasEstado[mandado.estado]}</p>
            </div>
            <span className="rounded bg-blue-50 px-2 py-1 text-sm font-semibold text-blue-900">
              {mandado.precio_mandado === null ? 'Por confirmar' : `${formatoPrecio(mandado.precio_mandado)} al chofer`}
            </span>
          </div>
          <p>{mandado.descripcion}</p>
          <p className="text-sm text-gray-700">{zonaNombre(mandado.zona_origen_id)} → {zonaNombre(mandado.zona_destino_id)}</p>
          {mandado.precio_mandado !== null && (
            <p className="text-sm text-gray-700">Servicio del mandado: {formatoPrecio(mandado.precio_mandado)} (pago separado).</p>
          )}
          {compra && (
            <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
              <p>Mercancía: estimado {formatoPrecio(mandado.monto_mercancia_estimado)} · confirmado {formatoPrecio(mandado.monto_mercancia_confirmado)}.</p>
              <p>Forma de pago: {mandado.pago_mercancia_metodo.replaceAll('_', ' ')} · estado {mandado.pago_mercancia_estado.replaceAll('_', ' ')}.</p>
              {mandado.comercio_nombre && <p>Comercio: {mandado.comercio_nombre}</p>}
              {mandado.cambio_entregado > 0 && <p>Cambio entregado: {formatoPrecio(mandado.cambio_entregado)}</p>}
              {mandado.foto_ticket_url && <a className="underline" href={mandado.foto_ticket_url} target="_blank" rel="noreferrer">Ver ticket</a>}
            </div>
          )}
          {mandado.origen_referencia && (
            <div className="border-t pt-3 text-sm">
              <p><strong>Origen:</strong> {mandado.origen_referencia}</p>
              <p><strong>Destino:</strong> {mandado.destino_referencia}</p>
              {mandado.estado !== 'solicitado' && mandado.estado !== 'precio_propuesto' && (
                <a
                  className="mt-2 inline-block underline"
                  href={`https://www.google.com/maps/dir/${mandado.origen_lat},${mandado.origen_lng}/${mandado.destino_lat},${mandado.destino_lng}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir ruta
                </a>
              )}
            </div>
          )}
          {contacto && mandado.estado !== 'solicitado' && mandado.estado !== 'precio_propuesto' && (
            <p className="border-t pt-3 text-sm">
              Contacto: {contacto.nombre} · <a className="underline" href={`tel:${contacto.telefono}`}>{contacto.telefono}</a>
            </p>
          )}
          {mandado.estado === 'entregado' && (
            <p className="rounded bg-green-50 p-3 font-semibold text-green-900">
              {mandado.pago_mandado_estado === 'pagado'
                ? 'El mandado se pagó al chofer. La mercancía queda registrada por separado.'
                : `Entregado sin pago del servicio: ${mandado.motivo_pago_pendiente ?? 'motivo registrado'}. No se genera cuota Nemi.`}
            </p>
          )}
        </section>

        {mandado.estado === 'entregado' && (clientOwns || driverOwns) && (
          <section className="space-y-3 rounded-lg bg-white p-4 shadow">
            {miCalificacion ? (
              <p role="status" className="font-semibold text-green-900">
                Ya calificaste este mandado: {miCalificacion.puntuacion} de 5
                {miCalificacion.etiqueta_pago ? ` · ${miCalificacion.etiqueta_pago.replaceAll('_', ' ')}` : ''}.
              </p>
            ) : (
              <>
                <h2 className="font-semibold">
                  {driverOwns ? 'Califica al cliente' : 'Califica al chofer'}
                </h2>
                <label className="block text-sm font-medium text-gray-700">
                  Estrellas
                  <select
                    value={puntuacionMandado}
                    onChange={event => setPuntuacionMandado(Number(event.target.value))}
                    className="mt-1 w-full rounded border border-gray-300 p-3"
                  >
                    <option value={0} disabled>Elige una calificación</option>
                    {[5, 4, 3, 2, 1].map(stars => <option key={stars} value={stars}>{stars} de 5</option>)}
                  </select>
                </label>
                {driverOwns && (
                  mandado.pago_mandado_estado === 'no_pagado' ? (
                    <p className="rounded bg-amber-50 p-3 text-sm text-amber-950">
                      El servicio quedó sin pago; la etiqueta obligatoria es “no pagó”.
                    </p>
                  ) : (
                    <label className="block text-sm font-medium text-gray-700">
                      Referencia de pago
                      <select
                        value={etiquetaPago ?? ''}
                        onChange={event => {
                          const selected = event.target.value;
                          if (selected === 'paga_completo' || selected === 'pago_tarde') {
                            setEtiquetaPago(selected);
                          }
                        }}
                        className="mt-1 w-full rounded border border-gray-300 p-3"
                      >
                        <option value="" disabled>Elige una etiqueta</option>
                        <option value="paga_completo">Pagó completo</option>
                        <option value="pago_tarde">Pagó tarde</option>
                      </select>
                    </label>
                  )
                )}
                <button
                  type="button"
                  onClick={() => void registrarCalificacion()}
                  disabled={
                    procesando
                    || puntuacionMandado < 1
                    || (driverOwns && mandado.pago_mandado_estado === 'pagado' && !etiquetaPago)
                  }
                  className="w-full rounded bg-green-900 p-3 font-semibold text-white disabled:opacity-50"
                >
                  Enviar calificación
                </button>
              </>
            )}
          </section>
        )}

        {clientOwns && mandado.estado === 'precio_propuesto' && (
          <section className="space-y-3 rounded-lg bg-white p-4 shadow">
            <p className="font-semibold">Precio propuesto: {formatoPrecio(mandado.precio_mandado)} por el servicio; mercancía aparte.</p>
            <button type="button" onClick={() => void ejecutarAccion('aceptar_precio')} disabled={procesando} className="w-full rounded bg-green-900 p-3 font-semibold text-white disabled:opacity-50">
              Confirmar precio y chofer
            </button>
            <label className="block text-sm text-gray-700">
              Motivo para rechazar la propuesta
              <input value={motivo} onChange={event => setMotivo(event.target.value)} className="mt-1 w-full rounded border p-2" />
            </label>
            <button type="button" onClick={() => void ejecutarAccion('rechazar', { motivo })} disabled={procesando || motivo.trim().length < 2} className="w-full rounded border border-red-700 p-3 font-semibold text-red-800 disabled:opacity-50">
              Rechazar precio
            </button>
          </section>
        )}

        {clientOwns && mandado.compra_estado === 'esperando_confirmacion' && (
          <section className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
            <p className="font-semibold">El chofer registró {formatoPrecio(mandado.monto_mercancia_confirmado)} como monto real. Confírmalo antes de que recoja la compra.</p>
            {mandado.foto_ticket_url && <a className="underline" href={mandado.foto_ticket_url} target="_blank" rel="noreferrer">Revisar ticket</a>}
            <button type="button" onClick={() => void ejecutarAccion('confirmar_compra')} disabled={procesando} className="w-full rounded bg-green-900 p-3 font-semibold text-white disabled:opacity-50">
              Confirmar monto de mercancía
            </button>
          </section>
        )}

        {driverOwns && mandado.estado === 'aceptado' && compra && (
          <section className="space-y-3 rounded-lg bg-white p-4 shadow">
            {mandado.pago_mercancia_metodo === 'efectivo_adelantado' && mandado.pago_mercancia_estado === 'pendiente' && (
              <button type="button" onClick={() => void ejecutarAccion('confirmar_adelanto')} disabled={procesando} className="w-full rounded bg-blue-800 p-3 font-semibold text-white">
                Confirmar que recibí el efectivo adelantado
              </button>
            )}
            {mandado.pago_mercancia_metodo === 'transferencia_comercio' && mandado.comercio_id === null && mandado.pago_mercancia_estado === 'declarado_por_cliente' && (
              <button type="button" onClick={() => void ejecutarAccion('confirmar_transferencia_externa')} disabled={procesando} className="w-full rounded bg-blue-800 p-3 font-semibold text-white">
                Confirmar mercancía entregada por el comercio
              </button>
            )}
            {mandado.pago_mercancia_metodo === 'transferencia_comercio' && mandado.comercio_id !== null && mandado.pago_mercancia_estado === 'pendiente' && (
              <p role="status" className="rounded bg-amber-50 p-3 text-amber-950">
                Esperando confirmación del comercio sobre la transferencia.
              </p>
            )}
            {mandado.compra_estado === 'por_comprar' && (
              <>
                <label className="block text-sm font-medium text-gray-700">
                  Monto real que pagaré en tienda
                  <input type="number" min="0.01" step="0.01" value={montoReal} onChange={event => setMontoReal(event.target.value)} className="mt-1 w-full rounded border p-3" />
                </label>
                <label className="block text-sm font-medium text-gray-700">
                  URL de foto del ticket (opcional)
                  <input type="url" value={fotoUrl} onChange={event => setFotoUrl(event.target.value)} className="mt-1 w-full rounded border p-3" />
                </label>
                <button
                  type="button"
                  onClick={() => void ejecutarAccion('confirmar_monto_compra', { montoMercancia: Number(montoReal), fotoUrl: fotoUrl || undefined })}
                  disabled={procesando || !Number.isFinite(Number(montoReal)) || Number(montoReal) <= 0}
                  className="w-full rounded bg-blue-800 p-3 font-semibold text-white disabled:opacity-50"
                >
                  Enviar monto real para confirmar
                </button>
              </>
            )}
            {mandado.compra_estado === 'esperando_confirmacion' && (
              <p role="status" className="rounded bg-amber-50 p-3 text-amber-950">Esperando que el cliente confirme el monto real.</p>
            )}
          </section>
        )}

        {puedeRecoger && (
          <section className="rounded-lg bg-white p-4 shadow">
            {compra && (
              <label className="mb-3 block text-sm font-medium text-gray-700">
                URL de foto de carga (opcional)
                <input type="url" value={fotoUrl} onChange={event => setFotoUrl(event.target.value)} className="mt-1 w-full rounded border p-3" />
              </label>
            )}
            <button type="button" onClick={() => void ejecutarAccion('recogido', { fotoUrl: fotoUrl || undefined })} disabled={procesando} className="w-full rounded bg-green-800 p-3 font-semibold text-white">
              Confirmar recogida
            </button>
          </section>
        )}

        {driverOwns && mandado.estado === 'recogido' && (
          <button type="button" onClick={() => void ejecutarAccion('en_camino')} disabled={procesando} className="w-full rounded bg-blue-800 p-3 font-semibold text-white">
            Iniciar traslado
          </button>
        )}

        {driverOwns && mandado.estado === 'en_camino' && (
          <section className="space-y-3 rounded-lg bg-white p-4 shadow">
            <label className="block text-sm font-medium text-gray-700">
              URL de foto de entrega (opcional)
              <input type="url" value={fotoUrl} onChange={event => setFotoUrl(event.target.value)} className="mt-1 w-full rounded border p-3" />
            </label>
            {mandado.pago_mercancia_metodo === 'efectivo_adelantado' && (
              <label className="block text-sm font-medium text-gray-700">
                Cambio entregado al cliente
                <input type="number" min="0" step="0.01" value={cambioEntregado} onChange={event => setCambioEntregado(event.target.value)} className="mt-1 w-full rounded border p-3" />
              </label>
            )}
            <label className="block text-sm font-medium text-gray-700">
              Motivo si el cliente no pagó el servicio
              <input value={motivo} onChange={event => setMotivo(event.target.value)} className="mt-1 w-full rounded border p-3" />
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" onClick={() => void ejecutarAccion('entregado', {
                pagoMandadoEstado: 'pagado',
                fotoUrl: fotoUrl || undefined,
                cambioEntregado: cambioEntregado ? Number(cambioEntregado) : undefined,
              })} disabled={procesando} className="rounded bg-green-800 p-3 font-semibold text-white">
                Entregado · ya me pagaron
              </button>
              <button type="button" onClick={() => void ejecutarAccion('entregado', {
                pagoMandadoEstado: 'no_pagado',
                motivo,
                fotoUrl: fotoUrl || undefined,
                cambioEntregado: cambioEntregado ? Number(cambioEntregado) : undefined,
              })} disabled={procesando || motivo.trim().length < 2} className="rounded bg-red-700 p-3 font-semibold text-white">
                Entregado · no me pagó
              </button>
            </div>
          </section>
        )}

        {puedeCancelar && (clientOwns || driverOwns) && (
          <section className="space-y-2 rounded-lg border border-red-200 bg-white p-4">
            <label className="block text-sm font-medium text-gray-700">
              Motivo de cancelación
              <input value={motivo} onChange={event => setMotivo(event.target.value)} className="mt-1 w-full rounded border p-3" />
            </label>
            <button type="button" onClick={() => void ejecutarAccion('cancelar', { motivo })} disabled={procesando || motivo.trim().length < 2} className="w-full rounded border border-red-700 p-3 font-semibold text-red-800 disabled:opacity-50">
              Cancelar mandado
            </button>
          </section>
        )}

        {error && <p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
        {mensaje && <p role="status" className="rounded bg-green-50 p-3 text-green-800">{mensaje}</p>}
      </main>
    </div>
  );
};
