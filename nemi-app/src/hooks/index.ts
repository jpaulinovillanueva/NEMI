import { useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../config/supabase';

export const useAuth = () => {
  const [usuario, setUsuario] = useState<User | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let authEventReceived = false;

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        authEventReceived = true;
        if (!active) return;
        setUsuario(session?.user || null);
        setError(null);
        setCargando(false);
      }
    );

    const checkAuth = async () => {
      const { data: { session }, error } = await supabase.auth.getSession();
      if (!active || authEventReceived) return;
      if (error) {
        console.error('Error verificando la sesión:', error);
        setError(error.message);
        setCargando(false);
        return;
      }
      setUsuario(session?.user || null);
      setError(null);
      setCargando(false);
    };

    void checkAuth().catch((caught: unknown) => {
      if (!active || authEventReceived) return;
      console.error('Error verificando la sesión:', caught);
      setError(caught instanceof Error ? caught.message : 'No se pudo recuperar la sesión');
      setCargando(false);
    });

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  return { usuario, cargando, error };
};

export const useGeolocalizacion = () => {
  const [ubicacion, setUbicacion] = useState<{ lat: number; lng: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rastreando, setRastreando] = useState(false);
  const watchId = useRef<number | null>(null);

  useEffect(() => () => {
    if (watchId.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
  }, []);

  const iniciarRastreo = () => {
    if (!navigator.geolocation) {
      setError('Geolocalización no soportada en este navegador');
      return;
    }
    if (watchId.current !== null) return detenerRastreo;

    setRastreando(true);
    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        setUbicacion({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        setError(null);
      },
      (err) => {
        setError(err.message);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    );

    return detenerRastreo;
  };

  const detenerRastreo = () => {
    if (watchId.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
    setRastreando(false);
  };

  return { ubicacion, error, rastreando, iniciarRastreo, detenerRastreo };
};

export const useRegionActual = () => {
  const [region, setRegion] = useState<any>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    const cargarRegion = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: perfil } = await supabase
          .from('perfiles')
          .select('region_id')
          .eq('id', user.id)
          .single();

        if (perfil) {
          const { data: regionData } = await supabase
            .from('regiones')
            .select('*')
            .eq('id', perfil.region_id)
            .single();
          setRegion(regionData);
        }
      }
      setCargando(false);
    };

    cargarRegion();
  }, []);

  return { region, cargando };
};

export const useConfiguracionRegional = () => {
  const [config, setConfig] = useState<any>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    const cargarConfig = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: perfil } = await supabase
          .from('perfiles')
          .select('region_id')
          .eq('id', user.id)
          .single();

        if (perfil) {
          const { data: configData } = await supabase
            .from('configuracion_regional')
            .select('*')
            .eq('region_id', perfil.region_id)
            .single();
          setConfig(configData);
        }
      }
      setCargando(false);
    };

    cargarConfig();
  }, []);

  return { config, cargando };
};
