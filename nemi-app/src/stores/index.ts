import { create } from 'zustand';
import type { Perfil } from '../types/database';

interface AuthStore {
  usuario: any | null;
  perfil: Perfil | null;
  tipoUsuario: string | null;
  regionId: string | null;
  cargando: boolean;
  error: string | null;
  setUsuario: (usuario: any) => void;
  setPerfil: (perfil: Perfil | null) => void;
  setTipoUsuario: (tipo: string | null) => void;
  setRegionId: (regionId: string | null) => void;
  setCargando: (cargando: boolean) => void;
  setError: (error: string | null) => void;
  limpiar: () => void;
}

export const useAuthStore = create<AuthStore>((set) => ({
  usuario: null,
  perfil: null,
  tipoUsuario: null,
  regionId: null,
  cargando: false,
  error: null,
  setUsuario: (usuario) => set({ usuario }),
  setPerfil: (perfil) => set({ perfil }),
  setTipoUsuario: (tipo) => set({ tipoUsuario: tipo }),
  setRegionId: (regionId) => set({ regionId }),
  setCargando: (cargando) => set({ cargando }),
  setError: (error) => set({ error }),
  limpiar: () => set({
    usuario: null,
    perfil: null,
    tipoUsuario: null,
    regionId: null,
    cargando: false,
    error: null,
  }),
}));

interface UbicacionStore {
  ubicacion: { lat: number; lng: number } | null;
  rastreando: boolean;
  error: string | null;
  setUbicacion: (ubicacion: { lat: number; lng: number }) => void;
  setRastreando: (rastreando: boolean) => void;
  setError: (error: string | null) => void;
}

export const useUbicacionStore = create<UbicacionStore>((set) => ({
  ubicacion: null,
  rastreando: false,
  error: null,
  setUbicacion: (ubicacion) => set({ ubicacion }),
  setRastreando: (rastreando) => set({ rastreando }),
  setError: (error) => set({ error }),
}));

interface ViajeStore {
  viajeActivo: any | null;
  solicitudActiva: any | null;
  historialViajes: any[];
  cargando: boolean;
  error: string | null;
  setViajeActivo: (viaje: any) => void;
  setSolicitudActiva: (solicitud: any) => void;
  setHistorialViajes: (viajes: any[]) => void;
  setCargando: (cargando: boolean) => void;
  setError: (error: string | null) => void;
  limpiar: () => void;
}

export const useViajeStore = create<ViajeStore>((set) => ({
  viajeActivo: null,
  solicitudActiva: null,
  historialViajes: [],
  cargando: false,
  error: null,
  setViajeActivo: (viaje) => set({ viajeActivo: viaje }),
  setSolicitudActiva: (solicitud) => set({ solicitudActiva: solicitud }),
  setHistorialViajes: (viajes) => set({ historialViajes: viajes }),
  setCargando: (cargando) => set({ cargando }),
  setError: (error) => set({ error }),
  limpiar: () => set({
    viajeActivo: null,
    solicitudActiva: null,
    historialViajes: [],
    error: null,
  }),
}));

interface NotificacionStore {
  notificaciones: any[];
  noLeidas: number;
  mostrarCentro: boolean;
  agregarNotificacion: (notificacion: any) => void;
  marcarComoLeida: (id: string) => void;
  setMostrarCentro: (mostrar: boolean) => void;
  limpiar: () => void;
}

export const useNotificacionStore = create<NotificacionStore>((set) => ({
  notificaciones: [],
  noLeidas: 0,
  mostrarCentro: false,
  agregarNotificacion: (notificacion) => set((state) => ({
    notificaciones: [notificacion, ...state.notificaciones],
    noLeidas: state.noLeidas + (notificacion.leida ? 0 : 1),
  })),
  marcarComoLeida: (id) => set((state) => {
    const notificacion = state.notificaciones.find(n => n.id === id);
    if (notificacion && !notificacion.leida) {
      return {
        notificaciones: state.notificaciones.map(n =>
          n.id === id ? { ...n, leida: true } : n
        ),
        noLeidas: state.noLeidas - 1,
      };
    }
    return state;
  }),
  setMostrarCentro: (mostrar) => set({ mostrarCentro: mostrar }),
  limpiar: () => set({
    notificaciones: [],
    noLeidas: 0,
    mostrarCentro: false,
  }),
}));
