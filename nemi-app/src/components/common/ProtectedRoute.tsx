import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { rolService } from '../../services/rol';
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
    return <Navigate to="/login" replace />;
  }

  if (!perfil || perfil.id !== usuario.id) {
    if (profileError || authError) {
      return (
        <ErrorState
          titulo="No se pudo cargar tu perfil"
          mensaje={profileError || authError || 'Intenta iniciar sesión nuevamente.'}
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
