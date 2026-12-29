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
  const [entregasHoy, setEntregasHoy] = useState(0);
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

      const inicioHoy = new Date();
      inicioHoy.setHours(0, 0, 0, 0);
      const { data: entregas, error: deliveriesError } = await supabase
        .from('pedidos')
        .select('id')
        .eq('repartidor_id', repartidor.id)
        .eq('estado', 'entregado')
        .gte('actualizado_en', inicioHoy.toISOString());
      if (deliveriesError) throw deliveriesError;
      setEntregasHoy(entregas?.length ?? 0);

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
      } else {
        setAsignaciones([]);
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
      <NavBar titulo={turnoActivo ? 'Disponible' : 'No disponible'} mostrarRetorno={false} />

      <div className="max-w-2xl mx-auto p-6 space-y-6">
        <section aria-label="Disponibilidad y entregas de hoy" className="space-y-5 rounded-2xl border-2 border-green-800 bg-white p-6 shadow-md">
          <div>
            <p role="status" className={`text-3xl font-extrabold ${turnoActivo ? 'text-green-900' : 'text-gray-900'}`}>
              {turnoActivo ? 'Disponible' : 'No disponible'}
            </p>
            <button
              type="button"
              onClick={() => navigate('/repartidor/turno')}
              className={`mt-4 min-h-16 w-full rounded-xl px-5 py-4 text-xl font-bold text-white ${
                turnoActivo ? 'bg-red-700 hover:bg-red-800' : 'bg-green-900 hover:bg-green-800'
              }`}
            >
              {turnoActivo ? 'Cambiar a no disponible' : 'Cambiar a disponible'}
            </button>
          </div>
          <div className="rounded-xl bg-blue-50 p-4">
            <p className="text-base font-semibold text-blue-950">Entregas de hoy</p>
            <p className="mt-1 text-3xl font-extrabold text-blue-950">{entregasHoy}</p>
          </div>
          {turnoActivo && (
            <p className="text-base text-gray-800">
              Turno iniciado: {new Date(turnoActivo.inicio).toLocaleTimeString()}
            </p>
          )}
        </section>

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
