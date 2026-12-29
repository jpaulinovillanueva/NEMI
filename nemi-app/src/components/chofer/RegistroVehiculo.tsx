import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { NavBar } from '../common/NavBar';

const TIPOS_VEHICULO = [
  { id: 'mototaxi', label: 'Mototaxi' },
  { id: 'moto', label: 'Motocicleta' },
  { id: 'camioneta', label: 'Camioneta' },
  { id: 'combi', label: 'Combi/Minibús' },
  { id: 'carro', label: 'Carro' },
] as const;

const RELACIONES_VEHICULO = [
  { id: 'solo_yo', label: 'Solo yo' },
  { id: 'compartida', label: 'Compartida (turnos)' },
  { id: 'rentada', label: 'Rentada' },
  { id: 'familiar', label: 'Familiar' },
  { id: 'trabajo', label: 'De trabajo' },
  { id: 'temporal', label: 'Temporal' },
] as const;

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocurrió un error inesperado';
}

export const RegistroVehiculo: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const regionId = useAuthStore(state => state.regionId);
  const [tipo, setTipo] = useState<(typeof TIPOS_VEHICULO)[number]['id']>('mototaxi');
  const [placa, setPlaca] = useState('');
  const [sinPlaca, setSinPlaca] = useState(false);
  const [chasis, setChasis] = useState('');
  const [numeroEconomico, setNumeroEconomico] = useState('');
  const [color, setColor] = useState('');
  const [capacidadPlazas, setCapacidadPlazas] = useState(1);
  const [tipoRelacion, setTipoRelacion] = useState<(typeof RELACIONES_VEHICULO)[number]['id']>('solo_yo');
  const [capacidadMinima, setCapacidadMinima] = useState(1);
  const [capacidadMaxima, setCapacidadMaxima] = useState<number | null>(null);
  const [fotos, setFotos] = useState<{ vehiculo: string | null; chasis: string | null }>({
    vehiculo: null,
    chasis: null,
  });
  const [loadingLimit, setLoadingLimit] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const cargarCapacidad = async () => {
      if (!regionId) {
        setError('Tu perfil no tiene una región asignada.');
        setLoadingLimit(false);
        return;
      }
      setLoadingLimit(true);
      setError(null);
      try {
        const [{ data: regional, error: regionalError }, { data: vehicular, error: vehicleError }] = await Promise.all([
          supabase
            .from('configuracion_regional')
            .select('max_pasajeros_cobrables')
            .eq('region_id', regionId)
            .single(),
          supabase
            .from('configuracion_capacidad_regional')
            .select('capacidad_minima_plazas, capacidad_maxima_plazas')
            .eq('region_id', regionId)
            .eq('tipo_vehiculo', tipo)
            .is('vigente_hasta', null)
            .order('vigente_desde', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);
        if (regionalError) throw regionalError;
        if (vehicleError) throw vehicleError;
        const max = Math.min(
          regional?.max_pasajeros_cobrables ?? 0,
          vehicular?.capacidad_maxima_plazas ?? 0,
        );
        const min = vehicular?.capacidad_minima_plazas ?? 1;
        if (max < min) throw new Error('No hay un rango de capacidad autorizado para este tipo de vehículo en tu región.');
        if (!active) return;
        setCapacidadMinima(min);
        setCapacidadMaxima(max);
        setCapacidadPlazas(current => Math.min(Math.max(current, min), max));
      } catch (caught) {
        if (active) {
          setCapacidadMaxima(null);
          setError(getErrorMessage(caught));
        }
      } finally {
        if (active) setLoadingLimit(false);
      }
    };
    void cargarCapacidad();
    return () => {
      active = false;
    };
  }, [regionId, tipo]);

  const handleFotoChange = (event: React.ChangeEvent<HTMLInputElement>, field: 'vehiculo' | 'chasis') => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('La foto debe pesar menos de 5 MB.');
      return;
    }
    if (!file.type.startsWith('image/')) {
      setError('El archivo debe ser una imagen.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFotos(current => ({ ...current, [field]: reader.result }));
      }
    };
    reader.onerror = () => setError('No se pudo leer la imagen seleccionada.');
    reader.readAsDataURL(file);
  };

  const subirFoto = async (dataUrl: string | null, kind: 'vehiculo' | 'chasis'): Promise<string | null> => {
    if (!dataUrl || !usuario) return null;
    const blob = await (await fetch(dataUrl)).blob();
    const path = `${usuario.id}/${crypto.randomUUID()}-${kind}.jpg`;
    const { error: uploadError } = await supabase.storage
      .from('fotos-vehiculo')
      .upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
    if (uploadError) throw uploadError;

    const { data, error: signedUrlError } = await supabase.storage
      .from('fotos-vehiculo')
      .createSignedUrl(path, 3600);
    if (signedUrlError) throw signedUrlError;
    return data.signedUrl;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!usuario || !regionId) {
      setError('Se requiere una sesión de chofer con región asignada.');
      return;
    }
    if (sinPlaca && !numeroEconomico.trim()) {
      setError('Si tu unidad no tiene placa, escribe su número económico.');
      return;
    }
    if ((!sinPlaca && !placa.trim()) && !numeroEconomico.trim()) {
      setError('Escribe una placa o el número económico de la unidad.');
      return;
    }
    if (!color.trim()) {
      setError('Escribe el color de la unidad.');
      return;
    }
    if (!fotos.vehiculo) {
      setError('Agrega una foto de la unidad.');
      return;
    }
    if (!capacidadMaxima || capacidadPlazas < capacidadMinima || capacidadPlazas > capacidadMaxima) {
      setError('La capacidad debe respetar el límite vigente para tu región y vehículo.');
      return;
    }

    setLoading(true);
    setError(null);
    let uploadedPaths: string[] = [];
    try {
      const [fotoVehiculo, fotoChasis] = await Promise.all([
        subirFoto(fotos.vehiculo, 'vehiculo'),
        subirFoto(fotos.chasis, 'chasis'),
      ]);
      uploadedPaths = [fotoVehiculo, fotoChasis].filter((path): path is string => path !== null);
      const { data: vehicle, error: vehicleError } = await supabase.rpc('registrar_vehiculo_chofer', {
        p_region_id: regionId,
        p_tipo: tipo,
        p_placa: sinPlaca ? null : placa.trim() || null,
        p_chasis: chasis.trim() || null,
        p_capacidad_plazas: capacidadPlazas,
        p_tipo_relacion: tipoRelacion,
        p_foto_unidad: fotoVehiculo,
        p_foto_chasis: fotoChasis,
        p_numero_economico: numeroEconomico.trim() || null,
        p_color: color.trim(),
      });
      if (vehicleError) throw vehicleError;
      if (!vehicle) throw new Error('El vehículo no fue guardado.');
      navigate('/chofer/seleccionar-vehiculo');
    } catch (caught) {
      if (uploadedPaths.length) {
        const { error: cleanupError } = await supabase.storage
          .from('fotos-vehiculo')
          .remove(uploadedPaths.map((url) => {
            const marker = '/fotos-vehiculo/';
            const pathStart = url.indexOf(marker);
            return pathStart >= 0 ? url.slice(pathStart + marker.length).split('?')[0] : '';
          }).filter(Boolean));
        if (cleanupError) console.error('No se pudieron limpiar las fotos sin vehículo asociado:', cleanupError);
      }
      setError(getErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Registrar vehículo" />
      <div className="mx-auto max-w-2xl space-y-6 p-4">
        <section className="rounded-lg bg-white p-6 shadow-md">
          <h1 className="text-2xl font-bold text-green-900">Datos del vehículo</h1>
          <p className="mt-2 text-sm text-gray-600">
            La capacidad declarada se valida con el límite vigente de tu región. No agregues bebés sin plaza a la capacidad cobrable.
          </p>
        </section>

        {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</div>}

        <form onSubmit={event => void handleSubmit(event)} className="space-y-5 rounded-lg bg-white p-6 shadow-md">
          <label className="block text-sm font-bold text-gray-700">
            Tipo de vehículo
            <select
              value={tipo}
              onChange={event => setTipo(event.target.value as (typeof TIPOS_VEHICULO)[number]['id'])}
              className="mt-1 w-full rounded border border-gray-300 p-2"
              disabled={loading}
            >
              {TIPOS_VEHICULO.map(vehicleType => <option key={vehicleType.id} value={vehicleType.id}>{vehicleType.label}</option>)}
            </select>
          </label>

          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="block text-sm font-bold text-gray-700">
              Placa (opcional)
              <input
                aria-label="Placa (opcional)"
                value={placa}
                onChange={event => setPlaca(event.target.value.toUpperCase())}
                maxLength={20}
                className="mt-1 w-full rounded border border-gray-300 p-2"
                disabled={loading || sinPlaca}
              />
            </label>
            <label className="flex min-h-11 items-center gap-3 rounded border border-gray-300 px-4 py-2 text-base font-bold text-gray-800">
              <input
                type="checkbox"
                checked={sinPlaca}
                onChange={event => {
                  const checked = event.target.checked;
                  setSinPlaca(checked);
                  if (checked) setPlaca('');
                }}
                disabled={loading}
                className="h-5 w-5"
              />
              Sin placa
            </label>
          </div>

          <label className="block text-sm font-bold text-gray-700">
            Número de chasis (opcional)
            <input
              value={chasis}
              onChange={event => setChasis(event.target.value)}
              maxLength={50}
              className="mt-1 w-full rounded border border-gray-300 p-2"
              disabled={loading}
            />
          </label>

          <label className="block text-sm font-bold text-gray-700">
            Número económico (el número pintado en la unidad, ej. 12)
            <input
              value={numeroEconomico}
              onChange={event => setNumeroEconomico(event.target.value)}
              maxLength={30}
              className="mt-1 w-full rounded border border-gray-300 p-2"
              disabled={loading}
            />
          </label>

          <label className="block text-sm font-bold text-gray-700">
            Color de la unidad
            <input
              value={color}
              onChange={event => setColor(event.target.value)}
              maxLength={50}
              className="mt-1 w-full rounded border border-gray-300 p-2"
              disabled={loading}
            />
          </label>

          <label className="block text-sm font-bold text-gray-700">
            Capacidad de plazas cobrables
            <select
              value={capacidadPlazas}
              onChange={event => setCapacidadPlazas(Number(event.target.value))}
              className="mt-1 w-full rounded border border-gray-300 p-2"
              disabled={loading || loadingLimit || !capacidadMaxima}
            >
              {Array.from(
                { length: Math.max(0, (capacidadMaxima ?? 0) - capacidadMinima + 1) },
                (_, index) => index + capacidadMinima,
              ).map(capacity => (
                <option key={capacity} value={capacity}>{capacity}</option>
              ))}
            </select>
            <span className="mt-1 block font-normal text-gray-500">
              {loadingLimit ? 'Cargando capacidad vigente...' : `Máximo permitido: ${capacidadMaxima ?? 'no disponible'}`}
            </span>
            <span className="mt-1 block font-normal text-gray-500">
              {loadingLimit ? ' ' : `Rango permitido: ${capacidadMinima}-${capacidadMaxima ?? 'no disponible'} plazas`}
            </span>
          </label>

          <fieldset>
            <legend className="mb-2 text-sm font-bold text-gray-700">Relación con el vehículo</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {RELACIONES_VEHICULO.map(relation => (
                <label key={relation.id} className="flex items-center gap-2 rounded border border-gray-200 p-3">
                  <input
                    type="radio"
                    name="relacion"
                    value={relation.id}
                    checked={tipoRelacion === relation.id}
                    onChange={() => setTipoRelacion(relation.id)}
                    disabled={loading}
                  />
                  {relation.label}
                </label>
              ))}
            </div>
          </fieldset>

          <label className="block text-sm font-bold text-gray-700">
            Foto de la unidad
            <input type="file" accept="image/*" onChange={event => handleFotoChange(event, 'vehiculo')} disabled={loading} className="mt-1 block w-full" />
          </label>
          {fotos.vehiculo && <img src={fotos.vehiculo} alt="Vista previa del vehículo" className="max-h-48 rounded-lg" />}

          <label className="block text-sm font-bold text-gray-700">
            Foto del chasis (opcional)
            <input type="file" accept="image/*" onChange={event => handleFotoChange(event, 'chasis')} disabled={loading} className="mt-1 block w-full" />
          </label>
          {fotos.chasis && <img src={fotos.chasis} alt="Vista previa del chasis" className="max-h-48 rounded-lg" />}

          <button
            type="submit"
            disabled={loading || loadingLimit || !capacidadMaxima}
            className="w-full rounded-lg bg-green-900 py-3 font-bold text-white hover:bg-green-800 disabled:opacity-50"
          >
            {loading ? 'Guardando vehículo...' : 'Registrar vehículo'}
          </button>
        </form>
      </div>
    </div>
  );
};
