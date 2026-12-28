import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { NavBar } from '../common/NavBar';
import { Loading, EmptyState, ErrorState } from '../common/States';
import type { Incidencia } from '../../types/database';

interface IncidenciaRegional extends Incidencia {
  urgencia: 'baja' | 'media' | 'alta' | 'critica';
}

interface EventoSOSRegional {
  id: string;
  origen_id: string;
  origen_tipo: 'pasajero' | 'chofer';
  lat: number;
  lng: number;
  descripcion: string | null;
  creado_en: string;
}

export const SoporteDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const [incidencias, setIncidencias] = useState<IncidenciaRegional[]>([]);
  const [sosEventos, setSosEventos] = useState<EventoSOSRegional[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarDatos = useCallback(async () => {
    if (!perfil || !usuario) return;

    try {
      setCargando(true);
      setError(null);

      // Cargar incidencias asignadas a este soporte
      const { data: incids, error: err1 } = await supabase
        .from('incidencias')
        .select('*')
        .or(`asignado_a.eq.${perfil.id},asignado_a.is.null`)
        .order('urgencia', { ascending: false })
        .order('creado_en', { ascending: false })
        .limit(50);

      if (err1) throw err1;
      setIncidencias(incids || []);

      // Cargar eventos SOS en la región del soporte
      const { data: sos, error: err2 } = await supabase
        .from('sos_eventos')
        .select('*')
        .order('creado_en', { ascending: false })
        .limit(20);

      if (err2) throw err2;
      setSosEventos(sos || []);
    } catch (err) {
      console.error('Error cargando datos:', err);
      setError('Error al cargar datos');
    } finally {
      setCargando(false);
    }
  }, [perfil, usuario]);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  if (cargando) return <Loading />;

  const incidenciasAbiertas = incidencias.filter(i => i.estado === 'abierta').length;
  const sosAbiertos = sosEventos.length;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="🛠️ Soporte" mostrarRetorno={false} />

      <div className="max-w-2xl mx-auto p-6 space-y-6">
        {/* Panel de alertas */}
        <div className="grid grid-cols-2 gap-4">
          <div className={`p-4 rounded-lg text-center ${
            incidenciasAbiertas > 0 ? 'bg-orange-100 border border-orange-300' : 'bg-gray-100'
          }`}>
            <p className="text-sm font-semibold text-gray-600">Incidencias abiertas</p>
            <p className="text-3xl font-bold">{incidenciasAbiertas}</p>
          </div>
          <div className={`p-4 rounded-lg text-center ${
            sosAbiertos > 0 ? 'bg-red-100 border border-red-300' : 'bg-gray-100'
          }`}>
            <p className="text-sm font-semibold text-gray-600">SOS activos</p>
            <p className="text-3xl font-bold">{sosAbiertos}</p>
          </div>
        </div>

        {/* Eventos SOS críticos */}
        {sosAbiertos > 0 && (
          <div className="bg-red-50 border-2 border-red-300 rounded-lg p-6">
            <h2 className="text-lg font-bold text-red-900 mb-4">🚨 Eventos SOS</h2>
            <div className="space-y-3">
              {sosEventos.map(sos => (
                <div
                  key={sos.id}
                  onClick={() => navigate(`/soporte/sos/${sos.id}`)}
                  className="p-4 bg-white border-l-4 border-red-500 rounded cursor-pointer hover:bg-gray-50 transition"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-semibold text-red-900">🚨 SOS</p>
                      <p className="text-xs text-gray-500">{new Date(sos.creado_en).toLocaleTimeString()}</p>
                    </div>
                    <span className="bg-red-500 text-white px-2 py-1 text-xs rounded">URGENTE</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Incidencias */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-lg font-bold text-gray-800 mb-4">📋 Incidencias ({incidencias.length})</h2>
          {incidencias.length === 0 ? (
            <EmptyState 
              titulo="Sin incidencias"
              mensaje="Todas las incidencias han sido resueltas"
            />
          ) : (
            <div className="space-y-3">
              {incidencias.map(incidencia => (
                <div
                  key={incidencia.id}
                  onClick={() => navigate(`/soporte/incidencia/${incidencia.id}`)}
                  className="p-4 border rounded-lg hover:bg-gray-50 cursor-pointer transition"
                >
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <p className="font-semibold text-gray-800">{incidencia.tipo}</p>
                      <p className="text-xs text-gray-500">{new Date(incidencia.creado_en).toLocaleString()}</p>
                    </div>
                    <span className={`px-2 py-1 text-xs rounded font-semibold ${
                      incidencia.urgencia === 'critica' ? 'bg-red-100 text-red-800' :
                      incidencia.urgencia === 'alta' ? 'bg-orange-100 text-orange-800' :
                      incidencia.urgencia === 'media' ? 'bg-yellow-100 text-yellow-800' :
                      'bg-blue-100 text-blue-800'
                    }`}>
                      {incidencia.urgencia}
                    </span>
                  </div>
                  <p className="text-sm text-gray-700 line-clamp-2">{incidencia.descripcion}</p>
                  <p className="text-xs text-gray-500 mt-2">Estado: {incidencia.estado}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Herramientas */}
        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={() => navigate('/soporte/cancelaciones')}
            className="bg-amber-50 border border-amber-300 text-amber-900 py-3 rounded-lg hover:bg-amber-100 transition"
          >
            📊 Análisis
          </button>
          <button
            onClick={() => navigate('/soporte/regiones')}
            className="bg-green-50 border border-green-300 text-green-900 py-3 rounded-lg hover:bg-green-100 transition"
          >
            🗺️ Regiones
          </button>
        </div>
      </div>

      {error && (
        <ErrorState 
          titulo="Error"
          mensaje={error}
          onReintentar={cargarDatos}
        />
      )}
    </div>
  );
};
