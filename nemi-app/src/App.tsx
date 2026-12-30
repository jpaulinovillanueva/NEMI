import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './hooks';
import { useAuthStore } from './stores';
import { rolService } from './services/rol';
import {
  useNotificationInitialization,
  useOfflineDatabaseInitialization,
  useProfileInitialization,
  useSyncManagerLifecycle,
} from './hooks/useAppInitialization';

// Componentes comunes
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { OfflineSyncStatus } from './components/common/OfflineSyncStatus';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { ErrorState, Loading } from './components/common/States';

const RegistroForm = lazy(() => import('./components/auth/RegistroForm').then(module => ({ default: module.RegistroForm })));
const InicioSesion = lazy(() => import('./components/auth/InicioSesion').then(module => ({ default: module.InicioSesion })));
const RecuperarContrasena = lazy(() => import('./components/auth/RecuperarContrasena').then(module => ({ default: module.RecuperarContrasena })));
const NuevaContrasena = lazy(() => import('./components/auth/NuevaContrasena').then(module => ({ default: module.NuevaContrasena })));
const CentroNotificaciones = lazy(() => import('./components/common/CentroNotificaciones').then(module => ({ default: module.CentroNotificaciones })));
const PasajeroDashboard = lazy(() => import('./components/pasajero/Dashboard').then(module => ({ default: module.PasajeroDashboard })));
const MisViajesPasajero = lazy(() => import('./components/pasajero/MisViajes').then(module => ({ default: module.MisViajesPasajero })));
const ViajeActivo = lazy(() => import('./components/pasajero/ViajeActivo').then(module => ({ default: module.ViajeActivo })));
const SolicitudCancelacion = lazy(() => import('./components/pasajero/SolicitudCancelacion').then(module => ({ default: module.SolicitudCancelacion })));
const SolicitarViaje = lazy(() => import('./components/pasajero/SolicitarViaje').then(module => ({ default: module.SolicitarViaje })));
const MandadoEnProgreso = lazy(() => import('./components/common/MandadoEnProgreso').then(module => ({ default: module.MandadoEnProgreso })));
const CalificacionChofer = lazy(() => import('./components/pasajero/CalificacionChofer').then(module => ({ default: module.CalificacionChofer })));
const CompartirViaje = lazy(() => import('./components/pasajero/CompartirViaje').then(module => ({ default: module.CompartirViaje })));
const ViajeCompartido = lazy(() => import('./components/pasajero/ViajeCompartido').then(module => ({ default: module.ViajeCompartido })));
const ReportarIncidencia = lazy(() => import('./components/pasajero/ReportarIncidencia').then(module => ({ default: module.ReportarIncidencia })));
const MisIncidencias = lazy(() => import('./components/pasajero/MisIncidencias').then(module => ({ default: module.MisIncidencias })));
const SOS = lazy(() => import('./components/pasajero/SOS').then(module => ({ default: module.SOS })));
const ChoferDashboard = lazy(() => import('./components/chofer/Dashboard').then(module => ({ default: module.ChoferDashboard })));
const SolicitudesDisponibles = lazy(() => import('./components/chofer/SolicitudesDisponibles').then(module => ({ default: module.SolicitudesDisponibles })));
const ViajeEnProgreso = lazy(() => import('./components/chofer/ViajeEnProgreso').then(module => ({ default: module.ViajeEnProgreso })));
const RegistroVehiculo = lazy(() => import('./components/chofer/RegistroVehiculo').then(module => ({ default: module.RegistroVehiculo })));
const SeleccionVehiculo = lazy(() => import('./components/chofer/SeleccionVehiculo').then(module => ({ default: module.SeleccionVehiculo })));
const TurnoChofer = lazy(() => import('./components/chofer/TurnoChofer').then(module => ({ default: module.TurnoChofer })));
const CerrarTurno = lazy(() => import('./components/chofer/CerrarTurno').then(module => ({ default: module.CerrarTurno })));
const CalificarPasajero = lazy(() => import('./components/chofer/CalificarPasajero').then(module => ({ default: module.CalificarPasajero })));
const HistorialChofer = lazy(() => import('./components/chofer/HistorialChofer').then(module => ({ default: module.HistorialChofer })));
const ComercialoDashboard = lazy(() => import('./components/comercio/Dashboard').then(module => ({ default: module.ComercialoDashboard })));
const RegistroComercio = lazy(() => import('./components/comercio/RegistroComercio').then(module => ({ default: module.RegistroComercio })));
const GestionProductos = lazy(() => import('./components/comercio/GestionProductos').then(module => ({ default: module.GestionProductos })));
const PedidosRecibidos = lazy(() => import('./components/comercio/PedidosRecibidos').then(module => ({ default: module.PedidosRecibidos })));
const PedidoDetalle = lazy(() => import('./components/comercio/PedidoDetalle').then(module => ({ default: module.PedidoDetalle })));
const RepartidorDashboard = lazy(() => import('./components/repartidor/Dashboard').then(module => ({ default: module.RepartidorDashboard })));
const MisRelaciones = lazy(() => import('./components/repartidor/MisRelaciones').then(module => ({ default: module.MisRelaciones })));
const TurnoReparto = lazy(() => import('./components/repartidor/TurnoReparto').then(module => ({ default: module.TurnoReparto })));
const AsignacionesReparto = lazy(() => import('./components/repartidor/AsignacionesReparto').then(module => ({ default: module.AsignacionesReparto })));
const HistorialRepartidor = lazy(() => import('./components/repartidor/HistorialRepartidor').then(module => ({ default: module.HistorialRepartidor })));
const SoporteDashboard = lazy(() => import('./components/soporte/Dashboard').then(module => ({ default: module.SoporteDashboard })));
const ListaIncidencias = lazy(() => import('./components/soporte/ListaIncidencias').then(module => ({ default: module.ListaIncidencias })));
const IncidenciaDetalle = lazy(() => import('./components/soporte/IncidenciaDetalle').then(module => ({ default: module.IncidenciaDetalle })));
const AnalizadorCancelaciones = lazy(() => import('./components/soporte/AnalizadorCancelaciones').then(module => ({ default: module.AnalizadorCancelaciones })));
const GestionCasosCancelacion = lazy(() => import('./components/soporte/GestionCasosCancelacion').then(module => ({ default: module.GestionCasosCancelacion })));
const ManejadorSOS = lazy(() => import('./components/soporte/ManejadorSOS').then(module => ({ default: module.ManejadorSOS })));

function App() {
  const { usuario, cargando } = useAuth();
  useOfflineDatabaseInitialization();
  useSyncManagerLifecycle();
  useProfileInitialization(usuario);

  const perfil = useAuthStore(state => state.perfil);
  const profileError = useAuthStore(state => state.error);
  useNotificationInitialization(usuario, perfil);
  const dashboardUrl = usuario && perfil && perfil.id === usuario.id
    ? rolService.obtenerRutaDashboard(perfil.tipo_usuario)
    : null;

  if (cargando) {
    return <Loading mensaje="Iniciando Nemi..." />;
  }

  return (
    <ErrorBoundary>
      <Router>
        <div className="bg-gray-50 min-h-screen">
          <Suspense fallback={<Loading mensaje="Cargando sección..." />}>
          <Routes>
            <Route
              path="/"
              element={!usuario
                ? <Navigate to="/login" replace />
                : dashboardUrl
                  ? <Navigate to={dashboardUrl} replace />
                  : profileError
                    ? <ErrorState titulo="No se pudo cargar tu perfil" mensaje={profileError} />
                    : <Loading mensaje="Cargando perfil..." />}
            />
            {/* Auth routes */}
            <Route
              path="/login"
              element={usuario
                ? dashboardUrl
                  ? <Navigate to={dashboardUrl} replace />
                  : profileError
                    ? <ErrorState titulo="No se pudo cargar tu perfil" mensaje={profileError} />
                    : <Loading mensaje="Cargando perfil..." />
                : <InicioSesion />}
            />
            <Route
              path="/registro"
              element={usuario
                ? dashboardUrl
                  ? <Navigate to={dashboardUrl} replace />
                  : profileError
                    ? <ErrorState titulo="No se pudo cargar tu perfil" mensaje={profileError} />
                    : <Loading mensaje="Cargando perfil..." />
                : <RegistroForm />}
            />
            <Route path="/recuperar-contrasena" element={<RecuperarContrasena />} />
            <Route path="/nueva-contrasena" element={<NuevaContrasena />} />
            <Route
              path="/ayuda"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero', 'chofer', 'comercio', 'repartidor', 'soporte', 'admin']}>
                  <ReportarIncidencia />
                </ProtectedRoute>
              }
            />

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
              path="/pasajero/solicitar-viaje"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <SolicitarViaje />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pasajero/mandados"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <MandadoEnProgreso modo="solicitar" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/mandado/:id"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero', 'chofer']}>
                  <MandadoEnProgreso />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pasajero/viaje/:id"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <ViajeActivo />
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
                  <MisIncidencias />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pasajero/incidencias/:id"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <MisIncidencias />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pasajero/incidencias/reportar"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <ReportarIncidencia />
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
              path="/chofer/mandados-disponibles"
              element={
                <ProtectedRoute rolesPermitidos={['chofer']}>
                  <MandadoEnProgreso modo="disponibles" />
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
              path="/soporte/casos-cancelacion"
              element={
                <ProtectedRoute rolesPermitidos={['soporte', 'admin']}>
                  <GestionCasosCancelacion />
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
            <Route path="/viaje/compartido/:token" element={<ViajeCompartido />} />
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

            {/* Legacy route - Pasajero */}
            <Route
              path="/viaje"
              element={
                <ProtectedRoute rolesPermitidos={['pasajero']}>
                  <SolicitarViaje />
                </ProtectedRoute>
              }
            />

            {/* Catch all */}
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>

          {usuario && <CentroNotificaciones />}
          </Suspense>
          {usuario && <OfflineSyncStatus usuarioId={usuario.id} />}
        </div>
      </Router>
    </ErrorBoundary>
  );
}

export default App;
