import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { soporteService, type ViajeCompartidoPublico } from '../../services/soporte';

const estados: Record<ViajeCompartidoPublico['estado'], string> = {
  asignado: 'Chofer asignado',
  en_camino: 'Chofer en camino',
  llegue: 'Chofer llegó al punto de origen',
  iniciado: 'Viaje en curso',
};

export const ViajeCompartido = () => {
  const { token } = useParams<{ token: string }>();
  const [viaje, setViaje] = useState<ViajeCompartidoPublico | null>(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vigente = true;

    const cargarViaje = async () => {
      if (!token) {
        setError('El enlace no es válido, expiró o fue revocado.');
        setCargando(false);
        return;
      }

      try {
        const resultado = await soporteService.validarTokenCompartirViaje(token);
        if (vigente) setViaje(resultado);
      } catch {
        if (vigente) setError('El enlace no es válido, expiró o fue revocado.');
      } finally {
        if (vigente) setCargando(false);
      }
    };

    void cargarViaje();
    return () => {
      vigente = false;
    };
  }, [token]);

  if (cargando) {
    return <main className="min-h-screen bg-gray-50 p-8 text-center" aria-live="polite">Cargando viaje compartido…</main>;
  }

  if (error || !viaje) {
    return (
      <main className="min-h-screen bg-gray-50 p-8">
        <section className="mx-auto max-w-xl rounded-lg bg-white p-6 shadow">
          <h1 className="text-2xl font-bold text-gray-900">Viaje compartido</h1>
          <p role="alert" className="mt-4 text-red-700">{error || 'No se encontró el viaje compartido.'}</p>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50 p-4">
      <section className="mx-auto max-w-xl space-y-5 rounded-lg bg-white p-6 shadow">
        <header>
          <h1 className="text-2xl font-bold text-gray-900">Seguimiento de viaje</h1>
          <p className="mt-2 text-green-800" aria-live="polite">{estados[viaje.estado]}</p>
        </header>

        <dl className="space-y-4">
          <div>
            <dt className="font-semibold text-gray-700">Origen</dt>
            <dd className="text-gray-900">{viaje.origen_referencia}</dd>
            <dd className="text-sm text-gray-600">{viaje.origen_lat}, {viaje.origen_lng}</dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-700">Destino</dt>
            <dd className="text-gray-900">{viaje.destino_referencia}</dd>
            <dd className="text-sm text-gray-600">{viaje.destino_lat}, {viaje.destino_lng}</dd>
          </div>
        </dl>

        <p className="text-sm text-gray-600">
          Este enlace vence el {new Date(viaje.compartido_hasta).toLocaleString('es-MX')}.
        </p>
      </section>
    </main>
  );
};
