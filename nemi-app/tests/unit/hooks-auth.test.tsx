import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: {
    auth: {
      getSession: vi.fn(),
      getUser: vi.fn(),
      onAuthStateChange: vi.fn(),
    },
    from: vi.fn(),
  },
}));
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));

import { useAuth, useConfiguracionRegional, useGeolocalizacion, useRegionActual } from '../../src/hooks';

type AuthCallback = (event: string, session: { user: { id: string } } | null) => void;
let authCallback: AuthCallback | undefined;
let unsubscribe: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  authCallback = undefined;
  unsubscribe = vi.fn();
  supabaseMock.auth.getUser.mockResolvedValue({ data: { user: null }, error: null });
  supabaseMock.from.mockReset();
  supabaseMock.auth.onAuthStateChange.mockImplementation((callback: AuthCallback) => {
    authCallback = callback;
    return { data: { subscription: { unsubscribe } } };
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useAuth: recuperación y transiciones de sesión', () => {
  it('mantiene loading hasta restaurar la sesión persistida', async () => {
    const user = { id: 'auth-user-1' };
    supabaseMock.auth.getSession.mockResolvedValue({ data: { session: { user } }, error: null });
    const { result } = renderHook(() => useAuth());

    expect(result.current.cargando).toBe(true);
    await waitFor(() => expect(result.current.cargando).toBe(false));
    expect(result.current.usuario).toEqual(user);
    expect(result.current.error).toBeNull();
  });

  it('aplica cambios de usuario y cierre de sesión emitidos por Supabase', async () => {
    supabaseMock.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.cargando).toBe(false));

    act(() => authCallback?.('SIGNED_IN', { user: { id: 'user-a' } }));
    expect(result.current.usuario?.id).toBe('user-a');
    act(() => authCallback?.('TOKEN_REFRESHED', { user: { id: 'user-b' } }));
    expect(result.current.usuario?.id).toBe('user-b');
    act(() => authCallback?.('SIGNED_OUT', null));
    expect(result.current.usuario).toBeNull();
  });

  it('no reemplaza el usuario del evento por una recuperación de sesión obsoleta', async () => {
    let resolveSession!: (value: { data: { session: { user: { id: string } } }; error: null }) => void;
    supabaseMock.auth.getSession.mockReturnValue(new Promise(resolve => { resolveSession = resolve; }));
    const { result } = renderHook(() => useAuth());

    act(() => authCallback?.('SIGNED_IN', { user: { id: 'new-user' } }));
    await act(async () => resolveSession({ data: { session: { user: { id: 'stale-user' } } }, error: null }));
    expect(result.current.usuario?.id).toBe('new-user');
  });

  it('termina el estado de carga y presenta el error de red al recuperar la sesión', async () => {
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    supabaseMock.auth.getSession.mockResolvedValue({
      data: { session: null },
      error: new Error('network unavailable'),
    });
    const { result } = renderHook(() => useAuth());

    await waitFor(() => expect(result.current.cargando).toBe(false));
    expect(result.current.usuario).toBeNull();
    expect(result.current.error).toBe('network unavailable');
    expect(logError).toHaveBeenCalledOnce();
  });

  it('presenta errores de excepción y cancela la suscripción al desmontar', async () => {
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    supabaseMock.auth.getSession.mockRejectedValue(new Error('connection lost'));
    const { result, unmount } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.error).toBe('connection lost'));

    unmount();
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(logError).toHaveBeenCalledOnce();
  });
});

describe('hooks de ubicación y configuración regional', () => {
  it('informa si la geolocalización no está disponible', () => {
    vi.stubGlobal('navigator', {});
    const { result } = renderHook(() => useGeolocalizacion());

    act(() => result.current.iniciarRastreo());

    expect(result.current.error).toBe('Geolocalización no soportada en este navegador');
    expect(result.current.rastreando).toBe(false);
  });

  it('actualiza coordenadas, informa errores y detiene el rastreo limpiando el watcher', () => {
    let onSuccess: PositionCallback | undefined;
    let onError: PositionErrorCallback | undefined;
    const clearWatch = vi.fn();
    const watchPosition = vi.fn((success: PositionCallback, error?: PositionErrorCallback) => {
      onSuccess = success;
      onError = error;
      return 42;
    });
    vi.stubGlobal('navigator', { geolocation: { watchPosition, clearWatch } });
    const { result, unmount } = renderHook(() => useGeolocalizacion());

    act(() => result.current.iniciarRastreo());
    expect(result.current.rastreando).toBe(true);
    act(() => onSuccess?.({
      coords: { latitude: 18.78, longitude: -98.9 },
    } as GeolocationPosition));
    expect(result.current.ubicacion).toEqual({ lat: 18.78, lng: -98.9 });
    expect(result.current.error).toBeNull();

    act(() => onError?.({ message: 'location denied' } as GeolocationPositionError));
    expect(result.current.error).toBe('location denied');
    act(() => result.current.detenerRastreo());
    expect(result.current.rastreando).toBe(false);
    expect(clearWatch).toHaveBeenCalledWith(42);

    act(() => result.current.iniciarRastreo());
    unmount();
    expect(clearWatch).toHaveBeenCalledTimes(2);
  });

  it('carga región y configuración para la sesión y maneja ausencia de perfil', async () => {
    const region = { id: 'region-1', nombre: 'Jonacatepec' };
    const configuration = { region_id: 'region-1', tarifa_base: 20 };
    const queryChain = (data: unknown) => {
      const chain = { select: vi.fn(), eq: vi.fn(), single: vi.fn().mockResolvedValue({ data, error: null }) };
      chain.select.mockReturnValue(chain);
      chain.eq.mockReturnValue(chain);
      return chain;
    };

    supabaseMock.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'perfiles') return queryChain({ region_id: 'region-1' });
      if (table === 'regiones') return queryChain(region);
      return queryChain(configuration);
    });

    const { result: regionResult } = renderHook(() => useRegionActual());
    await waitFor(() => expect(regionResult.current.cargando).toBe(false));
    expect(regionResult.current.region).toEqual(region);

    const { result: configResult } = renderHook(() => useConfiguracionRegional());
    await waitFor(() => expect(configResult.current.cargando).toBe(false));
    expect(configResult.current.config).toEqual(configuration);

    supabaseMock.from.mockImplementation(() => queryChain(null));
    const { result: noProfileRegion } = renderHook(() => useRegionActual());
    const { result: noProfileConfig } = renderHook(() => useConfiguracionRegional());
    await waitFor(() => {
      expect(noProfileRegion.current.cargando).toBe(false);
      expect(noProfileConfig.current.cargando).toBe(false);
    });
    expect(noProfileRegion.current.region).toBeNull();
    expect(noProfileConfig.current.config).toBeNull();
  });

  it('no consulta PostgREST cuando no hay usuario autenticado', async () => {
    const { result: regionResult } = renderHook(() => useRegionActual());
    const { result: configResult } = renderHook(() => useConfiguracionRegional());

    await waitFor(() => {
      expect(regionResult.current.cargando).toBe(false);
      expect(configResult.current.cargando).toBe(false);
    });
    expect(supabaseMock.from).not.toHaveBeenCalled();
  });
});
