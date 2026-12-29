import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authService } from '../../services/auth';

type EstadoSesion = 'comprobando' | 'valida' | 'invalida';

export const NuevaContrasena: React.FC = () => {
  const navigate = useNavigate();
  const [estadoSesion, setEstadoSesion] = useState<EstadoSesion>('comprobando');
  const [password, setPassword] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [mostrarContrasena, setMostrarContrasena] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [cerrandoSesion, setCerrandoSesion] = useState(false);
  const [actualizada, setActualizada] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const urlSearch = new URLSearchParams(window.location.search);
    const hashSearch = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (urlSearch.has('error') || hashSearch.has('error')) {
      setEstadoSesion('invalida');
      return () => {
        active = false;
      };
    }

    void authService.obtenerSesionRecuperacion()
      .then(session => {
        if (active) setEstadoSesion(session ? 'valida' : 'invalida');
      })
      .catch(() => {
        if (active) setEstadoSesion('invalida');
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (password !== confirmacion) {
      setError('Las contraseñas no coinciden. Revísalas e inténtalo otra vez.');
      return;
    }

    setCargando(true);
    try {
      await authService.actualizarContrasena(password);
      setActualizada(true);
      setPassword('');
      setConfirmacion('');
    } catch {
      setError('No pudimos guardar la contraseña. Si el enlace venció, solicita uno nuevo e inténtalo otra vez.');
    } finally {
      setCargando(false);
    }
  };

  const volverAIniciarSesion = async () => {
    setCerrandoSesion(true);
    setError(null);
    try {
      await authService.cerrarSesion();
      navigate('/login', { replace: true });
    } catch {
      setError('La contraseña se actualizó, pero no pudimos cerrar la sesión. Inténtalo de nuevo.');
    } finally {
      setCerrandoSesion(false);
    }
  };

  return (
    <main className="min-h-screen bg-green-900 px-4 py-8 sm:py-12">
      <section className="mx-auto w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl sm:p-8">
        <h1 className="text-center text-4xl font-bold text-green-950">Crea una contraseña nueva</h1>

        {estadoSesion === 'comprobando' ? (
          <p role="status" className="mt-6 text-center text-lg text-gray-800">Comprobando el enlace...</p>
        ) : estadoSesion === 'invalida' ? (
          <div className="mt-6 space-y-5">
            <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-lg text-red-900">
              El enlace venció o no es válido. Solicita uno nuevo para continuar.
            </p>
            <Link
              to="/recuperar-contrasena"
              className="flex min-h-14 items-center justify-center rounded-lg bg-green-800 px-4 py-3 text-center text-lg font-bold text-white"
            >
              Pedir otro enlace
            </Link>
          </div>
        ) : actualizada ? (
          <div className="mt-6 space-y-5">
            <p role="status" className="rounded-lg border border-green-800 bg-green-50 p-4 text-lg font-semibold text-green-950">
              Tu contraseña se actualizó. Ya puedes volver a iniciar sesión.
            </p>
            {error && <p role="alert" className="text-lg text-red-800">{error}</p>}
            <button
              type="button"
              onClick={() => void volverAIniciarSesion()}
              disabled={cerrandoSesion}
              className="min-h-14 w-full rounded-lg bg-green-800 px-4 py-3 text-lg font-bold text-white disabled:opacity-60"
            >
              {cerrandoSesion ? 'Cerrando sesión...' : 'Volver a iniciar sesión'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            {error && (
              <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-lg text-red-900">
                {error}
              </p>
            )}
            <div>
              <label htmlFor="nueva-password" className="mb-1 block text-lg font-semibold text-gray-900">
                Nueva contraseña (mínimo 8 caracteres)
              </label>
              <input
                id="nueva-password"
                name="password"
                type={mostrarContrasena ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={event => setPassword(event.target.value)}
                className="w-full rounded-lg border border-gray-500 px-4 py-3 text-lg text-gray-950"
              />
            </div>
            <div>
              <label htmlFor="confirmar-password" className="mb-1 block text-lg font-semibold text-gray-900">
                Repite la contraseña
              </label>
              <input
                id="confirmar-password"
                name="confirmacion"
                type={mostrarContrasena ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmacion}
                onChange={event => setConfirmacion(event.target.value)}
                className="w-full rounded-lg border border-gray-500 px-4 py-3 text-lg text-gray-950"
              />
            </div>
            <button
              type="button"
              onClick={() => setMostrarContrasena(value => !value)}
              className="min-h-12 rounded-lg border border-green-800 px-4 py-2 font-semibold text-green-950"
              aria-label={mostrarContrasena ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
            >
              {mostrarContrasena ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
            </button>
            <button
              type="submit"
              disabled={cargando}
              className="min-h-14 w-full rounded-lg bg-green-800 px-4 py-3 text-lg font-bold text-white hover:bg-green-900 disabled:opacity-60"
            >
              {cargando ? 'Guardando...' : 'Guardar contraseña'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
};
