import { useEffect, useState } from 'react';
import { supabase } from '../config/supabase';

export const useAuth = () => {
  const [usuario, setUsuario] = useState<any>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      setUsuario(session?.user || null);
      setCargando(false);
    };

    checkAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUsuario(session?.user || null);
        setCargando(false);
      }
    );

    return () => {
      subscription?.unsubscribe();
    };
  }, []);

  return { usuario, cargando };
};

export const useGeolocalizacion = () => {
  const [ubicacion, setUbicacion] = useState<{ lat: number; lng: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rastreando, setRastreando] = useState(false);

  const iniciarRastreo = () => {
    if (!navigator.geolocation) {
      setError('Geolocalización no soportada en este navegador');
      return;
    }

    setRastreando(true);
    const watchId = navigator.geolocation.watchPosition(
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

    return () => {
      navigator.geolocation.clearWatch(watchId);
      setRastreando(false);
    };
  };

  const detenerRastreo = () => {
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
