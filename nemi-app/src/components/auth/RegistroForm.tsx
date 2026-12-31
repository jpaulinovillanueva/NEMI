import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authService, type DatosComercioRegistro, type RolRegistroPublico } from '../../services/auth';
import { rolService } from '../../services/rol';
import { supabase } from '../../config/supabase';
import { useAuthStore } from '../../stores';
import type { Perfil, Region } from '../../types/database';
import MapPinSelector from '../common/MapPinSelector';

type RegionDisponible = Pick<Region, 'id' | 'nombre' | 'estado' | 'lat_centro' | 'lng_centro'>;
type PasoRegion = 'formulario' | 'ubicacion' | 'confirmacion' | 'manual' | 'datos-comercio' | 'correo-pendiente';
type DatosComercioFormulario = Omit<DatosComercioRegistro, 'lat' | 'lng'> & {
  lat: number | null;
  lng: number | null;
};

const gradosARadianes = (grados: number) => grados * Math.PI / 180;

function distanciaKm(latitud: number, longitud: number, region: RegionDisponible) {
  const deltaLatitud = gradosARadianes(region.lat_centro - latitud);
  const deltaLongitud = gradosARadianes(region.lng_centro - longitud);
  const a = Math.sin(deltaLatitud / 2) ** 2
    + Math.cos(gradosARadianes(latitud))
    * Math.cos(gradosARadianes(region.lat_centro))
    * Math.sin(deltaLongitud / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const RegistroForm: React.FC = () => {
  const navigate = useNavigate();
  const setUsuario = useAuthStore(state => state.setUsuario);
  const setPerfil = useAuthStore(state => state.setPerfil);
  const [regiones, setRegiones] = useState<RegionDisponible[]>([]);
  const [regionCandidataId, setRegionCandidataId] = useState('');
  const [regionManualId, setRegionManualId] = useState('');
  const [pasoRegion, setPasoRegion] = useState<PasoRegion>('formulario');
  const [cargandoRegiones, setCargandoRegiones] = useState(true);
  const [cargando, setCargando] = useState(false);
  const [mostrandoContrasena, setMostrandoContrasena] = useState(false);
  const [errorRegistro, setErrorRegistro] = useState<string | null>(null);
  const [datosComercio, setDatosComercio] = useState<DatosComercioFormulario>({
    nombre_establecimiento: '',
    lat: null,
    lng: null,
    direccion_local: '',
    horario_apertura: '',
    horario_cierre: '',
  });
  const [formData, setFormData] = useState<{
    email: string;
    password: string;
    nombre: string;
    telefono: string;
    tipoUsuario: RolRegistroPublico;
  }>({
    email: '',
    password: '',
    nombre: '',
    telefono: '',
    tipoUsuario: 'pasajero',
  });

  useEffect(() => {
    let active = true;
    const cargarRegiones = async () => {
      try {
        const { data, error } = await supabase
          .from('regiones')
          .select('id, nombre, estado, lat_centro, lng_centro')
          .eq('activo', true)
          .eq('operativa', true)
          .order('nombre');
        if (!active) return;
        if (error) {
          setErrorRegistro('No pudimos cargar las regiones. Inténtalo de nuevo más tarde.');
          return;
        }
        setRegiones(data ?? []);
      } catch {
        if (active) setErrorRegistro('No pudimos cargar las regiones. Inténtalo de nuevo más tarde.');
      } finally {
        if (active) setCargandoRegiones(false);
      }
    };
    void cargarRegiones();
    return () => {
      active = false;
    };
  }, []);

  const crearCuenta = async (regionId: string, comercio?: DatosComercioRegistro) => {
    setCargando(true);
    setErrorRegistro(null);
    try {
      const result = await authService.registrarse(
        formData.email,
        formData.password,
        formData.nombre,
        formData.telefono,
        formData.tipoUsuario,
        regionId,
        null,
        comercio,
      );
      if (!result.user) {
        throw new Error('registration-failed');
      }
      if (!result.session) {
        setPasoRegion('correo-pendiente');
        return;
      }

      let perfil: Perfil | null;
      try {
        perfil = await authService.obtenerPerfil(result.user.id);
      } catch {
        throw new Error('profile-unavailable');
      }
      if (!perfil) throw new Error('profile-not-found');

      setPerfil(perfil);
      setUsuario(result.user);
      navigate(rolService.obtenerRutaDashboard(perfil.tipo_usuario || formData.tipoUsuario), { replace: true });
    } catch {
      setErrorRegistro('No pudimos crear tu cuenta. Revisa tus datos e inténtalo de nuevo.');
    } finally {
      setCargando(false);
    }
  };

  const continuarConRegion = (regionId: string) => {
    setRegionCandidataId(regionId);
    if (formData.tipoUsuario === 'comercio') {
      setDatosComercio(current => ({ ...current, lat: null, lng: null }));
      setPasoRegion('datos-comercio');
      return;
    }
    void crearCuenta(regionId);
  };

  const registrarComercio = () => {
    if (
      datosComercio.lat === null
      || datosComercio.lng === null
      || !datosComercio.nombre_establecimiento.trim()
      || !datosComercio.direccion_local.trim()
      || !datosComercio.horario_apertura
      || !datosComercio.horario_cierre
    ) {
      setErrorRegistro('Marca en el mapa dónde está tu comercio y completa sus datos.');
      return;
    }
    void crearCuenta(regionCandidataId, {
      ...datosComercio,
      lat: datosComercio.lat,
      lng: datosComercio.lng,
    });
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setErrorRegistro(null);
    setPasoRegion('ubicacion');
  };

  const usarUbicacion = () => {
    if (!navigator.geolocation) {
      setErrorRegistro('No pudimos obtener tu ubicación. Elige tu región de la lista.');
      setPasoRegion('manual');
      return;
    }

    setCargando(true);
    navigator.geolocation.getCurrentPosition(
      position => {
        const regionMasCercana = regiones.reduce<RegionDisponible | null>((cercana, region) => (
          !cercana || distanciaKm(position.coords.latitude, position.coords.longitude, region)
            < distanciaKm(position.coords.latitude, position.coords.longitude, cercana)
            ? region
            : cercana
        ), null);
        setCargando(false);
        if (!regionMasCercana) {
          setErrorRegistro('No encontramos regiones operativas. Inténtalo de nuevo más tarde.');
          setPasoRegion('manual');
          return;
        }
        setRegionCandidataId(regionMasCercana.id);
        setPasoRegion('confirmacion');
      },
      () => {
        setCargando(false);
        setErrorRegistro('No pudimos obtener tu ubicación. Elige tu región de la lista.');
        setPasoRegion('manual');
      },
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 10000 },
    );
  };

  const regionCandidata = regiones.find(region => region.id === regionCandidataId);

  return (
    <main className="min-h-screen bg-green-900 px-4 py-8 sm:py-12">
      <section className="mx-auto w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl sm:p-8">
        <h1 className="text-center text-4xl font-bold text-green-950">Nemi</h1>
        <p className="mb-6 mt-2 text-center text-lg text-gray-700">Crea tu cuenta</p>

        {errorRegistro && (
          <div role="alert" className="mb-5 rounded-lg border border-red-300 bg-red-50 p-4 text-lg text-red-900">
            {errorRegistro}
          </div>
        )}

        {pasoRegion === 'formulario' && (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="registro-nombre" className="mb-1 block text-lg font-semibold text-gray-900">
                Nombre completo
              </label>
              <input
                id="registro-nombre"
                name="nombre"
                type="text"
                autoComplete="name"
                value={formData.nombre}
                onChange={event => setFormData(current => ({ ...current, nombre: event.target.value }))}
                required
                className="w-full rounded-lg border border-gray-500 px-4 py-3 text-lg text-gray-950"
              />
            </div>

            <div>
              <label htmlFor="registro-email" className="mb-1 block text-lg font-semibold text-gray-900">
                Correo electrónico
              </label>
              <input
                id="registro-email"
                name="email"
                type="email"
                autoComplete="email"
                value={formData.email}
                onChange={event => setFormData(current => ({ ...current, email: event.target.value }))}
                required
                className="w-full rounded-lg border border-gray-500 px-4 py-3 text-lg text-gray-950"
              />
            </div>

            <div>
              <label htmlFor="registro-telefono" className="mb-1 block text-lg font-semibold text-gray-900">
                Teléfono
              </label>
              <input
                id="registro-telefono"
                name="telefono"
                type="tel"
                autoComplete="tel"
                value={formData.telefono}
                onChange={event => setFormData(current => ({ ...current, telefono: event.target.value }))}
                required
                className="w-full rounded-lg border border-gray-500 px-4 py-3 text-lg text-gray-950"
              />
            </div>

            <div>
              <label htmlFor="registro-password" className="mb-1 block text-lg font-semibold text-gray-900">
                Contraseña (mínimo 8 caracteres)
              </label>
              <div className="flex gap-2">
                <input
                  id="registro-password"
                  name="password"
                  type={mostrandoContrasena ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  value={formData.password}
                  onChange={event => setFormData(current => ({ ...current, password: event.target.value }))}
                  required
                  className="min-w-0 flex-1 rounded-lg border border-gray-500 px-4 py-3 text-lg text-gray-950"
                />
                <button
                  type="button"
                  onClick={() => setMostrandoContrasena(value => !value)}
                  className="min-h-12 rounded-lg border border-green-800 px-3 font-semibold text-green-950"
                  aria-label={mostrandoContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {mostrandoContrasena ? 'Ocultar' : 'Mostrar'}
                </button>
              </div>
            </div>

            <fieldset>
              <legend className="mb-2 text-lg font-semibold text-gray-900">¿Qué eres?</legend>
              <div className="grid grid-cols-2 gap-3">
                {([
                  ['pasajero', 'Pasajero'],
                  ['chofer', 'Chofer'],
                  ['comercio', 'Comercio'],
                  ['repartidor', 'Repartidor'],
                ] as const).map(([role, label]) => (
                  <button
                    key={role}
                    type="button"
                    aria-pressed={formData.tipoUsuario === role}
                    onClick={() => setFormData(current => ({ ...current, tipoUsuario: role }))}
                    className={`min-h-14 rounded-lg border-2 px-3 text-lg font-semibold ${
                      formData.tipoUsuario === role
                        ? 'border-green-900 bg-green-100 text-green-950'
                        : 'border-gray-500 bg-white text-gray-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>

            <button
              type="submit"
              disabled={cargando}
              className="min-h-14 w-full rounded-lg bg-green-800 px-4 py-3 text-lg font-bold text-white hover:bg-green-900 disabled:opacity-60"
            >
              Continuar
            </button>
          </form>
        )}

        {pasoRegion === 'ubicacion' && (
          <section aria-labelledby="ubicacion-titulo" className="space-y-5">
            <h2 id="ubicacion-titulo" className="text-2xl font-bold text-gray-950">Elige tu región</h2>
            <p className="text-lg text-gray-800">
              Podemos usar tu ubicación aproximada para mostrarte los mototaxis de tu zona. No guardaremos tu ubicación exacta.
            </p>
            <button
              type="button"
              onClick={usarUbicacion}
              disabled={cargando || cargandoRegiones}
              className="min-h-14 w-full rounded-lg bg-green-800 px-4 py-3 text-lg font-bold text-white disabled:opacity-60"
            >
              {cargando ? 'Buscando región...' : 'Usar mi ubicación'}
            </button>
            <button
              type="button"
              onClick={() => setPasoRegion('manual')}
              className="min-h-14 w-full rounded-lg border-2 border-green-900 px-4 py-3 text-lg font-bold text-green-950"
            >
              Elegir región manualmente
            </button>
          </section>
        )}

        {pasoRegion === 'confirmacion' && regionCandidata && (
          <section aria-labelledby="confirmar-region-titulo" className="space-y-5">
            <h2 id="confirmar-region-titulo" className="text-2xl font-bold text-gray-950">
              Estás en {regionCandidata.nombre}, ¿correcto?
            </h2>
            <p className="text-lg text-gray-800">{regionCandidata.estado}</p>
            <button
              type="button"
              onClick={() => continuarConRegion(regionCandidata.id)}
              disabled={cargando}
              className="min-h-14 w-full rounded-lg bg-green-800 px-4 py-3 text-lg font-bold text-white disabled:opacity-60"
            >
              {formData.tipoUsuario === 'comercio' ? 'Continuar con los datos del comercio' : 'Sí, es correcto'}
            </button>
            <button
              type="button"
              onClick={() => setPasoRegion('manual')}
              disabled={cargando}
              className="min-h-14 w-full rounded-lg border-2 border-green-900 px-4 py-3 text-lg font-bold text-green-950"
            >
              Cambiar
            </button>
          </section>
        )}

        {pasoRegion === 'manual' && (
          <section aria-labelledby="region-manual-titulo" className="space-y-4">
            <h2 id="region-manual-titulo" className="text-2xl font-bold text-gray-950">Elige tu región</h2>
            {cargandoRegiones ? (
              <p role="status" className="text-lg text-gray-800">Cargando regiones...</p>
            ) : regiones.length ? (
              <>
                <div role="group" aria-label="Regiones operativas" className="space-y-2">
                  {regiones.map(region => (
                    <button
                      key={region.id}
                      type="button"
                      aria-pressed={regionManualId === region.id}
                      onClick={() => setRegionManualId(region.id)}
                      className={`min-h-14 w-full rounded-lg border-2 px-4 py-3 text-left text-lg font-semibold ${
                        regionManualId === region.id
                          ? 'border-green-900 bg-green-100 text-green-950'
                          : 'border-gray-500 bg-white text-gray-900'
                      }`}
                    >
                      {region.nombre}, {region.estado}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!regionManualId || cargando}
                  onClick={() => continuarConRegion(regionManualId)}
                  className="min-h-14 w-full rounded-lg bg-green-800 px-4 py-3 text-lg font-bold text-white disabled:opacity-60"
                >
                  {formData.tipoUsuario === 'comercio' ? 'Continuar con los datos del comercio' : 'Continuar con esta región'}
                </button>
              </>
            ) : (
              <p className="text-lg text-gray-800">No hay regiones operativas disponibles por ahora. Inténtalo más tarde.</p>
            )}
          </section>
        )}

        {pasoRegion === 'datos-comercio' && regionCandidata && (
          <section aria-labelledby="datos-comercio-titulo" className="space-y-5">
            <h2 id="datos-comercio-titulo" className="text-2xl font-bold text-gray-950">Datos de tu comercio</h2>
            <p className="text-lg text-gray-800">
              En la región {regionCandidata.nombre}, marca el local en el mapa. El teléfono será el que ya registraste.
            </p>
            <div>
              <label htmlFor="registro-comercio-nombre" className="mb-1 block text-lg font-semibold text-gray-900">
                Nombre del comercio
              </label>
              <input
                id="registro-comercio-nombre"
                value={datosComercio.nombre_establecimiento}
                onChange={event => setDatosComercio(current => ({
                  ...current,
                  nombre_establecimiento: event.target.value,
                }))}
                required
                className="w-full rounded-lg border border-gray-500 px-4 py-3 text-lg text-gray-950"
              />
            </div>
            <MapPinSelector
              lat={regionCandidata.lat_centro}
              lng={regionCandidata.lng_centro}
              iniciarSinPin
              referencia={datosComercio.direccion_local}
              onReferenciaChange={direccion_local => setDatosComercio(current => ({ ...current, direccion_local }))}
              titulo="Ubica tu comercio"
              onUbicacionSeleccionada={(lat, lng) => setDatosComercio(current => ({ ...current, lat, lng }))}
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="registro-horario-apertura" className="mb-1 block font-semibold text-gray-900">
                  Abre a las
                </label>
                <input
                  id="registro-horario-apertura"
                  type="time"
                  value={datosComercio.horario_apertura}
                  onChange={event => setDatosComercio(current => ({
                    ...current,
                    horario_apertura: event.target.value,
                  }))}
                  required
                  className="w-full rounded-lg border border-gray-500 px-3 py-2 text-lg text-gray-950"
                />
              </div>
              <div>
                <label htmlFor="registro-horario-cierre" className="mb-1 block font-semibold text-gray-900">
                  Cierra a las
                </label>
                <input
                  id="registro-horario-cierre"
                  type="time"
                  value={datosComercio.horario_cierre}
                  onChange={event => setDatosComercio(current => ({
                    ...current,
                    horario_cierre: event.target.value,
                  }))}
                  required
                  className="w-full rounded-lg border border-gray-500 px-3 py-2 text-lg text-gray-950"
                />
              </div>
            </div>
            <p role="status" className="text-lg text-gray-800">
              {datosComercio.lat === null || datosComercio.lng === null
                ? 'Toca el mapa para marcar el local.'
                : 'Ubicación del local marcada.'}
            </p>
            <button
              type="button"
              onClick={registrarComercio}
              disabled={
                cargando
                || datosComercio.lat === null
                || datosComercio.lng === null
                || !datosComercio.direccion_local.trim()
                || !datosComercio.horario_apertura
                || !datosComercio.horario_cierre
              }
              className="min-h-14 w-full rounded-lg bg-green-800 px-4 py-3 text-lg font-bold text-white disabled:opacity-60"
            >
              {cargando ? 'Creando cuenta...' : 'Crear cuenta de comercio'}
            </button>
          </section>
        )}

        {pasoRegion === 'correo-pendiente' && (
          <section aria-labelledby="confirmar-correo-titulo" className="space-y-5" role="status">
            <h2 id="confirmar-correo-titulo" className="text-2xl font-bold text-gray-950">Revisa tu correo</h2>
            <p className="text-lg text-gray-800">
              Te mandamos un mensaje a {formData.email}. Confirma tu correo y después inicia sesión.
            </p>
            <Link
              to="/login"
              className="inline-flex min-h-14 w-full items-center justify-center rounded-lg bg-green-800 px-4 py-3 text-lg font-bold text-white"
            >
              Ir a iniciar sesión
            </Link>
          </section>
        )}

        <p className="mt-6 text-center text-lg text-gray-700">
          ¿Ya tienes cuenta? <Link to="/login" className="font-semibold text-green-950 underline">Iniciar sesión</Link>
        </p>
      </section>
    </main>
  );
};
