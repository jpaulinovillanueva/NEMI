import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { rolService } from '../../services/rol';
import { mensajeErrorSencillo } from '../../utils/userFacingError';
import { AccessDenied, ErrorState, Loading } from './States';

interface ProtectedRouteProps {
  children: React.ReactNode;
  rolesPermitidos: string[];
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, rolesPermitidos }) => {
  const { usuario, cargando, error: authError } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const profileError = useAuthStore(state => state.error);

  if (cargando) {
    return <Loading mensaje="Verificando acceso..." />;
  }

  if (!usuario) {
    const mensajeAuth = authError
      ? mensajeErrorSencillo(authError, 'No pudimos revisar tu sesión. Inicia sesión de nuevo.')
      : 'Tu sesión ya no está activa. Inicia sesión para continuar.';
    return <Navigate to="/login" replace state={{ mensajeAuth }} />;
  }

  if (!perfil || perfil.id !== usuario.id) {
    if (profileError || authError) {
      return (
        <ErrorState
          titulo="No se pudo cargar tu perfil"
          mensaje={mensajeErrorSencillo(
            profileError || authError,
            'No se pudo cargar tu perfil. Revisa tu conexión o inicia sesión de nuevo.',
          )}
        />
      );
    }
    return <Loading mensaje="Cargando perfil..." />;
  }

  if (!rolService.tieneRol(perfil, rolesPermitidos)) {
    return <AccessDenied />;
  }

  return <>{children}</>;
};
