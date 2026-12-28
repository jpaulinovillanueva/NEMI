import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { soporteService } from '../../services/soporte';
import { NavBar } from '../common/NavBar';
import { Loading, ErrorState } from '../common/States';
import type { Incidencia } from '../../types/database';

interface NotaInterna {
  id: string;
  usuario_id: string;
  contenido: string;
  creado_en: string;
}

export const IncidenciaDetalle: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [incidencia, setIncidencia] = useState<Incidencia | null>(null);
  const [notasInternas, setNotasInternas] = useState<NotaInterna[]>([]);
  const [nota, setNota] = useState<string>('');
  const [visibilidadNota, setVisibilidadNota] = useState<'publica' | 'interna'>('interna');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actualizando, setActualizando] = useState(false);
  const [nuevoEstado, setNuevoEstado] = useState<string>('');

  const cargarIncidencia = useCallback(async () => {
    if (!id) return;
    
    try {
      setError(null);
      const { data, error: err } = await supabase
        .from('incidencias')
        .select('*')
        .eq('id', id)
        .single();

      if (err) throw err;
      setIncidencia(data);
      setNuevoEstado(data.estado);
      setNotasInternas(await soporteService.obtenerNotasInternas(id));
    } catch (err) {
      console.error('Error cargando incidencia:', err);
      setError('Error al cargar incidencia');
    } finally {
      setCargando(false);
    }
  }, [id]);

  useEffect(() => {
    if (id) {
      cargarIncidencia();
    }
  }, [id, cargarIncidencia]);

  const agregarNota = async () => {
    if (!nota.trim() || !id) return;

    try {
      setActualizando(true);
      setError(null);

      if (visibilidadNota === 'interna') {
        await soporteService.agregarNotaInternaIncidencia(id, nota);
      } else {
        await soporteService.agregarNotaIncidencia(id, nota);
      }

      setNota('');
      await cargarIncidencia();
    } catch (err) {
      console.error('Error agregando nota:', err);
      setError('Error al agregar nota');
    } finally {
      setActualizando(false);
    }
  };

  const cambiarEstado = async () => {
    if (!id || nuevoEstado === incidencia?.estado) return;

    try {
      setActualizando(true);
      setError(null);

      const { error: err } = await supabase
        .from('incidencias')
        .update({
          estado: nuevoEstado,
          actualizado_en: new Date().toISOString(),
        })
        .eq('id', id);

      if (err) throw err;
      await cargarIncidencia();
    } catch (err) {
      console.error('Error cambiando estado:', err);
      setError('Error al cambiar estado');
    } finally {
      setActualizando(false);
    }
  };

  if (cargando) return <Loading />;
  if (!incidencia) {
    return (
      <div>
        <ErrorState
          titulo="Incidencia no encontrada"
          mensaje={error || 'No se encontró la incidencia.'}
        />
        <button type="button" onClick={() => void cargarIncidencia()} className="mx-auto mt-3 block underline">
          Reintentar
        </button>
      </div>
    );
  }

  const getUrgenciaColor = (urgencia: string) => {
    switch (urgencia) {
      case 'critica':
        return 'bg-red-500 text-white';
      case 'alta':
        return 'bg-red-400 text-white';
      case 'media':
        return 'bg-amber-400 text-gray-900';
      case 'baja':
        return 'bg-yellow-300 text-gray-900';
      default:
        return 'bg-gray-300 text-gray-900';
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Detalles de incidencia" mostrarRetorno={true} />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-800">
                {incidencia.tipo.toUpperCase()}
              </h1>
              <p className="text-sm text-gray-500" aria-label="Identificador de incidencia">
                Folio: {incidencia.id.slice(0, 8).toUpperCase()}
              </p>
            </div>
            {incidencia.urgencia && (
              <span className={`px-4 py-2 rounded-lg text-lg font-bold ${getUrgenciaColor(incidencia.urgencia)}`}>
                {incidencia.urgencia.toUpperCase()}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-sm text-gray-500">Estado</p>
              <p className="font-semibold text-gray-800">{incidencia.estado}</p>
            </div>
            <div>
              <p className="text-sm text-gray-500">Creada</p>
              <p className="font-semibold text-gray-800">
                {new Date(incidencia.creado_en).toLocaleDateString('es-MX')}
              </p>
            </div>
            <div>
              <p className="text-sm text-gray-500">Tipo</p>
              <p className="font-semibold text-gray-800">{incidencia.tipo}</p>
            </div>
            <div>
              <p className="text-sm text-gray-500">Origen</p>
              <p className="font-semibold text-gray-800">{incidencia.origen_tipo}</p>
            </div>
          </div>
        </div>

        {/* Descripción */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="font-bold text-lg text-gray-800 mb-3">📝 Descripción</h2>
          <p className="text-gray-700 whitespace-pre-wrap">{incidencia.descripcion}</p>
        </div>

        {/* Error */}
        {error && (
          <div role="alert" className="bg-red-50 border border-red-300 text-red-800 px-4 py-3 rounded-lg text-sm">
            {error}
          </div>
        )}

        {/* Cambiar estado */}
        <div className="bg-white rounded-lg shadow-md p-6 space-y-3">
          <h2 className="font-bold text-lg text-gray-800">🔄 Cambiar Estado</h2>
          <div className="flex gap-2">
            <label htmlFor="incident-state" className="sr-only">Estado de incidencia</label>
            <select
              id="incident-state"
              value={nuevoEstado}
              onChange={(e) => setNuevoEstado(e.target.value)}
              className="flex-1 border border-gray-300 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-green-900"
            >
              <option value="abierta">Abierta</option>
              <option value="en_revision">En Revisión</option>
              <option value="resuelta">Resuelta</option>
              <option value="cerrada">Cerrada</option>
            </select>
            <button
              onClick={cambiarEstado}
              disabled={actualizando || nuevoEstado === incidencia.estado}
              className="bg-blue-600 text-white px-6 py-2 rounded-lg font-semibold hover:bg-blue-700 transition disabled:opacity-50"
            >
              Actualizar
            </button>
          </div>
        </div>

        {/* Notas */}
        <div className="bg-white rounded-lg shadow-md p-6 space-y-3">
          <h2 className="font-bold text-lg text-gray-800">💬 Notas</h2>
          
          <div className="space-y-2">
            <label htmlFor="incident-note" className="sr-only">Nota de soporte</label>
            <textarea
              id="incident-note"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Agregar una nota..."
              className="w-full border border-gray-300 rounded-lg p-3 resize-none focus:outline-none focus:ring-2 focus:ring-green-900"
              rows={3}
              maxLength={1000}
            />
            <label htmlFor="incident-note-visibility" className="block text-sm font-semibold text-gray-700">
              Visibilidad de la nota
            </label>
            <select
              id="incident-note-visibility"
              value={visibilidadNota}
              onChange={event => setVisibilidadNota(event.target.value as 'publica' | 'interna')}
              disabled={actualizando}
              className="w-full border border-gray-300 rounded-lg p-2"
            >
              <option value="interna">Interna (solo soporte)</option>
              <option value="publica">Visible para el reportante</option>
            </select>
            <div className="flex justify-between items-center">
              <p className="text-xs text-gray-500">{nota.length}/1000</p>
              <button
                onClick={agregarNota}
                disabled={!nota.trim() || actualizando}
                className="bg-green-900 text-white px-4 py-2 rounded-lg font-semibold hover:bg-green-800 transition disabled:opacity-50"
              >
                Agregar nota
              </button>
            </div>
          </div>

          {(incidencia.notas_soporte?.length > 0 || notasInternas.length > 0) && (
            <div className="mt-4 space-y-2 border-t border-gray-200 pt-4">
              {incidencia.notas_soporte?.map((n, idx) => (
                <div key={idx} className="bg-gray-50 p-3 rounded-lg">
                  <p className="text-xs text-gray-500">
                    {n.usuario || n.usuario_id} · Visible para el reportante · {new Date(n.fecha).toLocaleString('es-MX')}
                  </p>
                  <p className="text-gray-700 mt-2">{n.contenido}</p>
                </div>
              ))}
              {notasInternas.map(n => (
                <div key={n.id} className="bg-amber-50 p-3 rounded-lg border border-amber-200">
                  <p className="text-xs text-amber-900">
                    Nota interna · {n.usuario_id} · {new Date(n.creado_en).toLocaleString('es-MX')}
                  </p>
                  <p className="text-gray-700 mt-2">{n.contenido}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
