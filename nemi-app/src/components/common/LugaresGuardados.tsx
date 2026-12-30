import React, { useCallback, useEffect, useState } from 'react';
import { lugarGuardadoService, type LugarGuardadoInput } from '../../services/lugarGuardado';
import { offlineDb } from '../../services/offline/database';
import type { LugarGuardado, Zona } from '../../types/database';

interface PuntoGuardado {
  lat: number;
  lng: number;
  referencia: string;
}

interface LugaresGuardadosProps {
  titulo: string;
  lugares: LugarGuardado[];
  cargando: boolean;
  regionId: string;
  zonaId: string;
  zonas: Zona[];
  punto: PuntoGuardado | null;
  disabled?: boolean;
  onSeleccionar: (lugar: LugarGuardado) => void;
  onGuardar: (input: LugarGuardadoInput) => Promise<LugarGuardado>;
}

function mensajeError(error: unknown): string {
  return error instanceof Error && error.message.trim()
    ? error.message
    : 'No se pudo completar la operación con lugares guardados.';
}

export function useLugaresGuardados(habilitado: boolean, usuarioId?: string) {
  const [lugares, setLugares] = useState<LugarGuardado[]>([]);
  const [cargando, setCargando] = useState(habilitado);
  const [error, setError] = useState<string | null>(null);
  const [avisoOffline, setAvisoOffline] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!habilitado || !usuarioId) {
      setLugares([]);
      setError(habilitado ? 'Inicia sesión para consultar tus lugares guardados.' : null);
      setAvisoOffline(null);
      setCargando(false);
      return () => {
        active = false;
      };
    }

    setCargando(true);
    setError(null);
    setAvisoOffline(null);
    const cargar = async () => {
      try {
        if (!navigator.onLine) {
          const cached = await offlineDb.obtenerColeccionUsuario<LugarGuardado[]>(
            usuarioId,
            'lugares_guardados',
          );
          if (!active) return;
          if (cached === null) {
            setError('Sin conexión. No hay lugares guardados en este dispositivo.');
          } else {
            setLugares(cached);
          }
          return;
        }

        try {
          const savedPlaces = await lugarGuardadoService.listar();
          if (!active) return;
          setLugares(savedPlaces);
          try {
            await offlineDb.guardarColeccionUsuario(usuarioId, 'lugares_guardados', savedPlaces);
            if (active) setAvisoOffline(null);
          } catch (cacheError) {
            console.error('Error guardando copia local de los lugares:', cacheError);
            if (active) setAvisoOffline('Los lugares se cargaron, pero no se pudieron guardar para consultarlos sin conexión.');
          }
        } catch (caught) {
          const message = mensajeError(caught);
          const falloDeRed = !navigator.onLine || /network|fetch|connection|timeout/i.test(message);
          if (!falloDeRed) throw caught;
          const cached = await offlineDb.obtenerColeccionUsuario<LugarGuardado[]>(
            usuarioId,
            'lugares_guardados',
          );
          if (!active) return;
          if (cached === null) {
            setError('Sin conexión. No hay lugares guardados en este dispositivo.');
          } else {
            setLugares(cached);
          }
        }
      } catch (caught) {
        if (active) setError(mensajeError(caught));
      } finally {
        if (active) setCargando(false);
      }
    };
    void cargar();

    return () => {
      active = false;
    };
  }, [habilitado, usuarioId]);

  const guardar = useCallback(async (input: LugarGuardadoInput) => {
    const savedPlace = await lugarGuardadoService.crear(input);
    const updatedPlaces = [
      savedPlace,
      ...lugares.filter(place => place.id !== savedPlace.id),
    ];
    setLugares(updatedPlaces);
    setError(null);
    setAvisoOffline(null);
    if (usuarioId) {
      try {
        await offlineDb.guardarColeccionUsuario(usuarioId, 'lugares_guardados', updatedPlaces);
      } catch (cacheError) {
        console.error('Error guardando el lugar en la copia local:', cacheError);
        setAvisoOffline('El lugar se guardó en tu cuenta, pero no quedó disponible sin conexión.');
      }
    }
    return savedPlace;
  }, [lugares, usuarioId]);

  return { lugares, cargando, error, avisoOffline, guardar };
}

export const LugaresGuardados: React.FC<LugaresGuardadosProps> = ({
  titulo,
  lugares,
  cargando,
  regionId,
  zonaId,
  zonas,
  punto,
  disabled = false,
  onSeleccionar,
  onGuardar,
}) => {
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [nombreTipo, setNombreTipo] = useState('Casa');
  const [nombrePersonalizado, setNombrePersonalizado] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const puedeGuardar = Boolean(
    !disabled
    && regionId
    && punto
    && punto.referencia.trim()
    && Number.isFinite(punto.lat)
    && Number.isFinite(punto.lng),
  );

  const guardarLugar = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nombre = nombreTipo === 'Personalizado' ? nombrePersonalizado.trim() : nombreTipo;
    if (!puedeGuardar || !punto || nombre.length < 1 || nombre.length > 80) {
      setError('Escribe un nombre y una referencia local antes de guardar el lugar.');
      return;
    }

    setGuardando(true);
    setError(null);
    setMensaje(null);
    try {
      await onGuardar({
        nombre,
        referenciaLocal: punto.referencia,
        lat: punto.lat,
        lng: punto.lng,
        regionId,
        zonaId: zonas.some(zone => zone.id === zonaId) ? zonaId : null,
      });
      setFormularioAbierto(false);
      setNombrePersonalizado('');
      setNombreTipo('Casa');
      setMensaje('Lugar guardado.');
    } catch (caught) {
      setError(mensajeError(caught));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section
      aria-label={`Lugares guardados para ${titulo}`}
      className="space-y-3 rounded-lg border border-emerald-200 bg-white p-4 shadow-sm"
    >
      <div>
        <h3 className="font-semibold text-emerald-950">Lugares guardados · {titulo}</h3>
        <p className="text-sm text-gray-600">Elige un botón para llenar el punto; puedes editar la referencia abajo.</p>
      </div>

      {cargando ? (
        <p role="status" className="text-sm text-gray-600">Cargando tus lugares guardados...</p>
      ) : lugares.length === 0 ? (
        <p className="text-sm text-gray-600">Todavía no tienes lugares guardados. Guarda uno para llenar este punto más rápido.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {lugares.map(lugar => {
            const mismaRegion = lugar.region_id === regionId;
            const zonaDisponible = !lugar.zona_id || zonas.some(zone => zone.id === lugar.zona_id);
            const puedeElegir = mismaRegion && zonaDisponible && !disabled;
            const zona = zonas.find(zone => zone.id === lugar.zona_id);
            return (
              <button
                key={lugar.id}
                type="button"
                disabled={!puedeElegir}
                onClick={() => onSeleccionar(lugar)}
                className="min-h-16 rounded-lg border-2 border-emerald-700 px-3 py-2 text-left font-semibold text-emerald-950 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="block text-base">{lugar.nombre}</span>
                <span className="mt-1 block text-xs font-normal text-gray-600">{lugar.referencia_local}</span>
                <span className="mt-1 block text-xs font-normal text-gray-500">
                  {!mismaRegion
                    ? 'Guardado en otra región'
                    : !zonaDisponible
                      ? 'Zona no disponible'
                      : zona?.nombre ?? 'Zona por elegir'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          setFormularioAbierto(current => !current);
          setError(null);
          setMensaje(null);
        }}
        disabled={!puedeGuardar || guardando}
        className={`rounded-lg border border-emerald-800 px-4 py-3 font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50 ${
          lugares.length === 0 ? 'min-h-14 w-full text-lg' : 'min-h-12'
        }`}
      >
        {formularioAbierto ? 'Cancelar guardado' : lugares.length === 0 ? 'Guardar tu primer lugar' : 'Guardar este lugar'}
      </button>

      {formularioAbierto && (
        <form onSubmit={event => void guardarLugar(event)} className="space-y-3 rounded-lg bg-emerald-50 p-3">
          <label className="block text-sm font-medium text-gray-800">
            Nombre del lugar
            <select
              aria-label="Nombre del lugar"
              value={nombreTipo}
              onChange={event => setNombreTipo(event.target.value)}
              className="mt-1 w-full rounded border border-gray-300 bg-white p-2"
            >
              <option>Casa</option>
              <option>Trabajo</option>
              <option>Mercado</option>
              <option>Iglesia</option>
              <option>Personalizado</option>
            </select>
          </label>
          {nombreTipo === 'Personalizado' && (
            <label className="block text-sm font-medium text-gray-800">
              Nombre personalizado
              <input
                autoFocus
                value={nombrePersonalizado}
                onChange={event => setNombrePersonalizado(event.target.value)}
                maxLength={80}
                className="mt-1 w-full rounded border border-gray-300 bg-white p-2"
              />
            </label>
          )}
          {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
          <button
            type="submit"
            disabled={!puedeGuardar || guardando || nombreTipo === 'Personalizado' && !nombrePersonalizado.trim()}
            className="min-h-12 w-full rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-50"
          >
            {guardando ? 'Guardando...' : 'Guardar lugar'}
          </button>
        </form>
      )}
      {mensaje && <p role="status" className="text-sm text-green-800">{mensaje}</p>}
    </section>
  );
};
