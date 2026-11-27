import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';

interface VehiculoRegistro {
  placa: string;
  tipo: string;
  modelo: string;
  color: string;
  numero_chasis: string;
  numero_serie?: string;
  capacidad_personas: number;
  relacion_vehiculo: 'solo_yo' | 'compartida' | 'rentada' | 'familiar' | 'trabajo' | 'temporal';
  foto_vehiculo_url?: string;
  foto_chasis_url?: string;
}

const TIPOS_VEHICULO = [
  { id: 'mototaxi', label: '🛵 Mototaxi', capacidad: 2 },
  { id: 'moto', label: '🏍️ Motocicleta', capacidad: 2 },
  { id: 'camioneta', label: '🚙 Camioneta', capacidad: 4 },
  { id: 'combi', label: '🚐 Combi/Minibús', capacidad: 8 },
  { id: 'carro', label: '🚗 Carro', capacidad: 5 },
];

const RELACIONES_VEHICULO = [
  { id: 'solo_yo', label: '👤 Solo yo' },
  { id: 'compartida', label: '👥 Compartida (turnos)' },
  { id: 'rentada', label: '🔑 Rentada' },
  { id: 'familiar', label: '👨‍👩‍👦 Familiar' },
  { id: 'trabajo', label: '💼 De trabajo' },
  { id: 'temporal', label: '⏰ Temporal' },
];

export const RegistroVehiculo: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const fotoVehiculoRef = useRef<HTMLInputElement>(null);
  const fotoChasísRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<VehiculoRegistro>({
    placa: '',
    tipo: 'mototaxi',
    modelo: '',
    color: '',
    numero_chasis: '',
    numero_serie: '',
    capacidad_personas: 2,
    relacion_vehiculo: 'solo_yo',
  });

  const [fotosBase64, setFotosBase64] = useState<{
    vehiculo?: string;
    chasis?: string;
  }>({});

  const handleFotoChange = async (e: React.ChangeEvent<HTMLInputElement>, tipo: 'vehiculo' | 'chasis') => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validar tamaño (<5MB)
    if (file.size > 5 * 1024 * 1024) {
      setError('La foto debe pesar menos de 5MB');
      return;
    }

    // Validar tipo
    if (!file.type.startsWith('image/')) {
      setError('El archivo debe ser una imagen');
      return;
    }

    const reader = new FileReader();
    reader.onload = (evt) => {
      const base64 = evt.target?.result as string;
      setFotosBase64(prev => ({
        ...prev,
        [tipo]: base64,
      }));
    };
    reader.readAsDataURL(file);
  };

  const subirFoto = async (base64: string, tipo: 'vehiculo' | 'chasis'): Promise<string | null> => {
    if (!usuario || !base64) return null;

    try {
      const fileName = `${usuario.id}-${tipo}-${Date.now()}.jpg`;
      const bucket = 'fotos-vehiculo';

      const response = await fetch(base64);
      const blob = await response.blob();

      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(fileName, blob, {
          contentType: 'image/jpeg',
          upsert: false,
        });

      if (uploadError) {
        console.error(`Error subiendo foto ${tipo}:`, uploadError);
        return null;
      }

      // Generar URL firmada (1 hora de duración)
      const { data: signedData } = await supabase.storage
        .from(bucket)
        .createSignedUrl(fileName, 3600);

      return signedData?.signedUrl || null;
    } catch (err) {
      console.error(`Error en subirFoto ${tipo}:`, err);
      return null;
    }
  };

  const validarFormulario = (): boolean => {
    if (!form.placa.trim()) {
      setError('La placa es obligatoria');
      return false;
    }

    if (!form.numero_chasis.trim()) {
      setError('El número de chasis es obligatorio');
      return false;
    }

    if (!form.modelo.trim()) {
      setError('El modelo es obligatorio');
      return false;
    }

    if (!form.color.trim()) {
      setError('El color es obligatorio');
      return false;
    }

    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!validarFormulario()) return;

    setLoading(true);

    try {
      // Subir fotos si existen
      let fotoVehiculoUrl: string | null = null;
      let fotoChasísUrl: string | null = null;

      if (fotosBase64.vehiculo) {
        fotoVehiculoUrl = await subirFoto(fotosBase64.vehiculo, 'vehiculo');
      }

      if (fotosBase64.chasis) {
        fotoChasísUrl = await subirFoto(fotosBase64.chasis, 'chasis');
      }

      // Registrar vehículo en base de datos
      const { data: vehiculo, error: vehiculoError } = await supabase
        .from('vehiculos')
        .insert([
          {
            usuario_id: usuario?.id,
            placa: form.placa.toUpperCase(),
            tipo: form.tipo,
            modelo: form.modelo,
            color: form.color,
            numero_chasis: form.numero_chasis,
            numero_serie: form.numero_serie || null,
            capacidad_personas: form.capacidad_personas,
            foto_vehiculo_url: fotoVehiculoUrl,
            foto_chasis_url: fotoChasísUrl,
            estado: 'activo',
            fecha_registro: new Date().toISOString(),
          },
        ])
        .select()
        .single();

      if (vehiculoError) {
        throw new Error(`Error registrando vehículo: ${vehiculoError.message}`);
      }

      // Crear relación persona-vehículo
      const { error: relacionError } = await supabase
        .from('persona_vehiculo')
        .insert([
          {
            usuario_id: usuario?.id,
            vehiculo_id: vehiculo.id,
            relacion: form.relacion_vehiculo,
            es_propietario: form.relacion_vehiculo === 'solo_yo',
            fecha_vinculacion: new Date().toISOString(),
          },
        ]);

      if (relacionError) {
        throw new Error(`Error vinculando vehículo: ${relacionError.message}`);
      }

      // Ir a seleccionar vehículo o dashboard
      navigate('/chofer/seleccionar-vehiculo', {
        state: { vehiculoId: vehiculo.id },
      });
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error registrando vehículo';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Registrar Vehículo" />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">Registra tu Vehículo</h1>
          <p className="text-gray-600">Esta información aparecerá en tu perfil de chofer</p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow-md p-6 space-y-6">
          {/* Tipo de vehículo */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Tipo de Vehículo</label>
            <div className="grid grid-cols-2 gap-2">
              {TIPOS_VEHICULO.map(tipo => (
                <button
                  key={tipo.id}
                  type="button"
                  onClick={() => {
                    setForm({ ...form, tipo: tipo.id, capacidad_personas: tipo.capacidad });
                  }}
                  className={`p-3 rounded-lg border-2 font-semibold text-center transition ${
                    form.tipo === tipo.id
                      ? 'border-green-900 bg-green-50 text-green-900'
                      : 'border-gray-200 bg-white text-gray-700 hover:border-green-900'
                  }`}
                >
                  {tipo.label}
                </button>
              ))}
            </div>
          </div>

          {/* Placa */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Placa</label>
            <input
              type="text"
              value={form.placa}
              onChange={e => setForm({ ...form, placa: e.target.value.toUpperCase() })}
              placeholder="ABC-1234"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
              disabled={loading}
            />
          </div>

          {/* Modelo */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Modelo/Año</label>
            <input
              type="text"
              value={form.modelo}
              onChange={e => setForm({ ...form, modelo: e.target.value })}
              placeholder="2020"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
              disabled={loading}
            />
          </div>

          {/* Color */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Color</label>
            <input
              type="text"
              value={form.color}
              onChange={e => setForm({ ...form, color: e.target.value })}
              placeholder="Rojo"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
              disabled={loading}
            />
          </div>

          {/* Número de chasis */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Número de Chasis</label>
            <input
              type="text"
              value={form.numero_chasis}
              onChange={e => setForm({ ...form, numero_chasis: e.target.value })}
              placeholder="Número de chasis completo"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
              disabled={loading}
            />
          </div>

          {/* Número de serie (opcional) */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Número de Serie (Opcional)</label>
            <input
              type="text"
              value={form.numero_serie || ''}
              onChange={e => setForm({ ...form, numero_serie: e.target.value })}
              placeholder="Si aplica"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
              disabled={loading}
            />
          </div>

          {/* Relación con vehículo */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Tu Relación con el Vehículo</label>
            <div className="space-y-2">
              {RELACIONES_VEHICULO.map(rel => (
                <label key={rel.id} className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50">
                  <input
                    type="radio"
                    name="relacion"
                    value={rel.id}
                    checked={form.relacion_vehiculo === rel.id}
                    onChange={e => setForm({ ...form, relacion_vehiculo: e.target.value as any })}
                    disabled={loading}
                    className="w-4 h-4"
                  />
                  <span className="text-gray-700">{rel.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Foto de vehículo */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Foto del Vehículo (Opcional)</label>
            <input
              ref={fotoVehiculoRef}
              type="file"
              accept="image/*"
              onChange={e => handleFotoChange(e, 'vehiculo')}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg"
              disabled={loading}
            />
            {fotosBase64.vehiculo && (
              <div className="mt-2">
                <img
                  src={fotosBase64.vehiculo}
                  alt="Preview"
                  className="max-w-xs max-h-48 rounded-lg"
                />
              </div>
            )}
          </div>

          {/* Foto de chasis */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Foto del Chasis (Opcional)</label>
            <input
              ref={fotoChasísRef}
              type="file"
              accept="image/*"
              onChange={e => handleFotoChange(e, 'chasis')}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg"
              disabled={loading}
            />
            {fotosBase64.chasis && (
              <div className="mt-2">
                <img
                  src={fotosBase64.chasis}
                  alt="Preview"
                  className="max-w-xs max-h-48 rounded-lg"
                />
              </div>
            )}
          </div>

          {/* Botón submit */}
          <button
            type="submit"
            disabled={loading}
            onClick={() => setShowConfirm(true)}
            className="w-full bg-green-900 text-white font-bold py-3 rounded-lg hover:bg-green-800 transition disabled:opacity-50"
          >
            {loading ? '⏳ Registrando...' : '✅ Registrar Vehículo'}
          </button>
        </form>
      </div>

      <ConfirmModal
        mostrar={showConfirm}
        titulo="Confirmar Registro"
        mensaje="¿Registrar este vehículo? Podrás usar este vehículo para tus viajes como chofer."
        onConfirmar={() => {
          const form = document.querySelector('form') as HTMLFormElement;
          if (form) form.dispatchEvent(new Event('submit', { bubbles: true }));
        }}
        onCancelar={() => setShowConfirm(false)}
      />
    </div>
  );
};
