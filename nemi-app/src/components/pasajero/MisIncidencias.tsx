import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../hooks';
import { soporteService } from '../../services/soporte';
import type { Incidencia } from '../../types/database';
import { NavBar } from '../common/NavBar';
import { ErrorState, Loading } from '../common/States';

const ESTADOS: Record<Incidencia['estado'], string> = {
  abierta: 'Recibida',
  en_revision: 'En revisión',
  resuelta: 'Resuelta',
  cerrada: 'Cerrada',
};

function getErrorMessage(error: unknown) {
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'PGRST116') {
    return 'No encontramos esta incidencia o no tienes permiso para verla.';
  }
  return error instanceof Error ? error.message : 'No se pudieron cargar tus incidencias.';
}

export const MisIncidencias: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const usuarioId = usuario?.id;
  const [incidencias, setIncidencias] = useState<Incidencia[]>([]);
  const [incidencia, setIncidencia] = useState<Incidencia | null>(null);
  const [fotos, setFotos] = useState<Array<{ ruta: string; url: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const requestGeneration = useRef(0);

  const cargar = useCallback(async () => {
    const generation = ++requestGeneration.current;
    setCargando(true);
    setError(null);

    try {
      if (!usuarioId) throw new Error('Inicia sesión para consultar tus incidencias.');

      if (id) {
        const detalle = await soporteService.obtenerIncidenciaPropia(id, usuarioId);
        if (generation !== requestGeneration.current) return;
        if (!detalle) {
          setIncidencia(null);
          setError('No encontramos esta incidencia o no tienes permiso para verla.');
          return;
        }
        setIncidencia(detalle);

        const urls = await Promise.all((detalle.fotos ?? []).map(async ruta => {
          try {
            return { ruta, url: await soporteService.obtenerUrlFotoIncidencia(ruta) };
          } catch (caught) {
            console.error('Error cargando foto de incidencia:', caught);
            return null;
          }
        }));
        if (generation === requestGeneration.current) {
          setFotos(urls.filter((foto): foto is { ruta: string; url: string } => foto !== null));
        }
      } else {
        const lista = await soporteService.obtenerIncidenciasPropias(usuarioId);
        if (generation !== requestGeneration.current) return;
        setIncidencias(lista);
      }
    } catch (caught) {
      if (generation === requestGeneration.current) setError(getErrorMessage(caught));
    } finally {
      if (generation === requestGeneration.current) setCargando(false);
    }
  }, [id, usuarioId]);

  useEffect(() => {
    void cargar();
    return () => {
      requestGeneration.current += 1;
    };
  }, [cargar]);

  if (cargando) return <Loading mensaje="Cargando tus incidencias..." />;

  if (id && !incidencia) {
    return (
      <div className="min-h-screen bg-gray-50">
        <NavBar titulo="Detalle de incidencia" mostrarRetorno />
        <div className="max-w-2xl mx-auto p-4">
          <ErrorState
            titulo="Incidencia no disponible"
            mensaje={error ?? 'No encontramos esta incidencia.'}
            onReintentar={() => void cargar()}
          />
          <button
            type="button"
            onClick={() => navigate('/pasajero/incidencias')}
            className="mt-4 min-h-11 px-4 rounded-lg bg-gray-200 text-gray-800 font-semibold"
          >
            Volver a mis incidencias
          </button>
        </div>
      </div>
    );
  }

  if (id && incidencia) {
    return (
      <div className="min-h-screen bg-gray-50">
        <NavBar titulo="Detalle de incidencia" mostrarRetorno />
        <main className="max-w-2xl mx-auto p-4 space-y-5">
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
          <section className="rounded-lg bg-white p-6 shadow-md">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-green-900">Seguimiento de incidencia</h1>
                <p className="mt-1 text-sm text-gray-600">
                  Reportada el {new Date(incidencia.creado_en).toLocaleDateString('es-MX')}
                </p>
              </div>
              <span className="rounded-full bg-blue-100 px-3 py-1 font-semibold text-blue-900">
                {ESTADOS[incidencia.estado]}
              </span>
            </div>
            <p className="mt-5 text-gray-800">{incidencia.descripcion}</p>
            <p className="mt-3 text-sm text-gray-600">Tipo: {incidencia.tipo}</p>
            {incidencia.viaje_id && (
              <Link
                to={`/pasajero/viaje/${incidencia.viaje_id}`}
                className="mt-4 inline-flex min-h-11 items-center text-green-800 underline"
              >
                Ver viaje relacionado
              </Link>
            )}
          </section>

          {fotos.length > 0 && (
            <section aria-label="Fotos adjuntas" className="rounded-lg bg-white p-6 shadow-md">
              <h2 className="font-bold text-gray-900">Fotos adjuntas</h2>
              <div className="mt-3 grid grid-cols-2 gap-3">
                {fotos.map(foto => (
                  <img key={foto.ruta} src={foto.url} alt="Foto adjunta a la incidencia" className="rounded-lg object-cover" />
                ))}
              </div>
            </section>
          )}

          {(incidencia.resolucion || incidencia.notas_soporte?.length > 0) && (
            <section className="rounded-lg bg-white p-6 shadow-md">
              <h2 className="text-lg font-bold text-gray-900">Respuesta de soporte</h2>
              {incidencia.resolucion && <p className="mt-3 whitespace-pre-wrap text-gray-800">{incidencia.resolucion}</p>}
              {incidencia.notas_soporte?.map((nota, index) => (
                <article key={`${nota.fecha}-${index}`} className="mt-4 border-t border-gray-200 pt-4">
                  <p className="text-sm text-gray-500">{new Date(nota.fecha).toLocaleString('es-MX')}</p>
                  <p className="mt-1 whitespace-pre-wrap text-gray-800">{nota.contenido}</p>
                </article>
              ))}
            </section>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Mis incidencias" mostrarRetorno />
      <main className="max-w-3xl mx-auto p-4 space-y-5">
        <header className="rounded-lg bg-white p-6 shadow-md">
          <h1 className="text-2xl font-bold text-green-900">Mis incidencias</h1>
          <p className="mt-2 text-gray-600">Consulta el estado de tus reportes y las respuestas de soporte.</p>
          <button
            type="button"
            onClick={() => navigate('/pasajero/incidencias/reportar')}
            className="mt-4 min-h-11 rounded-lg bg-green-800 px-5 font-semibold text-white hover:bg-green-900"
          >
            Reportar una incidencia
          </button>
        </header>

        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
            <p>{error}</p>
            <button type="button" onClick={() => void cargar()} className="mt-3 min-h-11 underline">
              Reintentar
            </button>
          </div>
        )}

        {!error && incidencias.length === 0 && (
          <section className="rounded-lg bg-white p-8 text-center shadow-md">
            <h2 className="text-lg font-semibold text-gray-900">Aún no tienes incidencias</h2>
            <p className="mt-2 text-gray-600">Tus reportes aparecerán aquí para que puedas darles seguimiento.</p>
          </section>
        )}

        {incidencias.map(item => (
          <article key={item.id} className="rounded-lg bg-white p-5 shadow-md">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-bold text-gray-900">{item.tipo}</h2>
                <p className="mt-1 text-sm text-gray-600">
                  Reportada el {new Date(item.creado_en).toLocaleDateString('es-MX')}
                </p>
              </div>
              <span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-semibold text-blue-900">
                {ESTADOS[item.estado]}
              </span>
            </div>
            <p className="mt-3 line-clamp-3 text-gray-700">{item.descripcion}</p>
            {item.viaje_id && (
              <Link to={`/pasajero/viaje/${item.viaje_id}`} className="mt-3 inline-flex min-h-11 items-center text-green-800 underline">
                Viaje relacionado
              </Link>
            )}
            <Link
              to={`/pasajero/incidencias/${item.id}`}
              className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-green-800 px-4 font-semibold text-green-900"
            >
              Ver detalle
            </Link>
          </article>
        ))}
      </main>
    </div>
  );
};
