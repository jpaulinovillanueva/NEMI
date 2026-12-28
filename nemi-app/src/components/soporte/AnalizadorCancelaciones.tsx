import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { Loading } from '../common/States';

interface Cancelacion {
  id: string;
  usuario_id: string;
  tipo_usuario: string;
  motivo: string;
  fecha_cancelacion: string;
  perfiles?: { nombre: string; tipo_usuario: string } | null;
}

interface EstadisticaCancelacion {
  motivo: string;
  cantidad: number;
  porcentaje: number;
}

interface ReporteUsuario {
  usuario_id: string;
  nombre: string;
  cancelaciones_30d: number;
  estado_actual: string;
  proxima_accion: string;
}

export const AnalizadorCancelaciones: React.FC = () => {
  const { usuario } = useAuth();
  const [cancelaciones, setCancelaciones] = useState<Cancelacion[]>([]);
  const [estadisticas, setEstadisticas] = useState<EstadisticaCancelacion[]>([]);
  const [reporte, setReporte] = useState<ReporteUsuario[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<string>('todas');
  const [dias, setDias] = useState(30);

  const cargarDatos = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      const fechaLimite = new Date();
      fechaLimite.setDate(fechaLimite.getDate() - dias);

      let query = supabase
        .from('cancelaciones')
        .select(`
          id,
          usuario_id,
          tipo_servicio,
          motivo,
          creado_en,
          perfiles!cancelaciones_usuario_id_fkey(
            nombre,
            tipo_usuario
          )
        `)
        .gte('creado_en', fechaLimite.toISOString());

      if (filtroTipo !== 'todas') {
        query = query.eq('perfiles.tipo_usuario', filtroTipo);
      }

      const { data, error: cancelError } = await query.order('creado_en', { ascending: false });

      if (cancelError) throw cancelError;

      const cancelacionesData = ((data || []) as unknown as Array<{
        id: string;
        usuario_id: string;
        motivo: string;
        creado_en: string;
        perfiles?: { nombre: string; tipo_usuario: string } | null;
      }>).map(cancelacion => ({
        id: cancelacion.id,
        usuario_id: cancelacion.usuario_id,
        motivo: cancelacion.motivo,
        fecha_cancelacion: cancelacion.creado_en,
        tipo_usuario: cancelacion.perfiles?.tipo_usuario || 'desconocido',
        perfiles: cancelacion.perfiles,
      }));

      setCancelaciones(cancelacionesData);

      // Calcular estadísticas
      const motivoCounts: Record<string, number> = {};
      (cancelacionesData || []).forEach(c => {
        motivoCounts[c.motivo] = (motivoCounts[c.motivo] || 0) + 1;
      });

      const totalCancelaciones = cancelacionesData?.length || 1;
      const estadisticasCalc = Object.entries(motivoCounts)
        .map(([motivo, cantidad]) => ({
          motivo,
          cantidad,
          porcentaje: Math.round((cantidad / totalCancelaciones) * 100),
        }))
        .sort((a, b) => b.cantidad - a.cantidad);

      setEstadisticas(estadisticasCalc);

      // Generar reporte por usuario
      const usuariosCancelaciones: Record<string, { nombre: string; count: number }> = {};

      (cancelacionesData || []).forEach(c => {
        if (!usuariosCancelaciones[c.usuario_id]) {
          usuariosCancelaciones[c.usuario_id] = {
            nombre: c.perfiles?.nombre || 'Usuario',
            count: 0,
          };
        }
        usuariosCancelaciones[c.usuario_id].count++;
      });

      const reporteCalc = Object.entries(usuariosCancelaciones)
        .map(([usuarioId, data]) => {
          let estado = 'Normal';
          let proxima = '';

          if (data.count >= 5) {
            estado = 'Pausa 24h';
            proxima = 'Monitoreo constante';
          } else if (data.count === 4) {
            estado = 'Advertencia';
            proxima = 'Siguiente cancelación = Pausa';
          } else if (data.count >= 3) {
            estado = 'Aviso';
            proxima = '2 más = Advertencia';
          }

          return {
            usuario_id: usuarioId,
            nombre: data.nombre,
            cancelaciones_30d: data.count,
            estado_actual: estado,
            proxima_accion: proxima,
          };
        })
        .sort((a, b) => b.cancelaciones_30d - a.cancelaciones_30d);

      setReporte(reporteCalc);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando datos';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  }, [dias, filtroTipo]);

  useEffect(() => {
    if (!usuario) return;
    cargarDatos();
  }, [usuario, cargarDatos]);

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Análisis de Cancelaciones" />
        <Loading mensaje="Analizando cancelaciones..." />
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Análisis de Cancelaciones" />

      <div className="max-w-6xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">📊 Análisis de Cancelaciones</h1>
          <p className="text-gray-600">Monitorea patrones y usuarios problemáticos</p>
          <Link to="/soporte/casos-cancelacion" className="inline-block mt-3 underline text-green-900">
            Revisar casos y viajes bloqueados
          </Link>
        </div>

        {error && (
          <div role="alert" className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700 font-semibold">❌ {error}</p>
            <button type="button" onClick={() => void cargarDatos()} className="mt-2 underline">
              Reintentar
            </button>
          </div>
        )}

        {/* Filtros */}
        <div className="bg-white rounded-lg shadow-md p-6 space-y-4">
          <h2 className="text-lg font-bold text-green-900">Filtros</h2>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="cancellation-period" className="block text-sm font-bold text-gray-700 mb-2">
                Período (días)
              </label>
              <select
                id="cancellation-period"
                value={dias}
                onChange={e => setDias(parseInt(e.target.value))}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
              >
                <option value={7}>Últimos 7 días</option>
                <option value={14}>Últimos 14 días</option>
                <option value={30}>Últimos 30 días</option>
                <option value={90}>Últimos 90 días</option>
              </select>
            </div>

            <div>
              <label htmlFor="cancellation-user-type" className="block text-sm font-bold text-gray-700 mb-2">
                Tipo de Usuario
              </label>
              <select
                id="cancellation-user-type"
                value={filtroTipo}
                onChange={e => setFiltroTipo(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
              >
                <option value="todas">Todas</option>
                <option value="pasajero">Pasajeros</option>
                <option value="chofer">Choferes</option>
              </select>
            </div>
          </div>
        </div>

        {/* Estadísticas principales */}
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-white rounded-lg shadow-md p-6 text-center">
            <p className="text-gray-600 text-sm font-semibold mb-2">Total Cancelaciones</p>
            <p className="text-4xl font-bold text-green-900">{cancelaciones.length}</p>
          </div>

          <div className="bg-white rounded-lg shadow-md p-6 text-center">
            <p className="text-gray-600 text-sm font-semibold mb-2">Usuarios Únicos</p>
            <p className="text-4xl font-bold text-blue-900">
              {new Set(cancelaciones.map(c => c.usuario_id)).size}
            </p>
          </div>

          <div className="bg-white rounded-lg shadow-md p-6 text-center">
            <p className="text-gray-600 text-sm font-semibold mb-2">Promedio por Usuario</p>
            <p className="text-4xl font-bold text-orange-900">
              {reporte.length > 0
                ? (cancelaciones.length / reporte.length).toFixed(1)
                : '0'}
            </p>
          </div>
        </div>

        {/* Gráfico de motivos */}
        {estadisticas.length > 0 && (
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-lg font-bold text-green-900 mb-4">📈 Motivos de Cancelación</h2>

            <div className="space-y-3">
              {estadisticas.map(stat => (
                <div key={stat.motivo} className="space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="font-semibold text-gray-700">{stat.motivo}</span>
                    <span className="text-sm font-bold text-gray-700">
                      {stat.cantidad} ({stat.porcentaje}%)
                    </span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className="bg-green-900 h-2 rounded-full transition"
                      style={{ width: `${stat.porcentaje}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Reporte de usuarios críticos */}
        {reporte.length > 0 && (
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-lg font-bold text-green-900 mb-4">⚠️ Usuarios por Cancelaciones</h2>

            <div className="space-y-3 max-h-96 overflow-y-auto">
              {reporte.map(user => (
                <div
                  key={user.usuario_id}
                  className={`p-4 rounded-lg border-l-4 ${
                    user.cancelaciones_30d >= 5
                      ? 'bg-red-50 border-red-600'
                      : user.cancelaciones_30d >= 4
                      ? 'bg-orange-50 border-orange-600'
                      : user.cancelaciones_30d >= 3
                      ? 'bg-yellow-50 border-yellow-600'
                      : 'bg-blue-50 border-blue-600'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-bold text-gray-800">{user.nombre}</h3>
                      <p className="text-sm text-gray-700">
                        {user.cancelaciones_30d} cancelación{user.cancelaciones_30d !== 1 ? 'es' : ''}
                      </p>
                    </div>

                    <div className="text-right space-y-1">
                      <span className={`px-3 py-1 rounded-full text-xs font-bold text-white block ${
                        user.cancelaciones_30d >= 5
                          ? 'bg-red-600'
                          : user.cancelaciones_30d >= 4
                          ? 'bg-orange-600'
                          : user.cancelaciones_30d >= 3
                          ? 'bg-yellow-600'
                          : 'bg-blue-600'
                      }`}>
                        {user.estado_actual}
                      </span>
                      <p className="text-xs text-gray-600">{user.proxima_accion}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {cancelaciones.length === 0 && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-6 text-center">
            <p className="text-green-700 font-semibold">✅ Sin cancelaciones en este período</p>
          </div>
        )}
      </div>
    </div>
  );
};
