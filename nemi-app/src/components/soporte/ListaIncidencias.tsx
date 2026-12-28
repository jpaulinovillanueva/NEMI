import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { NavBar } from '../common/NavBar';
import { Loading, EmptyState, ErrorState } from '../common/States';
import type { Incidencia } from '../../types/database';

interface IncidenciaConDetalles extends Incidencia {
  origen_nombre?: string;
  tipo_label?: string;
}

type FiltroEstado = 'todas' | 'abiertas' | 'resueltas';
type FiltroUrgencia = 'todas' | 'critica' | 'alta' | 'media' | 'baja';

const FILTROS_ESTADO: FiltroEstado[] = ['todas', 'abiertas', 'resueltas'];
const FILTROS_URGENCIA: FiltroUrgencia[] = ['todas', 'critica', 'alta', 'media', 'baja'];

export const ListaIncidencias: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const [incidencias, setIncidencias] = useState<IncidenciaConDetalles[]>([]);
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstado>('abiertas');
  const [filtroUrgencia, setFiltroUrgencia] = useState<FiltroUrgencia>('todas');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarIncidencias = useCallback(async () => {
    if (!perfil || !usuario) return;
    
    try {
      setCargando(true);
      setError(null);

      let query = supabase
        .from('incidencias')
        .select('*')
        .order('urgencia', { ascending: false })
        .order('creado_en', { ascending: false });

      // Filtro por estado
      if (filtroEstado === 'abiertas') {
        query = query.in('estado', ['abierta', 'en_revision']);
      } else if (filtroEstado === 'resueltas') {
        query = query.in('estado', ['resuelta', 'cerrada']);
      }

      // Filtro por urgencia
      if (filtroUrgencia !== 'todas') {
        query = query.eq('urgencia', filtroUrgencia);
      }

      const { data, error: err } = await query.limit(100);

      if (err) throw err;
      setIncidencias(data || []);
    } catch (err) {
      console.error('Error cargando incidencias:', err);
      setError('Error al cargar incidencias');
    } finally {
      setCargando(false);
    }
  }, [perfil, usuario, filtroEstado, filtroUrgencia]);

  useEffect(() => {
    cargarIncidencias();
  }, [cargarIncidencias]);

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

  const getEstadoIcono = (estado: string) => {
    switch (estado) {
      case 'abierta':
        return '🔴';
      case 'en_revision':
        return '🟡';
      case 'resuelta':
        return '🟢';
      case 'cerrada':
        return '⚫';
      default:
        return '❓';
    }
  };

  if (cargando) return <Loading />;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Incidencias" mostrarRetorno={false} />

      <div className="max-w-4xl mx-auto p-4 space-y-4">
        {/* Filtros */}
        <div className="bg-white rounded-lg shadow-md p-4 space-y-3">
          <div>
            <label className="block text-sm font-semibold text-gray-800 mb-2">Estado</label>
            <div className="flex gap-2 flex-wrap">
              {FILTROS_ESTADO.map(est => (
                <button
                  key={est}
                  onClick={() => setFiltroEstado(est)}
                  className={`px-4 py-2 rounded font-semibold transition ${
                    filtroEstado === est
                      ? 'bg-green-900 text-white'
                      : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
                  }`}
                >
                  {est === 'todas' && 'Todas'}
                  {est === 'abiertas' && 'Abiertas'}
                  {est === 'resueltas' && 'Resueltas'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-800 mb-2">Urgencia</label>
            <div className="flex gap-2 flex-wrap">
              {FILTROS_URGENCIA.map(urg => (
                <button
                  key={urg}
                  onClick={() => setFiltroUrgencia(urg)}
                  className={`px-4 py-2 rounded font-semibold text-sm transition ${
                    filtroUrgencia === urg
                      ? 'bg-green-900 text-white'
                      : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
                  }`}
                >
                  {urg.charAt(0).toUpperCase() + urg.slice(1)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Error */}
        {error && (
          <ErrorState 
            titulo="Error"
            mensaje={error}
            onReintentar={cargarIncidencias}
          />
        )}

        {/* Lista */}
        {incidencias.length === 0 ? (
          <EmptyState 
            titulo="Sin incidencias"
            mensaje={`No hay incidencias ${filtroEstado}`}
          />
        ) : (
          <div className="space-y-3">
            {incidencias.map(incidencia => (
              <button
                type="button"
                key={incidencia.id}
                onClick={() => navigate(`/soporte/incidencia/${incidencia.id}`)}
                className="w-full text-left bg-white p-4 rounded-lg shadow hover:shadow-lg transition border-l-4 border-gray-400"
              >
                <div className="flex justify-between items-start mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">{getEstadoIcono(incidencia.estado)}</span>
                    <div>
                      <h3 className="font-bold text-gray-800">
                        {incidencia.tipo.toUpperCase()}
                      </h3>
                      <p className="text-xs text-gray-500">
                        {new Date(incidencia.creado_en).toLocaleDateString('es-MX')}
                      </p>
                    </div>
                  </div>
                  {incidencia.urgencia && (
                    <span className={`px-3 py-1 rounded text-sm font-semibold ${getUrgenciaColor(incidencia.urgencia)}`}>
                      {incidencia.urgencia.toUpperCase()}
                    </span>
                  )}
                </div>

                <p className="text-gray-700 mb-3 line-clamp-2">{incidencia.descripcion}</p>

                <div className="flex justify-between items-center pt-2 border-t border-gray-200 text-sm">
                  <span className={`px-2 py-1 rounded text-xs font-semibold ${
                    incidencia.estado === 'abierta' ? 'bg-red-100 text-red-800' :
                    incidencia.estado === 'en_revision' ? 'bg-yellow-100 text-yellow-800' :
                    incidencia.estado === 'resuelta' ? 'bg-green-100 text-green-800' :
                    'bg-gray-100 text-gray-800'
                  }`}>
                    {incidencia.estado}
                  </span>
                  {incidencia.asignado_a && (
                    <span className="text-gray-500">👤 Asignada</span>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
