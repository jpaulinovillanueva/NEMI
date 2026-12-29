import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { authService } from '../../services/auth';

const MENSAJE_CONFIRMACION = 'Si tu correo está registrado, te enviamos un enlace para crear una contraseña nueva.';

export const RecuperarContrasena: React.FC = () => {
  const [email, setEmail] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setCargando(true);
    setError(null);
    try {
      await authService.solicitarRecuperacion(email, `${window.location.origin}/nueva-contrasena`);
      setEnviado(true);
    } catch {
      setError('No pudimos enviar el enlace ahora. Revisa tu conexión e inténtalo más tarde.');
    } finally {
      setCargando(false);
    }
  };

  return (
    <main className="min-h-screen bg-green-900 px-4 py-8 sm:py-12">
      <section className="mx-auto w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl sm:p-8">
        <h1 className="text-center text-4xl font-bold text-green-950">Recupera tu contraseña</h1>
        <p className="mb-6 mt-3 text-center text-lg text-gray-800">
          Escribe el correo de tu cuenta y te enviaremos un enlace.
        </p>

        {error && (
          <div role="alert" className="mb-5 rounded-lg border border-red-300 bg-red-50 p-4 text-lg text-red-900">
            {error}
          </div>
        )}
        {enviado ? (
          <p role="status" className="rounded-lg border border-green-800 bg-green-50 p-4 text-lg font-semibold text-green-950">
            {MENSAJE_CONFIRMACION}
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="recuperacion-email" className="mb-1 block text-lg font-semibold text-gray-900">
                Correo electrónico
              </label>
              <input
                id="recuperacion-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={event => setEmail(event.target.value)}
                className="w-full rounded-lg border border-gray-500 px-4 py-3 text-lg text-gray-950"
              />
            </div>
            <button
              type="submit"
              disabled={cargando}
              className="min-h-14 w-full rounded-lg bg-green-800 px-4 py-3 text-lg font-bold text-white hover:bg-green-900 disabled:opacity-60"
            >
              {cargando ? 'Enviando...' : 'Enviar enlace'}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-lg">
          <Link to="/login" className="font-semibold text-green-950 underline">Volver a iniciar sesión</Link>
        </p>
      </section>
    </main>
  );
};
