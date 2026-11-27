import { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './hooks';
import { useAuthStore, useNotificacionStore } from './stores';
import { authService } from './services/auth';
import { notificationService } from './services/notifications/notification';
import { syncManager } from './services/sync';
import { offlineDb } from './services/offline/database';
import { rolService } from './services/rol';

// Componentes comunes
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { CentroNotificaciones } from './components/common/CentroNotificaciones';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { Loading } from './components/common/States';

// Auth
import { RegistroForm } from './components/auth/RegistroForm';

// Pasajero
import { PasajeroDashboard } from './components/pasajero/Dashboard';
import { MisViajesPasajero } from './components/pasajero/MisViajes';
import { VijajeActivo } from './components/pasajero/VijajeActivo';
import { SolicitudCancelacion } from './components/pasajero/SolicitudCancelacion';
import { CalificacionChofer } from './components/pasajero/CalificacionChofer';
import { CompartirViaje } from './components/pasajero/CompartirViaje';
import { ReportarIncidencia } from './components/pasajero/ReportarIncidencia';
import { SOS } from './components/pasajero/SOS';

// Chofer
import { ChoferDashboard } from './components/chofer/Dashboard';
import { SolicitudesDisponibles } from './components/chofer/SolicitudesDisponibles';
import { ViajeEnProgreso } from './components/chofer/ViajeEnProgreso';
import { RegistroVehiculo } from './components/chofer/RegistroVehiculo';
import { SeleccionVehiculo } from './components/chofer/SeleccionVehiculo';
import { TurnoChofer } from './components/chofer/TurnoChofer';
import { CerrarTurno } from './components/chofer/CerrarTurno';
import { CalificarPasajero } from './components/chofer/CalificarPasajero';
import { HistorialChofer } from './components/chofer/HistorialChofer';

// Comercio
import { ComercialoDashboard } from './components/comercio/Dashboard';
import { RegistroComercio } from './components/comercio/RegistroComercio';
import { GestionProductos } from './components/comercio/GestionProductos';
import { PedidosRecibidos } from './components/comercio/PedidosRecibidos';
import { PedidoDetalle } from './components/comercio/PedidoDetalle';

// Repartidor
import { RepartidorDashboard } from './components/repartidor/Dashboard';
import { MisRelaciones } from './components/repartidor/MisRelaciones';
import { TurnoReparto } from './components/repartidor/TurnoReparto';
import { AsignacionesReparto } from './components/repartidor/AsignacionesReparto';
import { HistorialRepartidor } from './components/repartidor/HistorialRepartidor';

// Soporte
import { SoporteDashboard } from './components/soporte/Dashboard';
import { ListaIncidencias } from './components/soporte/ListaIncidencias';
import { IncidenciaDetalle } from './components/soporte/IncidenciaDetalle';
import { AnalizadorCancelaciones } from './components/soporte/AnalizadorCancelaciones';
import { ManejadorSOS } from './components/soporte/ManejadorSOS';

// Legacy
import { SolicitarViaje } from './components/pasajero/SolicitarViaje';

import 'leaflet/dist/leaflet.css';

function App() {
  const { usuario, cargando } = useAuth();
  const setPerfil = useAuthStore(state => state.setPerfil);
  const agregarNotificacion = useNotificacionStore(state => state.agregarNotificacion);

  useEffect(() => {
    // Inicializar offline
    offlineDb.inicializar();
    syncManager.iniciar();

    // Cargar perfil si hay usuario
    if (usuario) {
      const cargarPerfil = async () => {
        try {
          const perfil = await authService.obtenerPerfil(usuario.id);
          setPerfil(perfil);

          // Inicializar notificaciones
          const token = await notificationService.inicializarNotificaciones(usuario.id);
          if (token) {
            console.log('FCM Token registrado:', token);
          }

          // Cargar historial de notificaciones
          const historial = await notificationService.obtenerHistorial(usuario.id, 20);
          historial?.forEach((notif: any) => {
            agregarNotificacion(notif);
          });
        } catch (error) {
          console.error('Error cargando perfil:', error);
        }
      };

      cargarPerfil();
    }
  }, [usuario, setPerfil, agregarNotificacion]);

  const perfil = useAuthStore(state => state.perfil);

  if (cargando) {
    return <Loading mensaje="Iniciando Nemi..." />;
  }

  // Redirigir a dashboard según rol si ya está autenticado
  if (usuario && perfil) {
    const dashboardUrl = rolService.obtenerRutaDashboard(perfil.tipo_usuario);
    if (window.location.pathname === '/' || window.location.pathname === '/registro') {
      return <Navigate to={dashboardUrl} replace />;
    }
  }

  return (
    <ErrorBoundary>
      <Router>
        <div className="bg-gray-50 min-h-screen">
          <Routes>
            {/* Auth routes */}
            <Route path="/registro" element={<RegistroForm />} />

            {/* Pasajero routes */}
            <Route
              path="/pasajero/dashboard"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <PasajeroDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pasajero/viajes"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <MisViajesPasajero />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pasajero/viaje/:id"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <VijajeActivo />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pasajero/viaje/:id/cancelar"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <SolicitudCancelacion />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pasajero/viaje/:id/calificar"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <CalificacionChofer />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pasajero/viaje/:id/compartir"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <CompartirViaje />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pasajero/incidencias"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <ListaIncidencias />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pasajero/viaje/:id/reportar"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <ReportarIncidencia />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pasajero/sos"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <SOS />
                </ProtectedRoute>
              }
            />

            {/* Chofer routes */}
            <Route
              path="/chofer/dashboard"
              element={
                <ProtectedRoute rolesPermitidos={['chofer']}>
                  <ChoferDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/chofer/registro-vehiculo"
              element={
                <ProtectedRoute rolesPermitidos={['chofer']}>
                  <RegistroVehiculo />
                </ProtectedRoute>
              }
            />
            <Route
              path="/chofer/seleccionar-vehiculo"
              element={
                <ProtectedRoute rolesPermitidos={['chofer']}>
                  <SeleccionVehiculo />
                </ProtectedRoute>
              }
            />
            <Route
              path="/chofer/turno"
              element={
                <ProtectedRoute rolesPermitidos={['chofer']}>
                  <TurnoChofer />
                </ProtectedRoute>
              }
            />
            <Route
              path="/chofer/turno/cierre"
              element={
                <ProtectedRoute rolesPermitidos={['chofer']}>
                  <CerrarTurno />
                </ProtectedRoute>
              }
            />
            <Route
              path="/chofer/solicitudes"
              element={
                <ProtectedRoute rolesPermitidos={['chofer']}>
                  <SolicitudesDisponibles />
                </ProtectedRoute>
              }
            />
            <Route
              path="/chofer/solicitudes-disponibles"
              element={
                <ProtectedRoute rolesPermitidos={['chofer']}>
                  <SolicitudesDisponibles />
                </ProtectedRoute>
              }
            />
            <Route
              path="/chofer/viaje/:id"
              element={
                <ProtectedRoute rolesPermitidos={['chofer']}>
                  <ViajeEnProgreso />
                </ProtectedRoute>
              }
            />
            <Route
              path="/chofer/viaje/:id/calificar"
              element={
                <ProtectedRoute rolesPermitidos={['chofer']}>
                  <CalificarPasajero />
                </ProtectedRoute>
              }
            />
            <Route
              path="/chofer/historial"
              element={
                <ProtectedRoute rolesPermitidos={['chofer']}>
                  <HistorialChofer />
                </ProtectedRoute>
              }
            />

            {/* Comercio routes */}
            <Route
              path="/comercio/dashboard"
              element={
                <ProtectedRoute rolesPermitidos={['comercio']}>
                  <ComercialoDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/comercio/registro"
              element={
                <ProtectedRoute rolesPermitidos={['comercio']}>
                  <RegistroComercio />
                </ProtectedRoute>
              }
            />
            <Route
              path="/comercio/productos"
              element={
                <ProtectedRoute rolesPermitidos={['comercio']}>
                  <GestionProductos />
                </ProtectedRoute>
              }
            />
            <Route
              path="/comercio/pedidos"
              element={
                <ProtectedRoute rolesPermitidos={['comercio']}>
                  <PedidosRecibidos />
                </ProtectedRoute>
              }
            />
            <Route
              path="/comercio/pedido/:id"
              element={
                <ProtectedRoute rolesPermitidos={['comercio']}>
                  <PedidoDetalle />
                </ProtectedRoute>
              }
            />

            {/* Repartidor routes */}
            <Route
              path="/repartidor/dashboard"
              element={
                <ProtectedRoute rolesPermitidos={['repartidor']}>
                  <RepartidorDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/repartidor/mis-relaciones"
              element={
                <ProtectedRoute rolesPermitidos={['repartidor']}>
                  <MisRelaciones />
                </ProtectedRoute>
              }
            />
            <Route
              path="/repartidor/turno"
              element={
                <ProtectedRoute rolesPermitidos={['repartidor']}>
                  <TurnoReparto />
                </ProtectedRoute>
              }
            />
            <Route
              path="/repartidor/asignaciones"
              element={
                <ProtectedRoute rolesPermitidos={['repartidor']}>
                  <AsignacionesReparto />
                </ProtectedRoute>
              }
            />
            <Route
              path="/repartidor/historial"
              element={
                <ProtectedRoute rolesPermitidos={['repartidor']}>
                  <HistorialRepartidor />
                </ProtectedRoute>
              }
            />

            {/* Soporte routes */}
            <Route
              path="/soporte/dashboard"
              element={
                <ProtectedRoute rolesPermitidos={['soporte', 'admin']}>
                  <SoporteDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/soporte/incidencias"
              element={
                <ProtectedRoute rolesPermitidos={['soporte', 'admin']}>
                  <ListaIncidencias />
                </ProtectedRoute>
              }
            />
            <Route
              path="/soporte/incidencia/:id"
              element={
                <ProtectedRoute rolesPermitidos={['soporte', 'admin']}>
                  <IncidenciaDetalle />
                </ProtectedRoute>
              }
            />
            <Route
              path="/soporte/cancelaciones"
              element={
                <ProtectedRoute rolesPermitidos={['soporte', 'admin']}>
                  <AnalizadorCancelaciones />
                </ProtectedRoute>
              }
            />
            <Route
              path="/soporte/sos"
              element={
                <ProtectedRoute rolesPermitidos={['soporte', 'admin']}>
                  <ManejadorSOS />
                </ProtectedRoute>
              }
            />

            {/* Legacy routes - Pasajero */}
            <Route
              path="/viaje"
              element={
                usuario ? (
                  <SolicitarViaje />
                ) : (
                  <Navigate to="/registro" />
                )
              }
            />

            {/* Root route */}
            <Route path="/" element={usuario ? <Navigate to={rolService.obtenerRutaDashboard(perfil?.tipo_usuario || 'pasajero')} /> : <Navigate to="/registro" />} />

            {/* Catch all */}
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>

          {usuario && <CentroNotificaciones />}
        </div>
      </Router>
    </ErrorBoundary>
  );
}

export default App;
