import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { rolService } from '../../services/rol';
import { AccessDenied, Loading } from './States';

interface ProtectedRouteProps {
  children: React.ReactNode;
  rolesPermitidos: string[];
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, rolesPermitidos }) => {
  const { usuario, cargando } = useAuth();
  const perfil = useAuthStore(state => state.perfil);

  if (cargando) {
    return <Loading mensaje="Verificando acceso..." />;
  }

  if (!usuario) {
    return <Navigate to="/registro" replace />;
  }

  if (!perfil) {
    return <Loading mensaje="Cargando perfil..." />;
  }

  if (!rolService.tieneRol(perfil, rolesPermitidos)) {
    return <AccessDenied />;
  }

  return <>{children}</>;
};
