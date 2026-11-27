import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { Loading } from '../common/States';
import { ConfirmModal } from '../common/ConfirmModal';

interface Asignacion {
  id: string;
  pedido_id: string;
  estado: string;
  fecha_asignacion: string;
  pedidos?: {
    id: string;
    numero_pedido: string;
    estado: string;
    total: number;
    cliente_nombre: string;
    cliente_telefono: string;
    comercios?: {
      nombre: string;
    };
  };
}

type EstadoFiltro = 'asignada' | 'en_recogida' | 'recogida' | 'en_entrega' | 'entregada' | 'todas';

export const AsignacionesReparto: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [asignaciones, setAsignaciones] = useState<Asignacion[]>([]);
  const [loading, setLoading] = useState(true);
  const [actualizando, setActualizando] = useState(false);
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState<EstadoFiltro>('todas');
  const [showConfirm, setShowConfirm] = useState(false);
  const [asignacionSeleccionada, setAsignacionSeleccionada] = useState<Asignacion | null>(null);
  const [accionConfirm, setAccionConfirm] = useState<string>('');

  const cargarAsignaciones = useCallback(async () => {
    try {
      setError('');

      let query = supabase
        .from('asignaciones_reparto')
        .select(`
          id,
          pedido_id,
          estado,
          fecha_asignacion,
          pedidos!inner(
            id,
            numero_pedido,
            estado,
            total,
            cliente_nombre,
            cliente_telefono,
            comercios!inner(
              nombre
            )
          )
        `)
        .eq('repartidor_id', usuario?.id);

      if (filtro !== 'todas') {
        query = query.eq('estado', filtro);
      }

      const { data, error: dbError } = await query.order('fecha_asignacion', { ascending: false });

      if (dbError) throw dbError;

      const asignacionesTransformadas = (data || []).map((item: any) => ({
        id: item.id,
        pedido_id: item.pedido_id,
        estado: item.estado,
        fecha_asignacion: item.fecha_asignacion,
        pedidos: item.pedidos[0] || {
          id: '',
          numero_pedido: '',
          estado: '',
          total: 0,
          cliente_nombre: '',
          cliente_telefono: '',
        },
      }));

      setAsignaciones(asignacionesTransformadas);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando asignaciones';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  }, [usuario, filtro]);

  useEffect(() => {
    if (!usuario) return;
    cargarAsignaciones();
    const interval = setInterval(cargarAsignaciones, 10000);
    return () => clearInterval(interval);
  }, [usuario, cargarAsignaciones]);

  const actualizarEstado = async (asignacion: Asignacion, nuevoEstado: string) => {
    setActualizando(true);

    try {
      setError('');

      // Actualizar asignación
      const { error: updateError } = await supabase
        .from('asignaciones_reparto')
        .update({
          estado: nuevoEstado,
          fecha_actualizacion: new Date().toISOString(),
        })
        .eq('id', asignacion.id);

      if (updateError) throw updateError;

      // Actualizar pedido si es necesario
      if (nuevoEstado === 'entregada') {
        const { error: pedidoError } = await supabase
          .from('pedidos')
          .update({
            estado: 'entregado',
            fecha_entrega: new Date().toISOString(),
          })
          .eq('id', asignacion.pedido_id);

        if (pedidoError) throw pedidoError;
      }

      // Registrar en auditoría
      await supabase
        .from('auditoria')
        .insert([
          {
            usuario_id: usuario?.id,
            tipo_evento: 'asignacion_reparto_actualizada',
            detalles: {
              asignacion_id: asignacion.id,
              estado_anterior: asignacion.estado,
              estado_nuevo: nuevoEstado,
            },
            timestamp: new Date().toISOString(),
          },
        ]);

      await cargarAsignaciones();
      setShowConfirm(false);
      setAsignacionSeleccionada(null);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error actualizando estado';
      setError(mensaje);
    } finally {
      setActualizando(false);
    }
  };

  const handleAccion = (asignacion: Asignacion, accion: string) => {
    setAsignacionSeleccionada(asignacion);
    setAccionConfirm(accion);
    setShowConfirm(true);
  };

  const estadosPermitidos: Record<string, string[]> = {
    'asignada': ['en_recogida'],
    'en_recogida': ['recogida'],
    'recogida': ['en_entrega'],
    'en_entrega': ['entregada'],
    'entregada': [],
  };

  const labels: Record<string, string> = {
    'asignada': '📌 Asignada',
    'en_recogida': '🏪 En Recogida',
    'recogida': '📦 Recogida',
    'en_entrega': '🚗 En Entrega',
    'entregada': '✅ Entregada',
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Entregas" />
        <Loading mensaje="Cargando asignaciones..." />
      </div>
    );
  }

  const asignacionesFiltradas = filtro === 'todas'
    ? asignaciones
    : asignaciones.filter(a => a.estado === filtro);

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Mis Entregas" />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">Entregas Asignadas</h1>
          <p className="text-gray-600">Gestiona tus entregas y actualiza su estado</p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}

        {/* Filtros */}
        <div className="bg-white rounded-lg shadow-md p-4">
          <label className="text-sm font-bold text-gray-700 mb-2 block">Filtrar por Estado:</label>
          <div className="grid grid-cols-3 gap-2">
            {['todas', 'asignada', 'en_recogida', 'recogida', 'en_entrega', 'entregada'].map(estado => (
              <button
                key={estado}
                onClick={() => {
                  setFiltro(estado as EstadoFiltro);
                  setLoading(true);
                }}
                className={`py-2 px-2 rounded-lg font-semibold text-sm transition ${
                  filtro === estado
                    ? 'bg-green-900 text-white'
                    : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
                }`}
              >
                {estado === 'todas' ? '📋 Todas' : labels[estado] || estado}
              </button>
            ))}
          </div>
        </div>

        {/* Lista de asignaciones */}
        {asignacionesFiltradas.length > 0 ? (
          <div className="space-y-4">
            {asignacionesFiltradas.map(asignacion => (
              <div
                key={asignacion.id}
                className="bg-white rounded-lg shadow-md p-6 hover:shadow-lg transition"
              >
                <div className="space-y-4">
                  {/* Info pedido */}
                  <div>
                    <h2 className="text-lg font-bold text-green-900 mb-2">
                      Pedido #{asignacion.pedidos?.numero_pedido}
                    </h2>
                    <div className="text-gray-700 space-y-1">
                      <p><strong>Comercio:</strong> {asignacion.pedidos?.comercios?.nombre}</p>
                      <p><strong>Cliente:</strong> {asignacion.pedidos?.cliente_nombre}</p>
                      <p><strong>Teléfono:</strong> {asignacion.pedidos?.cliente_telefono}</p>
                      <p><strong>Total:</strong> ${asignacion.pedidos?.total?.toFixed(2)}</p>
                    </div>
                  </div>

                  {/* Estado actual */}
                  <div className="bg-blue-50 rounded-lg p-3">
                    <p className="text-sm text-gray-600">Estado Actual</p>
                    <p className="text-lg font-bold text-blue-900">{labels[asignacion.estado]}</p>
                  </div>

                  {/* Botones acción */}
                  <div className="space-y-2">
                    {estadosPermitidos[asignacion.estado]?.length > 0 ? (
                      estadosPermitidos[asignacion.estado].map(nuevoEstado => (
                        <button
                          key={nuevoEstado}
                          onClick={() => handleAccion(asignacion, nuevoEstado)}
                          disabled={actualizando}
                          className="w-full bg-green-900 text-white font-bold py-2 rounded-lg hover:bg-green-800 transition disabled:opacity-50"
                        >
                          → {labels[nuevoEstado]}
                        </button>
                      ))
                    ) : (
                      <div className="bg-green-100 text-green-700 font-bold py-2 rounded-lg text-center">
                        ✅ Entrega Completada
                      </div>
                    )}

                    <button
                      onClick={() => navigate(`/repartidor/asignacion/${asignacion.id}`)}
                      className="w-full bg-blue-600 text-white font-bold py-2 rounded-lg hover:bg-blue-700 transition text-sm"
                    >
                      🔍 Ver Detalle
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6 text-center">
            <p className="text-yellow-700 mb-2">📦 No hay entregas en este estado</p>
            <p className="text-gray-600 text-sm">Recibirás nuevas asignaciones en tu turno</p>
          </div>
        )}

        {/* Botón volver */}
        <button
          onClick={() => navigate('/repartidor/dashboard')}
          className="w-full bg-gray-200 text-gray-800 font-bold py-2 rounded-lg hover:bg-gray-300 transition"
        >
          ← Volver al Dashboard
        </button>
      </div>

      {/* Confirmación actualizar estado */}
      <ConfirmModal
        mostrar={showConfirm}
        titulo="Actualizar Estado"
        mensaje={`¿Cambiar estado a ${labels[accionConfirm]}?`}
        onConfirmar={() => {
          if (asignacionSeleccionada) {
            actualizarEstado(asignacionSeleccionada, accionConfirm);
          }
        }}
        onCancelar={() => {
          setShowConfirm(false);
          setAsignacionSeleccionada(null);
        }}
      />
    </div>
  );
};
