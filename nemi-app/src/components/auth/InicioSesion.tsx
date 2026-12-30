import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { authService } from '../../services/auth';
import { rolService } from '../../services/rol';
import { useAuthStore } from '../../stores';
import { mensajeErrorSencillo } from '../../utils/userFacingError';

export const InicioSesion: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state;
  const mensajeAuth = typeof routeState === 'object'
    && routeState !== null
    && 'mensajeAuth' in routeState
    && typeof routeState.mensajeAuth === 'string'
    ? routeState.mensajeAuth
    : null;
  const setUsuario = useAuthStore(state => state.setUsuario);
  const setPerfil = useAuthStore(state => state.setPerfil);
  const setTipoUsuario = useAuthStore(state => state.setTipoUsuario);
  const setRegionId = useAuthStore(state => state.setRegionId);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mostrarContrasena, setMostrarContrasena] = useState(false);
  const [error, setError] = useState<string | null>(
    mensajeAuth ? mensajeErrorSencillo(mensajeAuth) : null,
  );
  const [cargando, setCargando] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setCargando(true);
    setError(null);

    try {
      const { user } = await authService.iniciarSesion(email, password);
      if (!user) throw new Error('Supabase Auth no devolvió un usuario.');

      const perfil = await authService.obtenerPerfil(user.id);
      setUsuario(user);
      setPerfil(perfil);
      setTipoUsuario(perfil.tipo_usuario);
      if (perfil.region_id) setRegionId(perfil.region_id);
      navigate(rolService.obtenerRutaDashboard(perfil.tipo_usuario), { replace: true });
    } catch (caught) {
      setError(mensajeErrorSencillo(
        caught,
        'No pudimos iniciar sesión. Revisa tu correo y contraseña e inténtalo otra vez.',
      ));
    } finally {
      setCargando(false);
    }
  };

  return (
    <main className="min-h-screen bg-green-900 px-4 py-8 sm:py-12">
      <section className="mx-auto w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl sm:p-8">
        <h1 className="text-center text-4xl font-bold text-green-950">Nemi</h1>
        <p className="mb-6 mt-2 text-center text-lg text-gray-700">Inicia sesión en tu cuenta</p>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="login-email" className="mb-1 block text-lg font-semibold text-gray-900">
              Correo electrónico
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={event => setEmail(event.target.value)}
              className="w-full rounded-lg border border-gray-500 px-4 py-3 text-lg text-gray-950"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="mb-1 block text-lg font-semibold text-gray-900">
              Contraseña
            </label>
            <div className="flex gap-2">
              <input
                id="login-password"
                name="password"
                type={mostrarContrasena ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={event => setPassword(event.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-gray-500 px-4 py-3 text-lg text-gray-950"
              />
              <button
                type="button"
                onClick={() => setMostrarContrasena(value => !value)}
                className="min-h-12 rounded-lg border border-green-800 px-3 font-semibold text-green-950"
                aria-label={mostrarContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {mostrarContrasena ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button
            type="submit"
            disabled={cargando}
            className="min-h-14 w-full rounded-lg bg-green-800 px-4 py-3 text-lg font-bold text-white hover:bg-green-900 disabled:opacity-60"
          >
            {cargando ? 'Iniciando sesión...' : 'Iniciar sesión'}
          </button>
        </form>

        <div className="mt-6 space-y-3 text-center text-lg">
          <p>
            <Link to="/recuperar-contrasena" className="font-semibold text-green-950 underline">
              Olvidé mi contraseña
            </Link>
          </p>
          <p className="text-gray-700">
            ¿No tienes cuenta? <Link to="/registro" className="font-semibold text-green-950 underline">Registrarse</Link>
          </p>
        </div>
      </section>
    </main>
  );
};
