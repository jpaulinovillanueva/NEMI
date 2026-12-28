import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { soporteService } from '../../services/soporte';
import { NavBar } from '../common/NavBar';
import { Loading } from '../common/States';
import { ConfirmModal } from '../common/ConfirmModal';

interface SOSEvento {
  id: string;
  origen_id: string;
  origen_tipo: string;
  estado: 'abierto' | 'en_proceso' | 'cancelacion_solicitada' | 'resuelto' | 'cancelado';
  lat: number;
  lng: number;
  creado_en: string;
  resuelto_por?: string;
  fecha_resolucion?: string;
  notas_soporte?: string;
}

export const ManejadorSOS: React.FC = () => {
  const { usuario } = useAuth();
  const [sosEventos, setSOSEventos] = useState<SOSEvento[]>([]);
  const [loading, setLoading] = useState(true);
  const [actualizando, setActualizando] = useState(false);
  const [error, setError] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<string>('abierto');
  const [sosSeleccionado, setSOSSeleccionado] = useState<SOSEvento | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [notasResolucion, setNotasResolucion] = useState('');
  const [atendiendoId, setAtendiendoId] = useState<string | null>(null);

  const cargarSOS = useCallback(async () => {
    try {
      setError('');

      let query = supabase
        .from('sos_eventos')
        .select(`
          id,
          origen_id,
          origen_tipo,
          estado,
          lat,
          lng,
          creado_en,
          resuelto_por,
          fecha_resolucion,
          notas_soporte
        `);

      if (filtroEstado !== 'todos') {
        query = query.eq('estado', filtroEstado);
      }

      const { data, error: dbError } = await query.order('creado_en', { ascending: false });

      if (dbError) throw dbError;

      setSOSEventos((data || []) as unknown as SOSEvento[]);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando SOS';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  }, [filtroEstado]);

  useEffect(() => {
    if (!usuario) return;
    cargarSOS();
    const interval = setInterval(cargarSOS, 10000);
    return () => clearInterval(interval);
  }, [usuario, cargarSOS]);

  const handleResolverSOS = async () => {
    if (!usuario || !sosSeleccionado) return;

    setActualizando(true);

    try {
      setError('');

      await soporteService.transicionarSOS(sosSeleccionado.id, 'resolver', notasResolucion);

      await cargarSOS();
      setShowConfirm(false);
      setSOSSeleccionado(null);
      setNotasResolucion('');
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error resolviendo SOS';
      setError(mensaje);
    } finally {
      setActualizando(false);
    }
  };

  const handleAtenderSOS = async (sos: SOSEvento) => {
    setAtendiendoId(sos.id);
    setError('');

    try {
      await soporteService.transicionarSOS(sos.id, 'atender');
      await cargarSOS();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error tomando el evento SOS');
    } finally {
      setAtendiendoId(null);
    }
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Manejo de SOS" />
        <Loading mensaje="Cargando eventos SOS..." />
      </div>
    );
  }

  const sosAbiertos = sosEventos.filter(s => ['abierto', 'cancelacion_solicitada'].includes(s.estado)).length;
  const estadosFiltro = [
    { id: 'abierto', label: 'Abiertos' },
    { id: 'en_proceso', label: 'En proceso' },
    { id: 'cancelacion_solicitada', label: 'Cancelación solicitada' },
    { id: 'resuelto', label: 'Resueltos' },
    { id: 'cancelado', label: 'Cancelados' },
    { id: 'todos', label: 'Todos' },
  ];

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Eventos SOS" />

      <div className="max-w-6xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-green-900 mb-2">🆘 Gestión de Emergencias</h1>
              <p className="text-gray-600">Monitorea y resuelve eventos SOS</p>
            </div>
            {sosAbiertos > 0 && (
              <div className="bg-red-100 text-red-700 font-bold px-4 py-2 rounded-lg text-2xl animate-pulse">
                {sosAbiertos} SOS {sosAbiertos === 1 ? 'abierto' : 'abiertos'}
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p role="alert" className="text-red-700 font-semibold">❌ {error}</p>
            <button type="button" onClick={() => void cargarSOS()} className="mt-2 underline">
              Reintentar
            </button>
          </div>
        )}

        {/* Filtros */}
        <div className="bg-white rounded-lg shadow-md p-4">
          <label className="block text-sm font-bold text-gray-700 mb-2">Filtrar por Estado:</label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {estadosFiltro.map(({ id: estado, label }) => (
              <button
                key={estado}
                onClick={() => setFiltroEstado(estado)}
                className={`py-2 px-2 rounded-lg font-semibold text-sm transition ${
                  filtroEstado === estado
                    ? 'bg-green-900 text-white'
                    : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Lista de SOS */}
        {sosEventos.length > 0 ? (
          <div className="space-y-4">
            {sosEventos.map(sos => (
              <div
                key={sos.id}
                className={`rounded-lg shadow-md p-6 hover:shadow-lg transition border-l-4 ${
                  sos.estado === 'abierto'
                    ? 'bg-red-50 border-red-600'
                    : ['en_proceso', 'cancelacion_solicitada'].includes(sos.estado)
                    ? 'bg-yellow-50 border-yellow-600'
                    : sos.estado === 'resuelto'
                    ? 'bg-green-50 border-green-600'
                    : 'bg-gray-50 border-gray-500'
                }`}
              >
                <div className="space-y-4">
                  {/* Encabezado */}
                  <div className="flex items-start justify-between">
                    <div>
                      <h2 className="text-xl font-bold text-gray-800">
                        {sos.estado === 'abierto' && '🔴'}
                        {sos.estado === 'en_proceso' && '🟡'}
                        {sos.estado === 'cancelacion_solicitada' && '🟠'}
                        {sos.estado === 'resuelto' && '🟢'}
                        {sos.estado === 'cancelado' && '⚪'}{' '}
                        SOS #{sos.id.slice(0, 8)}
                      </h2>
                      <p className="text-gray-600 mt-1">
                        ({sos.origen_tipo}) · {sos.origen_id.slice(0, 8).toUpperCase()}
                      </p>
                    </div>

                    <div className="text-right">
                      <span className={`px-3 py-1 rounded-full text-sm font-bold text-white block mb-2 ${
                        sos.estado === 'abierto'
                          ? 'bg-red-600'
                          : ['en_proceso', 'cancelacion_solicitada'].includes(sos.estado)
                          ? 'bg-yellow-600'
                          : sos.estado === 'resuelto'
                          ? 'bg-green-600'
                          : 'bg-gray-500'
                      }`}>
                        {sos.estado.replace(/_/g, ' ').toUpperCase()}
                      </span>
                      <p className="text-xs text-gray-600">
                        {new Date(sos.creado_en).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {/* Ubicación */}
                  <div className="bg-white rounded-lg p-4">
                    <p className="text-sm font-bold text-gray-700 mb-2">📍 Ubicación del Evento</p>
                    <div className="bg-gray-50 rounded p-2 font-mono text-sm">
                      <p>{sos.lat.toFixed(6)}, {sos.lng.toFixed(6)}</p>
                      <a
                        href={`https://maps.google.com/?q=${sos.lat},${sos.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline text-xs mt-1 inline-block"
                      >
                        Abrir en Google Maps
                      </a>
                    </div>
                  </div>

                  {/* Notas */}
                  {sos.notas_soporte && (
                    <div className="bg-blue-50 rounded-lg p-4 border border-blue-200">
                      <p className="text-sm font-bold text-blue-900 mb-2">📝 Notas</p>
                      <p className="text-gray-700">{sos.notas_soporte}</p>
                    </div>
                  )}

                  {/* Info resolución */}
                  {sos.estado === 'resuelto' && (
                    <div className="bg-green-50 rounded-lg p-4 border border-green-200">
                      <p className="text-sm font-bold text-green-900 mb-1">✅ Resuelto por: Soporte</p>
                      <p className="text-xs text-gray-600">
                        {new Date(sos.fecha_resolucion || '').toLocaleString()}
                      </p>
                    </div>
                  )}

                  {/* Botones acción */}
                  {sos.estado === 'abierto' && (
                    <button
                      onClick={() => void handleAtenderSOS(sos)}
                      disabled={atendiendoId === sos.id || actualizando}
                      className="w-full bg-green-900 text-white font-bold py-2 rounded-lg hover:bg-green-800 transition disabled:opacity-50"
                    >
                      {atendiendoId === sos.id ? 'Tomando evento...' : 'Atender evento'}
                    </button>
                  )}
                  {['en_proceso', 'cancelacion_solicitada'].includes(sos.estado) && (
                    <button
                      onClick={() => {
                        setSOSSeleccionado(sos);
                        setShowConfirm(true);
                      }}
                      disabled={actualizando || atendiendoId === sos.id}
                      className="w-full bg-green-900 text-white font-bold py-2 rounded-lg hover:bg-green-800 transition disabled:opacity-50"
                    >
                      Resolver emergencia
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-green-50 border border-green-200 rounded-lg p-6 text-center">
            <p className="text-green-700 font-semibold">✅ Sin eventos SOS en este estado</p>
          </div>
        )}
      </div>

      {/* Modal resolución */}
      {sosSeleccionado && showConfirm && (
          <ConfirmModal
            mostrar
            titulo="Resolver Emergencia SOS"
            mensaje={`¿Marcar el SOS de ${sosSeleccionado.origen_tipo} (${sosSeleccionado.origen_id.slice(0, 8)}) como resuelto?`}
            onConfirmar={handleResolverSOS}
            onCancelar={() => {
              setShowConfirm(false);
              setSOSSeleccionado(null);
              setNotasResolucion('');
            }}
            cargando={actualizando}
          >
            <label htmlFor="sos-resolution-notes" className="block text-sm font-bold text-gray-700 mb-3">
              Notas de Resolución (Opcional)
            </label>
            <textarea
              id="sos-resolution-notes"
              value={notasResolucion}
              onChange={event => setNotasResolucion(event.target.value)}
              placeholder="Descripción de lo que sucedió y cómo se resolvió..."
              maxLength={500}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none resize-none h-24 mb-3"
            />
            <p className="text-gray-500 text-xs mt-2">{notasResolucion.length}/500 caracteres</p>
          </ConfirmModal>
      )}
    </div>
  );
};
