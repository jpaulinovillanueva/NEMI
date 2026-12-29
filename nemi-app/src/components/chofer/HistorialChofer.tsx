import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { comisionService, type ResumenComision } from '../../services/comision';
import { mandadoService } from '../../services/mandado';
import { NavBar } from '../common/NavBar';
import { Loading } from '../common/States';
import type { Mandado } from '../../types/database';

interface Viaje {
  id: string;
  chofer_id: string;
  pasajero_id: string;
  estado: string;
  origen_referencia: string;
  destino_referencia: string;
  distancia_km: number;
  tarifa_base: number;
  tarifa_total: number;
  creado_en: string;
  inicio_viaje: string | null;
  fin_viaje: string | null;
  calificacion_chofer: number | null;
  pasajeros?: { perfiles?: { nombre: string } | null } | null;
}

export const HistorialChofer: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [viajes, setViajes] = useState<Viaje[]>([]);
  const [mandados, setMandados] = useState<Mandado[]>([]);
  const [ingresosMandados, setIngresosMandados] = useState(0);
  const [resumenComision, setResumenComision] = useState<ResumenComision | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<string>('completado');
  const [page, setPage] = useState(1);
  const itemsPerPage = 10;

  const cargarViajes = useCallback(async () => {
    try {
      setError('');

      const { data: chofer, error: roleError } = await supabase
        .from('choferes')
        .select('id')
        .eq('perfil_id', usuario?.id || '')
        .maybeSingle();

      if (roleError) throw roleError;
      if (!chofer) throw new Error('No hay un perfil de chofer vinculado a esta cuenta.');

      let query = supabase
        .from('viajes')
        .select(`
          id,
          chofer_id,
          pasajero_id,
          estado,
          origen_referencia,
          destino_referencia,
          distancia_km,
          tarifa_base,
          tarifa_total,
          creado_en,
          inicio_viaje,
          fin_viaje,
          calificacion_chofer,
          pasajeros(perfil_id, perfiles(nombre))
        `)
        .eq('chofer_id', chofer.id);

      if (filtroEstado !== 'todos') {
        query = query.eq('estado', filtroEstado);
      }

      const { data, error: dbError } = await query
        .order('creado_en', { ascending: false })
        .range((page - 1) * itemsPerPage, page * itemsPerPage - 1);

      if (dbError) throw dbError;

      setViajes((data || []) as unknown as Viaje[]);
      const allMandates = await mandadoService.listarChofer(chofer.id);
      setIngresosMandados(allMandates
        .filter(mandate => mandate.estado === 'entregado' && mandate.pago_mandado_estado === 'pagado')
        .reduce((sum, mandate) => sum + Number(mandate.precio_mandado ?? 0), 0));
      setMandados(allMandates.filter(mandate => {
        if (filtroEstado === 'completado' || filtroEstado === 'pagado') {
          return mandate.estado === 'entregado' && mandate.pago_mandado_estado === 'pagado';
        }
        if (filtroEstado === 'cancelado') return mandate.estado === 'cancelado';
        if (filtroEstado === 'sin_pagar') {
          return mandate.estado === 'entregado' && mandate.pago_mandado_estado === 'no_pagado';
        }
        return true;
      }));
      try {
        setResumenComision(await comisionService.obtenerResumen());
      } catch (commissionError) {
        console.error('Error cargando saldo de comisión:', commissionError);
        setError('No se pudo cargar el saldo de comisión. Puedes reintentar la consulta.');
      }
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando historial';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  }, [usuario, filtroEstado, page]);

  useEffect(() => {
    if (!usuario) return;
    cargarViajes();
  }, [usuario, cargarViajes]);

  const getEstadoLabel = (estado: string) => {
    const labels: Record<string, string> = {
      completado: '✅ Completado',
      cancelado: '❌ Cancelado',
      sin_pagar: '💳 Sin Pagar',
      pagado: '💰 Pagado',
    };
    return labels[estado] || estado;
  };

  const getEstadoColor = (estado: string) => {
    switch (estado) {
      case 'completado':
        return 'bg-green-100 text-green-800 border-green-300';
      case 'cancelado':
        return 'bg-red-100 text-red-800 border-red-300';
      case 'sin_pagar':
        return 'bg-yellow-100 text-yellow-800 border-yellow-300';
      case 'pagado':
        return 'bg-blue-100 text-blue-800 border-blue-300';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-300';
    }
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Historial de Viajes" />
        <Loading mensaje="Cargando historial..." />
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Historial de Viajes" />

      <div className="max-w-6xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <div>
            <h1 className="text-3xl font-bold text-green-900 mb-2">📊 Historial de Viajes</h1>
            <p className="text-gray-600">Revisa tus viajes completados y ganancias</p>
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p role="alert" className="text-red-700 font-semibold">❌ {error}</p>
            <button type="button" onClick={() => void cargarViajes()} className="mt-2 underline">
              Reintentar
            </button>
          </div>
        )}

        {resumenComision && (
          <section aria-label="Saldo de comisión" className="grid gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 sm:grid-cols-3">
            <div>
              <p className="text-sm font-bold text-emerald-800">Saldo simulado</p>
              <p className="text-xl font-bold text-emerald-950">
                {new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(resumenComision.saldo_simulado)}
              </p>
            </div>
            <div>
              <p className="text-sm font-bold text-emerald-800">Saldo pendiente</p>
              <p className="text-xl font-bold text-emerald-950">
                {new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(resumenComision.saldo_pendiente)}
              </p>
            </div>
            <div>
              <p className="text-sm font-bold text-emerald-800">Próximo vencimiento</p>
              <p className="text-base font-semibold text-emerald-950">
                {resumenComision.proximo_vencimiento
                  ? new Date(resumenComision.proximo_vencimiento).toLocaleDateString('es-MX')
                  : 'Sin pagos pendientes'}
              </p>
            </div>
          </section>
        )}

        <section className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
          <h2 className="font-bold text-emerald-900">Ganancia por mandados pagados</h2>
          <p className="text-xl font-bold text-emerald-950">${ingresosMandados.toFixed(2)} MXN</p>
          <p className="text-sm text-emerald-800">Solo incluye el precio del servicio; la mercancía no es ganancia.</p>
        </section>

        {/* Filtros */}
        <div className="bg-white rounded-lg shadow-md p-4">
          <label className="block text-sm font-bold text-gray-700 mb-2">Filtrar por Estado:</label>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {['completado', 'cancelado', 'sin_pagar', 'pagado', 'todos'].map(estado => (
              <button
                key={estado}
                onClick={() => {
                  setFiltroEstado(estado);
                  setPage(1);
                }}
                className={`py-2 px-2 rounded-lg font-semibold text-sm transition ${
                  filtroEstado === estado
                    ? 'bg-green-900 text-white'
                    : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
                }`}
              >
                {estado === 'completado' && '✅'}
                {estado === 'cancelado' && '❌'}
                {estado === 'sin_pagar' && '💳'}
                {estado === 'pagado' && '💰'}
                {estado === 'todos' && '📋'}
              </button>
            ))}
          </div>
        </div>

        {/* Estadísticas rápidas */}
        {viajes.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-green-50 rounded-lg shadow-md p-4 border border-green-200">
              <p className="text-sm text-green-700 font-bold">Total Viajes</p>
              <p className="text-3xl font-bold text-green-900">{viajes.length}</p>
            </div>
            <div className="bg-blue-50 rounded-lg shadow-md p-4 border border-blue-200">
              <p className="text-sm text-blue-700 font-bold">Distancia Total</p>
              <p className="text-3xl font-bold text-blue-900">
                {viajes.reduce((sum, v) => sum + v.distancia_km, 0).toFixed(1)} km
              </p>
            </div>
            <div className="bg-yellow-50 rounded-lg shadow-md p-4 border border-yellow-200">
              <p className="text-sm text-yellow-700 font-bold">Ingresos</p>
              <p className="text-3xl font-bold text-yellow-900">
                ${viajes.reduce((sum, v) => sum + v.tarifa_total, 0).toFixed(2)}
              </p>
            </div>
          </div>
        )}

        {/* Lista de viajes */}
        {viajes.length > 0 ? (
          <div className="space-y-4">
            {viajes.map(viaje => (
              <div
                key={viaje.id}
                className="bg-white rounded-lg shadow-md hover:shadow-lg transition border-l-4 border-green-900 p-6"
              >
                <div className="space-y-3">
                  {/* Encabezado */}
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <h2 className="text-lg font-bold text-gray-800">
                        {viaje.origen_referencia} → {viaje.destino_referencia}
                      </h2>
                      <p className="text-sm text-gray-600 mt-1">
                        📅 {new Date(viaje.creado_en).toLocaleString()}
                      </p>
                      <p className="text-sm text-gray-600">
                        👤 {viaje.pasajeros?.perfiles?.nombre || 'Pasajero'}
                      </p>
                    </div>
                    <span className={`px-3 py-1 rounded-full text-sm font-bold border ${getEstadoColor(viaje.estado)}`}>
                      {getEstadoLabel(viaje.estado)}
                    </span>
                  </div>

                  {/* Detalles del viaje */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-gray-50 rounded-lg p-3">
                    <div>
                      <p className="text-xs text-gray-600 font-bold">Distancia</p>
                      <p className="text-lg font-bold text-gray-800">{viaje.distancia_km.toFixed(2)} km</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-600 font-bold">Tarifa Base</p>
                      <p className="text-lg font-bold text-gray-800">${viaje.tarifa_base.toFixed(2)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-600 font-bold">Total</p>
                      <p className="text-lg font-bold text-green-900">                      ${viaje.tarifa_total.toFixed(2)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-600 font-bold">Tiempo</p>
                      <p className="text-lg font-bold text-gray-800">
                        {viaje.fin_viaje
                          ? `${Math.round(
                              (new Date(viaje.fin_viaje).getTime() - new Date(viaje.inicio_viaje || '').getTime()) /
                                60000
                            )} min`
                          : 'N/A'}
                      </p>
                    </div>
                  </div>

                  {/* Calificaciones */}
                  <div className="flex gap-4">
                    {viaje.calificacion_chofer && (
                      <div className="flex items-center gap-2 bg-yellow-50 rounded-lg px-3 py-2 border border-yellow-200">
                        <span className="text-lg">⭐</span>
                        <div>
                          <p className="text-xs text-yellow-700 font-bold">Calificación recibida</p>
                          <p className="text-sm font-bold text-yellow-900">
                            {viaje.calificacion_chofer}/5
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-green-50 border border-green-200 rounded-lg p-6 text-center">
            <p className="text-green-700 font-semibold">✅ Sin viajes en este estado</p>
          </div>
        )}

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-green-900">📦 Historial de mandados</h2>
          {mandados.length === 0 ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
              Sin mandados en este estado.
            </div>
          ) : mandados.map(mandado => (
            <button
              type="button"
              key={mandado.id}
              onClick={() => navigate(`/mandado/${mandado.id}`)}
              className="w-full rounded-lg border-l-4 border-emerald-700 bg-white p-4 text-left shadow"
            >
              <span className="flex items-start justify-between gap-3">
                <span>
                  <span className="block font-bold text-gray-800">{mandado.descripcion}</span>
                  <span className="block text-sm text-gray-600">
                    Servicio: ${Number(mandado.precio_mandado ?? 0).toFixed(2)}
                    {mandado.monto_mercancia_confirmado !== null
                      ? ` · mercancía ${Number(mandado.monto_mercancia_confirmado).toFixed(2)} (separada)`
                      : ''}
                  </span>
                </span>
                <span className="rounded bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-900">
                  {mandado.estado === 'entregado'
                    ? mandado.pago_mandado_estado === 'pagado' ? 'Pagado' : 'Sin pagar'
                    : mandado.estado}
                </span>
              </span>
            </button>
          ))}
        </section>

        {/* Paginación */}
        {viajes.length >= itemsPerPage && (
          <div className="bg-white rounded-lg shadow-md p-4 flex gap-2 justify-center">
            <button
              onClick={() => setPage(Math.max(1, page - 1))}
              disabled={page === 1}
              className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg disabled:opacity-50"
            >
              ← Anterior
            </button>
            <span className="px-4 py-2 bg-green-900 text-white rounded-lg font-bold">{page}</span>
            <button
              onClick={() => setPage(page + 1)}
              disabled={viajes.length < itemsPerPage}
              className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg disabled:opacity-50"
            >
              Siguiente →
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
