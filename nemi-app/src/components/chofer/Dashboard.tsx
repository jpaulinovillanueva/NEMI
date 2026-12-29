import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { NavBar } from '../common/NavBar';
import { Loading, EmptyState, ErrorState } from '../common/States';
import type { Solicitud, TurnoChofer, Vehiculo, Viaje } from '../../types/database';

export const ChoferDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const [turnoActivo, setTurnoActivo] = useState<TurnoChofer | null>(null);
  const [vehiculoTurno, setVehiculoTurno] = useState<Pick<Vehiculo, 'tipo' | 'numero_economico' | 'color' | 'placa'> | null>(null);
  const [viajeActual, setViajeActual] = useState<Viaje | null>(null);
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([]);
  const [gananciasHoy, setGananciasHoy] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarDatos = useCallback(async () => {
    if (!perfil || !usuario) return;

    try {
      setCargando(true);
      setError(null);

      const { data: chofer, error: driverError } = await supabase
        .from('choferes')
        .select('id')
        .eq('perfil_id', usuario.id)
        .single();
      if (driverError) throw driverError;

      const { data: turno, error: turnError } = await supabase
        .from('turnos_chofer')
        .select('*')
        .eq('chofer_id', chofer.id)
        .eq('estado', 'activo')
        .maybeSingle();
      if (turnError) throw turnError;

      setTurnoActivo(turno || null);

      const inicioHoy = new Date();
      inicioHoy.setHours(0, 0, 0, 0);
      const inicioHoyIso = inicioHoy.toISOString();
      const [viajesHoy, mandadosHoy] = await Promise.all([
        supabase
          .from('viajes')
          .select('tarifa_chofer')
          .eq('chofer_id', chofer.id)
          .eq('estado', 'completado')
          .gte('fin_viaje', inicioHoyIso),
        supabase
          .from('mandados')
          .select('precio_mandado')
          .eq('chofer_id', chofer.id)
          .eq('estado', 'entregado')
          .eq('pago_mandado_estado', 'pagado')
          .gte('entregado_en', inicioHoyIso),
      ]);
      if (viajesHoy.error) throw viajesHoy.error;
      if (mandadosHoy.error) throw mandadosHoy.error;
      const gananciasViajes = (viajesHoy.data ?? []).reduce(
        (total, viaje) => total + Number(viaje.tarifa_chofer ?? 0),
        0,
      );
      const gananciasMandados = (mandadosHoy.data ?? []).reduce(
        (total, mandado) => total + Number(mandado.precio_mandado ?? 0),
        0,
      );
      setGananciasHoy(gananciasViajes + gananciasMandados);

      if (turno) {
        const { data: vehiculo, error: vehicleError } = await supabase
          .from('vehiculos')
          .select('tipo, numero_economico, color, placa')
          .eq('id', turno.vehiculo_id)
          .maybeSingle();
        if (vehicleError) throw vehicleError;
        setVehiculoTurno(vehiculo);

        // Cargar viaje en progreso
        const { data: viaje, error: rideError } = await supabase
          .from('viajes')
          .select('*')
          .eq('chofer_id', chofer.id)
          .in('estado', ['asignado', 'en_camino', 'llegue', 'iniciado'])
          .maybeSingle();
        if (rideError) throw rideError;

        setViajeActual(viaje || null);

        // Cargar solicitudes disponibles en la región
        const { data: solicits, error: requestsError } = await supabase
          .from('solicitudes_viaje')
          .select('*')
          .eq('estado', 'pendiente')
          .limit(10);
        if (requestsError) throw requestsError;

        setSolicitudes(solicits || []);
      } else {
        setVehiculoTurno(null);
        setViajeActual(null);
        setSolicitudes([]);
      }
    } catch (err) {
      console.error('Error cargando datos:', err);
      setError(err instanceof Error ? err.message : 'Error al cargar datos');
    } finally {
      setCargando(false);
    }
  }, [perfil, usuario]);

  useEffect(() => {
    cargarDatos();
    const intervalo = setInterval(cargarDatos, 10000); // Actualizar cada 10s
    return () => clearInterval(intervalo);
  }, [cargarDatos]);

  if (cargando) return <Loading />;

  const modoTurno = turnoActivo
    ? [
      turnoActivo.acepta_pasajeros ? 'Pasajeros' : null,
      turnoActivo.acepta_mandados ? 'Mandados' : null,
    ].filter(Boolean).join(' y ') || 'Sin servicios seleccionados'
    : 'Se elige al iniciar el turno';
  const resumenVehiculo = vehiculoTurno
    ? [
      vehiculoTurno.tipo,
      vehiculoTurno.numero_economico ? `N.º ${vehiculoTurno.numero_economico}` : null,
      vehiculoTurno.color,
      vehiculoTurno.placa ? `Placa ${vehiculoTurno.placa}` : 'Sin placa',
    ].filter(Boolean).join(' · ')
    : 'Se selecciona al iniciar el turno';

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo={turnoActivo ? 'En línea' : 'No disponible'} mostrarRetorno={false} />

      <div className="max-w-2xl mx-auto p-6 space-y-6">
        <section aria-label="Disponibilidad y resumen del chofer" className="space-y-5 rounded-2xl border-2 border-green-800 bg-white p-6 shadow-md">
          <div>
            <p role="status" className={`text-3xl font-extrabold ${turnoActivo ? 'text-green-900' : 'text-gray-900'}`}>
              {turnoActivo ? 'En línea' : 'No disponible'}
            </p>
            <button
              type="button"
              onClick={() => navigate(turnoActivo ? '/chofer/turno/cierre' : '/chofer/turno')}
              className={`mt-4 min-h-16 w-full rounded-xl px-5 py-4 text-xl font-bold text-white ${
                turnoActivo ? 'bg-red-700 hover:bg-red-800' : 'bg-green-900 hover:bg-green-800'
              }`}
            >
              {turnoActivo ? 'Cambiar a no disponible' : 'Cambiar a en línea'}
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-green-50 p-4">
              <p className="text-base font-semibold text-green-950">Modo del turno</p>
              <p className="mt-1 text-xl font-bold text-green-950">{modoTurno}</p>
            </div>
            <div className="rounded-xl bg-blue-50 p-4">
              <p className="text-base font-semibold text-blue-950">Vehículo del turno</p>
              <p className="mt-1 text-xl font-bold text-blue-950">{resumenVehiculo}</p>
            </div>
            <div className="rounded-xl bg-amber-50 p-4 sm:col-span-2">
              <p className="text-base font-semibold text-amber-950">Ganancia de hoy</p>
              <p className="mt-1 text-3xl font-extrabold text-amber-950">
                {new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(gananciasHoy)}
              </p>
            </div>
          </div>
        </section>

        {turnoActivo && (
          <div className="rounded-lg border border-green-300 bg-green-100 p-5">
            <h2 className="text-lg font-bold text-green-950">Turno en progreso</h2>
            <p className="mt-1 text-base text-green-950">
              Iniciado: {new Date(turnoActivo.inicio).toLocaleTimeString()}
            </p>
          </div>
        )}

        {/* Viaje actual en progreso */}
        {viajeActual && (
          <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500">
            <h2 className="text-lg font-bold text-gray-800 mb-4">📍 Viaje en progreso</h2>
            <div className="space-y-3">
              <p className="text-sm"><strong>Pasajero:</strong> Esperando clasificación</p>
              <p className="text-sm"><strong>Origen:</strong> {viajeActual.origen_referencia}</p>
              <p className="text-sm"><strong>Destino:</strong> {viajeActual.destino_referencia}</p>
              <p className="text-sm"><strong>Estado:</strong> <span className="bg-blue-100 text-blue-800 px-2 py-1 rounded">{viajeActual.estado}</span></p>
              {viajeActual.regla_precio_version === 'pasajero_v1' ? (
                <p className="text-lg font-bold text-green-900">
                  ${Number(viajeActual.total_acordado ?? viajeActual.tarifa_total).toFixed(2)} total
                  · ${Number(viajeActual.precio_por_pasajero ?? 0).toFixed(2)} por plaza, sin comisión
                </p>
              ) : (
                <p className="text-lg font-bold text-green-900">${viajeActual.tarifa_total.toFixed(2)}</p>
              )}
            </div>
            <div className="flex gap-3 mt-4">
              <button
                onClick={() => navigate(`/chofer/viaje/${viajeActual.id}`)}
                className="flex-1 bg-blue-600 text-white py-2 rounded hover:bg-blue-700 transition"
              >
                Ver en mapa
              </button>
            </div>
          </div>
        )}

        {/* Solicitudes disponibles */}
        {turnoActivo && solicitudes.length > 0 && (
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-lg font-bold text-gray-800 mb-4">🚗 {solicitudes.length} Solicitudes disponibles</h2>
            <div className="space-y-3">
              {solicitudes.map(solicitud => (
                <div key={solicitud.id} className="p-4 border rounded-lg">
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <p className="font-semibold text-gray-800">{solicitud.origen_referencia}</p>
                      <p className="text-xs text-gray-500">↓</p>
                      <p className="font-semibold text-gray-800">{solicitud.destino_referencia}</p>
                    </div>
                    <p className="text-sm text-gray-600">El pasajero espera una oferta por plaza</p>
                  </div>
                  <button
                    onClick={() => navigate('/chofer/solicitudes-disponibles')}
                    className="w-full bg-green-900 text-white py-2 rounded hover:bg-green-800 transition font-semibold"
                  >
                    Proponer precio
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {turnoActivo && solicitudes.length === 0 && !viajeActual && (
          <EmptyState 
            icono="📭"
            titulo="Sin solicitudes"
            mensaje="Esperando nuevas solicitudes de viaje en tu zona"
          />
        )}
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
