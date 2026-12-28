import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  cancelacionesService,
  describirMotivoBloqueo,
  formatearFechaHora,
  traducirErrorCancelacion,
  type CancelacionRegion,
  type RegistroAuditoria,
  type ResumenCancelaciones,
  type ViajeBloqueado,
} from '../../services/cancelaciones';
import { NavBar } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';
import { Loading } from '../common/States';

type Accion =
  | { tipo: 'revertir'; cancelacion: CancelacionRegion }
  | { tipo: 'resolver'; viaje: ViajeBloqueado };

const ACCIONES_AUDITORIA: Record<string, string> = {
  cancelacion_revertida: 'Cancelación revertida',
  viaje_resuelto_bloqueado: 'Viaje bloqueado cancelado por soporte',
};

function estadoCancelacion(cancelacion: CancelacionRegion): string {
  if (cancelacion.revertida) return 'Revertida';
  return cancelacion.atribuible ? 'Atribuible' : 'No atribuible';
}

export const GestionCasosCancelacion: React.FC = () => {
  const [cancelaciones, setCancelaciones] = useState<CancelacionRegion[]>([]);
  const [viajes, setViajes] = useState<ViajeBloqueado[]>([]);
  const [auditoria, setAuditoria] = useState<RegistroAuditoria[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState('');
  const [seleccion, setSeleccion] = useState<CancelacionRegion | null>(null);
  const [resumen, setResumen] = useState<ResumenCancelaciones | null>(null);
  const [viajeSeleccionado, setViajeSeleccionado] = useState<ViajeBloqueado | null>(null);
  const [motivo, setMotivo] = useState('');
  const [accion, setAccion] = useState<Accion | null>(null);
  const [enviando, setEnviando] = useState(false);
  const bloqueo = useRef(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      const [listaCancelaciones, listaViajes, listaAuditoria] = await Promise.all([
        cancelacionesService.listarCancelacionesRegion(30),
        cancelacionesService.listarViajesBloqueados(),
        cancelacionesService.listarAuditoria(),
      ]);
      setCancelaciones(listaCancelaciones);
      setViajes(listaViajes);
      setAuditoria(listaAuditoria);
    } catch (err) {
      setError(traducirErrorCancelacion(err));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  const revisar = async (cancelacion: CancelacionRegion) => {
    setSeleccion(cancelacion);
    setViajeSeleccionado(null);
    setMotivo('');
    setResultado('');
    setResumen(null);
    try {
      setResumen(await cancelacionesService.obtenerResumen(cancelacion.usuario_id));
    } catch (err) {
      setError(traducirErrorCancelacion(err));
    }
  };

  const elegirViaje = (viaje: ViajeBloqueado) => {
    setViajeSeleccionado(viaje);
    setSeleccion(null);
    setResumen(null);
    setMotivo('');
    setResultado('');
  };

  const confirmar = async () => {
    if (!accion || bloqueo.current) return;
    bloqueo.current = true;
    setEnviando(true);
    setError('');
    try {
      if (accion.tipo === 'revertir') {
        const antes = resumen;
        await cancelacionesService.revertir(accion.cancelacion.id, motivo);
        const despues = await cancelacionesService.obtenerResumen(accion.cancelacion.usuario_id);
        setResumen(despues);
        const levantada = Boolean(antes?.pausa_activa && despues && !despues.pausa_activa);
        setResultado(
          `Cancelación revertida. Contador vigente: ${despues?.contador_vigente ?? 'no disponible'}.`
          + (levantada ? ' La pausa por cancelaciones fue retirada.' : despues?.pausa_activa ? ' La pausa permanece hasta su vencimiento.' : ''),
        );
        setSeleccion(null);
      } else {
        await cancelacionesService.resolverViajeBloqueado(accion.viaje.viaje_id, motivo);
        setResultado('El viaje bloqueado fue cancelado administrativamente.');
        setViajeSeleccionado(null);
      }
      setMotivo('');
      setAccion(null);
      await cargar();
    } catch (err) {
      setError(traducirErrorCancelacion(err));
      setAccion(null);
    } finally {
      bloqueo.current = false;
      setEnviando(false);
    }
  };

  const motivoValido = motivo.trim().length > 0;

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Casos de cancelación" />
      <main className="max-w-6xl mx-auto p-4 space-y-6">
        <div className="bg-white rounded-lg shadow-md p-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-green-900">Revisión de cancelaciones y viajes bloqueados</h1>
            <p className="text-gray-600">Solo se muestran casos de tu región.</p>
          </div>
          <Link to="/soporte/cancelaciones" className="underline text-green-900">Ver análisis</Link>
        </div>

        {error && <div role="alert" className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">{error}</div>}
        {resultado && <div role="status" className="bg-green-50 border border-green-200 rounded-lg p-4 text-green-800">{resultado}</div>}
        {cargando && <Loading mensaje="Cargando casos..." />}

        {!cargando && (
          <>
            <section aria-labelledby="titulo-cancelaciones" className="bg-white rounded-lg shadow-md p-6 space-y-3">
              <h2 id="titulo-cancelaciones" className="text-lg font-bold text-green-900">Cancelaciones de los últimos 30 días</h2>
              {cancelaciones.length === 0 && <p className="text-gray-600">No hay cancelaciones registradas.</p>}
              <ul className="space-y-2">
                {cancelaciones.map(cancelacion => (
                  <li key={cancelacion.id} className="border rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-gray-800">{cancelacion.perfiles?.nombre || 'Usuario'}</p>
                      <p className="text-sm text-gray-600">
                        {formatearFechaHora(cancelacion.creado_en)} · {cancelacion.motivo} · {estadoCancelacion(cancelacion)}
                      </p>
                    </div>
                    {cancelacion.atribuible && !cancelacion.revertida && (
                      <button
                        type="button"
                        onClick={() => void revisar(cancelacion)}
                        aria-label={`Revisar cancelación de ${cancelacion.perfiles?.nombre || 'usuario'}`}
                        className="px-3 py-2 border border-green-900 text-green-900 rounded-lg"
                      >
                        Revisar
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            {seleccion && (
              <section aria-labelledby="titulo-revision" className="bg-white rounded-lg shadow-md p-6 space-y-3">
                <h2 id="titulo-revision" className="text-lg font-bold text-green-900">Revisión de cancelación</h2>
                {resumen ? (
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    <dt className="font-semibold">Contador vigente</dt><dd>{resumen.contador_vigente}</dd>
                    <dt className="font-semibold">Nivel vigente</dt><dd>{resumen.nivel_vigente}</dd>
                    <dt className="font-semibold">Pausa</dt>
                    <dd>{resumen.pausa_activa ? `Activa hasta ${formatearFechaHora(resumen.pausa_hasta)}` : 'Sin pausa activa'}</dd>
                  </dl>
                ) : <p className="text-gray-600">Consultando estado vigente...</p>}
                <label htmlFor="motivo-reversion" className="block text-sm font-semibold">Motivo de la reversión *</label>
                <textarea
                  id="motivo-reversion"
                  value={motivo}
                  onChange={event => setMotivo(event.target.value)}
                  maxLength={255}
                  rows={3}
                  className="w-full border border-gray-300 rounded-lg p-2"
                />
                <button
                  type="button"
                  disabled={!motivoValido || enviando}
                  onClick={() => setAccion({ tipo: 'revertir', cancelacion: seleccion })}
                  className="px-4 py-2 bg-green-900 text-white rounded-lg disabled:opacity-50"
                >
                  Revertir atribución
                </button>
              </section>
            )}

            <section aria-labelledby="titulo-bloqueados" className="bg-white rounded-lg shadow-md p-6 space-y-3">
              <h2 id="titulo-bloqueados" className="text-lg font-bold text-green-900">Viajes bloqueados</h2>
              {viajes.length === 0 && <p className="text-gray-600">No hay viajes bloqueados.</p>}
              <ul className="space-y-2">
                {viajes.map(viaje => (
                  <li key={viaje.viaje_id} className="border rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-gray-800">Viaje {viaje.viaje_id.slice(0, 8)} · {viaje.estado}</p>
                      <p className="text-sm text-gray-600">{describirMotivoBloqueo(viaje.motivo_bloqueo)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => elegirViaje(viaje)}
                      aria-label={`Resolver viaje ${viaje.viaje_id.slice(0, 8)}`}
                      className="px-3 py-2 border border-red-700 text-red-700 rounded-lg"
                    >
                      Resolver
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            {viajeSeleccionado && (
              <section aria-labelledby="titulo-resolver" className="bg-white rounded-lg shadow-md p-6 space-y-3">
                <h2 id="titulo-resolver" className="text-lg font-bold text-green-900">Cancelación administrativa</h2>
                <p className="text-sm text-gray-700">{describirMotivoBloqueo(viajeSeleccionado.motivo_bloqueo)}. El viaje se cancelará sin modificar precios ni participantes.</p>
                <label htmlFor="motivo-resolucion" className="block text-sm font-semibold">Razón de la resolución *</label>
                <textarea
                  id="motivo-resolucion"
                  value={motivo}
                  onChange={event => setMotivo(event.target.value)}
                  maxLength={400}
                  rows={3}
                  className="w-full border border-gray-300 rounded-lg p-2"
                />
                <button
                  type="button"
                  disabled={!motivoValido || enviando}
                  onClick={() => setAccion({ tipo: 'resolver', viaje: viajeSeleccionado })}
                  className="px-4 py-2 bg-red-700 text-white rounded-lg disabled:opacity-50"
                >
                  Cancelar viaje administrativamente
                </button>
              </section>
            )}

            <section aria-labelledby="titulo-auditoria" className="bg-white rounded-lg shadow-md p-6 space-y-3">
              <h2 id="titulo-auditoria" className="text-lg font-bold text-green-900">Auditoría reciente</h2>
              {auditoria.length === 0 && <p className="text-gray-600">Sin acciones registradas.</p>}
              <ul className="space-y-2">
                {auditoria.map(registro => (
                  <li key={registro.id} className="text-sm text-gray-700 border-b pb-2">
                    {formatearFechaHora(registro.creado_en)} · {ACCIONES_AUDITORIA[registro.accion] ?? registro.accion}
                    {typeof registro.detalles?.motivo === 'string' ? ` · ${registro.detalles.motivo}` : ''}
                    {typeof registro.detalles?.razon === 'string' ? ` · ${registro.detalles.razon}` : ''}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>

      <ConfirmModal
        titulo={accion?.tipo === 'revertir' ? '¿Revertir esta cancelación?' : '¿Cancelar este viaje?'}
        mensaje={accion?.tipo === 'revertir'
          ? 'Se recalculará el contador vigente y, si queda por debajo de cinco, se retirará la pausa. La acción queda auditada.'
          : 'El viaje se cancelará de forma administrativa y la acción quedará auditada.'}
        mostrar={accion !== null}
        cargando={enviando}
        onConfirmar={() => void confirmar()}
        onCancelar={() => setAccion(null)}
        textoBtnConfirmar="Confirmar"
        textoBtnCancelar="Volver"
        tipo="advertencia"
      />
    </div>
  );
};
