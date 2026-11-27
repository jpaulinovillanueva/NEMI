import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';

interface RegistroComercioForm {
  nombre: string;
  descripcion: string;
  direccion: string;
  ubicacion_lat: number;
  ubicacion_lon: number;
  telefono: string;
  whatsapp?: string;
  horario_apertura: string;
  horario_cierre: string;
  dias_operacion: string[];
  categoria: string;
  foto_portada_url?: string;
}

const CATEGORIAS_COMERCIO = [
  { id: 'comida', label: '🍔 Comida/Restaurante' },
  { id: 'supermercado', label: '🛒 Supermercado' },
  { id: 'farmacia', label: '💊 Farmacia' },
  { id: 'ropa', label: '👕 Tienda de Ropa' },
  { id: 'electronica', label: '📱 Electrónica' },
  { id: 'flores', label: '🌸 Floristería' },
  { id: 'panaderia', label: '🥐 Panadería' },
  { id: 'otro', label: '❓ Otro' },
];

const DIAS_SEMANA = [
  { id: 'lunes', label: 'Lunes' },
  { id: 'martes', label: 'Martes' },
  { id: 'miercoles', label: 'Miércoles' },
  { id: 'jueves', label: 'Jueves' },
  { id: 'viernes', label: 'Viernes' },
  { id: 'sabado', label: 'Sábado' },
  { id: 'domingo', label: 'Domingo' },
];

export const RegistroComercio: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [obteniendoUbicacion, setObteniendoUbicacion] = useState(false);

  const [form, setForm] = useState<RegistroComercioForm>({
    nombre: '',
    descripcion: '',
    direccion: '',
    ubicacion_lat: 0,
    ubicacion_lon: 0,
    telefono: '',
    whatsapp: '',
    horario_apertura: '09:00',
    horario_cierre: '18:00',
    dias_operacion: ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'],
    categoria: 'comida',
  });

  const handleObtenerUbicacion = async () => {
    setObteniendoUbicacion(true);

    try {
      if (!navigator.geolocation) {
        throw new Error('Tu navegador no soporta geolocalización');
      }

      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject);
      });

      setForm(prev => ({
        ...prev,
        ubicacion_lat: position.coords.latitude,
        ubicacion_lon: position.coords.longitude,
      }));
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error obteniendo ubicación';
      setError(mensaje);
    } finally {
      setObteniendoUbicacion(false);
    }
  };

  const toggleDia = (dia: string) => {
    setForm(prev => ({
      ...prev,
      dias_operacion: prev.dias_operacion.includes(dia)
        ? prev.dias_operacion.filter(d => d !== dia)
        : [...prev.dias_operacion, dia],
    }));
  };

  const validarFormulario = (): boolean => {
    if (!form.nombre.trim()) {
      setError('El nombre del comercio es obligatorio');
      return false;
    }

    if (!form.direccion.trim()) {
      setError('La dirección es obligatoria');
      return false;
    }

    if (form.ubicacion_lat === 0) {
      setError('Debes obtener la ubicación del comercio');
      return false;
    }

    if (!form.telefono.trim()) {
      setError('El teléfono es obligatorio');
      return false;
    }

    if (form.dias_operacion.length === 0) {
      setError('Selecciona al menos un día de operación');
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
      // Registrar comercio
      const { data: comercio, error: comercioError } = await supabase
        .from('comercios')
        .insert([
          {
            usuario_id: usuario?.id,
            nombre: form.nombre,
            descripcion: form.descripcion || null,
            categoria: form.categoria,
            estado: 'activo',
            fecha_registro: new Date().toISOString(),
          },
        ])
        .select()
        .single();

      if (comercioError) throw comercioError;

      // Registrar establecimiento
      const { error: establError } = await supabase
        .from('establecimientos')
        .insert([
          {
            comercio_id: comercio.id,
            nombre: form.nombre,
            descripcion: form.descripcion || null,
            direccion: form.direccion,
            ubicacion_lat: form.ubicacion_lat,
            ubicacion_lon: form.ubicacion_lon,
            telefono: form.telefono,
            whatsapp: form.whatsapp || null,
            horario_apertura: form.horario_apertura,
            horario_cierre: form.horario_cierre,
            dias_operacion: form.dias_operacion,
            estado: 'activo',
            foto_portada_url: null,
          },
        ]);

      if (establError) throw establError;

      // Registrar en auditoría
      await supabase
        .from('auditoria')
        .insert([
          {
            usuario_id: usuario?.id,
            tipo_evento: 'comercio_registro',
            detalles: {
              comercio_id: comercio.id,
              nombre: form.nombre,
            },
            timestamp: new Date().toISOString(),
          },
        ]);

      navigate('/comercio/dashboard');
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error registrando comercio';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Registrar Comercio" />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">¡Bienvenido a Nemi!</h1>
          <p className="text-gray-600">Registra tu comercio y comienza a recibir pedidos</p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow-md p-6 space-y-6">
          {/* Nombre */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Nombre del Comercio</label>
            <input
              type="text"
              value={form.nombre}
              onChange={e => setForm({ ...form, nombre: e.target.value })}
              placeholder="Ej: Don Pancho's"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
              disabled={loading}
            />
          </div>

          {/* Descripción */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Descripción (Opcional)</label>
            <textarea
              value={form.descripcion}
              onChange={e => setForm({ ...form, descripcion: e.target.value })}
              placeholder="Describe tu comercio..."
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none resize-none h-20"
              disabled={loading}
            />
          </div>

          {/* Categoría */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Categoría</label>
            <select
              value={form.categoria}
              onChange={e => setForm({ ...form, categoria: e.target.value })}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
              disabled={loading}
            >
              {CATEGORIAS_COMERCIO.map(cat => (
                <option key={cat.id} value={cat.id}>{cat.label}</option>
              ))}
            </select>
          </div>

          {/* Dirección */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Dirección</label>
            <input
              type="text"
              value={form.direccion}
              onChange={e => setForm({ ...form, direccion: e.target.value })}
              placeholder="Calle principal No. 123"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
              disabled={loading}
            />
          </div>

          {/* Ubicación */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Ubicación GPS</label>
            <div className="bg-gray-50 rounded-lg p-4 space-y-3">
              {form.ubicacion_lat > 0 ? (
                <>
                  <p className="text-green-700 font-semibold">✅ Ubicación capturada</p>
                  <p className="text-sm text-gray-600">
                    {form.ubicacion_lat.toFixed(4)}, {form.ubicacion_lon.toFixed(4)}
                  </p>
                  <button
                    type="button"
                    onClick={handleObtenerUbicacion}
                    disabled={obteniendoUbicacion || loading}
                    className="text-blue-600 hover:underline font-semibold text-sm"
                  >
                    Actualizar ubicación
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleObtenerUbicacion}
                  disabled={obteniendoUbicacion || loading}
                  className="w-full bg-blue-600 text-white font-bold py-2 rounded-lg hover:bg-blue-700 transition disabled:opacity-50"
                >
                  {obteniendoUbicacion ? '⏳ Obteniendo...' : '📍 Usar Mi Ubicación Actual'}
                </button>
              )}
            </div>
          </div>

          {/* Teléfono */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Teléfono</label>
            <input
              type="tel"
              value={form.telefono}
              onChange={e => setForm({ ...form, telefono: e.target.value })}
              placeholder="777-123-4567"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
              disabled={loading}
            />
          </div>

          {/* WhatsApp */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">WhatsApp (Opcional)</label>
            <input
              type="tel"
              value={form.whatsapp || ''}
              onChange={e => setForm({ ...form, whatsapp: e.target.value })}
              placeholder="777-123-4567"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
              disabled={loading}
            />
          </div>

          {/* Horarios */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">Hora Apertura</label>
              <input
                type="time"
                value={form.horario_apertura}
                onChange={e => setForm({ ...form, horario_apertura: e.target.value })}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
                disabled={loading}
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">Hora Cierre</label>
              <input
                type="time"
                value={form.horario_cierre}
                onChange={e => setForm({ ...form, horario_cierre: e.target.value })}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
                disabled={loading}
              />
            </div>
          </div>

          {/* Días de operación */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">Días de Operación</label>
            <div className="grid grid-cols-2 gap-2">
              {DIAS_SEMANA.map(dia => (
                <label key={dia.id} className="flex items-center gap-2 p-2 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50">
                  <input
                    type="checkbox"
                    checked={form.dias_operacion.includes(dia.id)}
                    onChange={() => toggleDia(dia.id)}
                    disabled={loading}
                    className="w-4 h-4"
                  />
                  <span className="text-gray-700">{dia.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Botón submit */}
          <button
            type="submit"
            disabled={loading}
            onClick={() => setShowConfirm(true)}
            className="w-full bg-green-900 text-white font-bold py-3 rounded-lg hover:bg-green-800 transition disabled:opacity-50"
          >
            {loading ? '⏳ Registrando...' : '✅ Registrar Comercio'}
          </button>
        </form>
      </div>

      <ConfirmModal
        mostrar={showConfirm}
        titulo="Confirmar Registro"
        mensaje={`¿Registrar "${form.nombre}"? Podrás gestionar pedidos y productos desde tu dashboard.`}
        onConfirmar={() => {
          const frm = document.querySelector('form') as HTMLFormElement;
          if (frm) frm.dispatchEvent(new Event('submit', { bubbles: true }));
        }}
        onCancelar={() => setShowConfirm(false)}
      />
    </div>
  );
};
