import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { repartidorService } from '../../services/repartidor';
import { NavBar } from '../common/NavBar';
import { Loading, EmptyState, ErrorState } from '../common/States';
import type { Pedido, TurnoReparto } from '../../types/database';

export const RepartidorDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const [turnoActivo, setTurnoActivo] = useState<TurnoReparto | null>(null);
  const [asignaciones, setAsignaciones] = useState<Pedido[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarDatos = useCallback(async () => {
    if (!perfil || !usuario) return;

    try {
      setCargando(true);
      setError(null);

      const { data: repartidor, error: roleError } = await supabase
        .from('repartidores')
        .select('id')
        .eq('perfil_id', usuario.id)
        .maybeSingle();

      if (roleError) throw roleError;
      if (!repartidor) throw new Error('No hay un perfil de repartidor vinculado a esta cuenta.');

      const { data: turno, error: turnoError } = await supabase
        .from('turnos_reparto')
        .select('*')
        .eq('repartidor_id', repartidor.id)
        .eq('estado', 'activo')
        .maybeSingle();
      if (turnoError) throw turnoError;

      setTurnoActivo(turno || null);

      if (turno) {
        setAsignaciones(await repartidorService.obtenerPedidosAsignados(repartidor.id));
      }
    } catch (err) {
      console.error('Error cargando datos:', err);
      setError('Error al cargar datos');
    } finally {
      setCargando(false);
    }
  }, [perfil, usuario]);

  useEffect(() => {
    cargarDatos();
    const intervalo = setInterval(cargarDatos, 15000);
    return () => clearInterval(intervalo);
  }, [cargarDatos]);

  if (cargando) return <Loading />;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo={turnoActivo ? '✅ Turno activo' : '⏸️ Sin turno'} mostrarRetorno={false} />

      <div className="max-w-2xl mx-auto p-6 space-y-6">
        {/* Estado del turno */}
        {turnoActivo ? (
          <div className="bg-green-100 border border-green-300 rounded-lg p-6">
            <h2 className="text-lg font-bold text-green-900 mb-4">🕐 Turno en progreso</h2>
            <p className="text-sm mb-4">Iniciado: {new Date(turnoActivo.inicio).toLocaleTimeString()}</p>
            <button
              onClick={() => navigate('/repartidor/turno/cerrar')}
              className="w-full bg-red-600 text-white py-2 rounded hover:bg-red-700 transition"
            >
              Cerrar turno
            </button>
          </div>
        ) : (
          <div className="bg-yellow-100 border border-yellow-300 rounded-lg p-6">
            <h2 className="text-lg font-bold text-yellow-900 mb-4">⏸️ Sin turno activo</h2>
            <button
              onClick={() => navigate('/repartidor/turno/iniciar')}
              className="w-full bg-green-900 text-white py-2 rounded hover:bg-green-800 transition"
            >
              Iniciar turno
            </button>
          </div>
        )}

        {/* Asignaciones */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-lg font-bold text-gray-800 mb-4">📦 Asignaciones</h2>
          {asignaciones.length === 0 ? (
            <EmptyState 
              icono="📭"
              titulo="Sin asignaciones"
              mensaje="Esperando nuevos pedidos"
            />
          ) : (
            <div className="space-y-3">
              {asignaciones.map(pedido => (
                <div
                  key={pedido.id}
                  onClick={() => navigate(`/repartidor/pedido/${pedido.id}`)}
                  className="p-4 border rounded-lg hover:bg-gray-50 cursor-pointer transition"
                >
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <p className="font-semibold text-gray-800">{pedido.cliente_nombre}</p>
                      <p className="text-xs text-gray-500">{pedido.cliente_referencia}</p>
                    </div>
                    <span className={`px-2 py-1 text-xs rounded font-semibold ${
                      pedido.estado === 'en_camino' ? 'bg-blue-100 text-blue-800' :
                      pedido.estado === 'entregado' ? 'bg-green-100 text-green-800' :
                      'bg-orange-100 text-orange-800'
                    }`}>
                      {pedido.estado}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-green-900">${pedido.total_pedido.toFixed(2)}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Menu adicional */}
        <button
          onClick={() => navigate('/repartidor/comercios')}
          className="w-full bg-blue-600 text-white py-3 rounded-lg hover:bg-blue-700 transition"
        >
          🏪 Mis comercios
        </button>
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
