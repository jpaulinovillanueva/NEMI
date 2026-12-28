import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { soporteService } from '../../services/soporte';
import { NavBar } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';

const TIPOS_INCIDENCIA = [
  { id: 'acoso', label: '😨 Acoso o conducta inapropiada', emoji: '😨' },
  { id: 'accidente', label: '🚗 Accidente o colisión', emoji: '🚗' },
  { id: 'cancelacion_injusta', label: '🚫 Cancelación injusta', emoji: '🚫' },
  { id: 'perdida', label: '📦 Pérdida de objetos', emoji: '📦' },
  { id: 'seguridad', label: '🔒 Problema de seguridad', emoji: '🔒' },
  { id: 'otro', label: '❓ Otro motivo', emoji: '❓' },
];

export const ReportarIncidencia: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [tipo, setTipo] = useState<string>('');
  const [descripcion, setDescripcion] = useState<string>('');
  const [fotos, setFotos] = useState<File[]>([]);
  const [previewFotos, setPreviewFotos] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mostrarConfirm, setMostrarConfirm] = useState(false);
  const [incidenciaEnviada, setIncidenciaEnviada] = useState(false);
  const envioEnCurso = useRef(false);
  const redirectTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (redirectTimer.current !== null) window.clearTimeout(redirectTimer.current);
  }, []);

  const handleAgregarFoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivos = e.target.files;
    if (!archivos) return;

    const archivosNuevos = Array.from(archivos);
    if (fotos.length + archivosNuevos.length > 3) {
      setError('Puedes adjuntar hasta 3 fotos.');
      e.target.value = '';
      return;
    }
    if (archivosNuevos.some(archivo => !archivo.type.startsWith('image/'))) {
      setError('Solo se permiten imágenes.');
      e.target.value = '';
      return;
    }
    if (archivosNuevos.some(archivo => archivo.size > 5 * 1024 * 1024)) {
      setError('Cada imagen debe pesar menos de 5 MB.');
      e.target.value = '';
      return;
    }

    setFotos(prev => [...prev, ...archivosNuevos]);
    for (const archivo of archivosNuevos) {
      const reader = new FileReader();
      reader.onload = (evt) => {
        const preview = evt.target?.result;
        if (typeof preview === 'string') setPreviewFotos(prev => [...prev, preview]);
      };
      reader.onerror = () => setError(`No se pudo preparar la vista previa de ${archivo.name}.`);
      reader.readAsDataURL(archivo);
    }

    setError(null);
    e.target.value = '';
  };

  const removerFoto = (index: number) => {
    setFotos(prev => prev.filter((_, i) => i !== index));
    setPreviewFotos(prev => prev.filter((_, i) => i !== index));
  };

  const handleEnviar = async () => {
    if (envioEnCurso.current) return;
    if (!tipo || !descripcion.trim()) {
      setError('Completa los campos obligatorios');
      return;
    }

    if (descripcion.trim().length < 20) {
      setError('La descripción debe tener al menos 20 caracteres');
      return;
    }

    if (!usuario?.id) {
      setError('Inicia sesión nuevamente para reportar una incidencia.');
      return;
    }

    envioEnCurso.current = true;
    try {
      setEnviando(true);
      setError(null);

      // Subir fotos si existen
      const rutasFotos = [];
      for (let i = 0; i < fotos.length; i++) {
        const archivo = fotos[i];
        const extension = archivo.type === 'image/png' ? 'png'
          : archivo.type === 'image/webp' ? 'webp'
            : 'jpg';
        const ruta = `${usuario.id}/incidencias/${Date.now()}-${i}-${crypto.randomUUID()}.${extension}`;
        
        const { error: uploadError } = await supabase.storage
          .from('fotos-incidencia')
          .upload(ruta, archivo);

        if (uploadError) throw uploadError;

        rutasFotos.push(ruta);
      }

      await soporteService.crearIncidencia(
        usuario.id,
        'pasajero',
        tipo === 'acoso' || tipo === 'seguridad'
          ? 'seguridad'
          : tipo === 'otro' ? 'otro' : 'viaje',
        descripcion,
        tipo === 'acoso' || tipo === 'accidente' ? 'alta' : 'media',
        { viajeId: id || null, fotos: rutasFotos },
      );

      setIncidenciaEnviada(true);
      setMostrarConfirm(false);

      redirectTimer.current = window.setTimeout(() => {
        navigate('/pasajero/incidencias');
      }, 2000);
    } catch (err) {
      console.error('Error creando incidencia:', err);
      setError(err instanceof Error ? `No se pudo enviar la incidencia: ${err.message}` : 'No se pudo enviar la incidencia. Intenta de nuevo.');
    } finally {
      envioEnCurso.current = false;
      setEnviando(false);
    }
  };

  if (incidenciaEnviada) {
    return (
      <div className="bg-gray-50 min-h-screen flex items-center justify-center">
        <div className="bg-white rounded-lg shadow-md p-8 text-center max-w-md">
          <div className="text-6xl mb-4">✅</div>
          <h1 className="text-2xl font-bold text-green-900 mb-2">Incidencia Reportada</h1>
          <p className="text-gray-600 mb-6">
            Gracias por reportar. Nuestro equipo de soporte revisará tu caso y se pondrá en contacto contigo pronto.
          </p>
          <p className="text-sm text-gray-500">Redirigiendo...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Reportar Incidencia" />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">Reportar Incidencia</h1>
          <p className="text-gray-600">Ayúdanos a mejorar reportando un problema con tu viaje</p>
        </div>

        {/* Error */}
        {error && (
          <div role="alert" className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded-lg">
            {error}
          </div>
        )}

        {/* Tipo de incidencia */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <label className="block text-lg font-bold text-gray-800 mb-4">
            ¿Qué pasó? <span className="text-red-600">*</span>
          </label>

          <div className="grid grid-cols-1 gap-3">
            {TIPOS_INCIDENCIA.map(tipoOpc => (
              <button
                key={tipoOpc.id}
                type="button"
                onClick={() => setTipo(tipoOpc.id)}
                aria-pressed={tipo === tipoOpc.id}
                className={`p-4 border-2 rounded-lg text-left font-semibold transition ${
                  tipo === tipoOpc.id
                    ? 'border-green-600 bg-green-50 text-green-900'
                    : 'border-gray-200 bg-white text-gray-800 hover:border-green-300'
                }`}
              >
                <span className="text-2xl mr-2">{tipoOpc.emoji}</span>
                {tipoOpc.label}
              </button>
            ))}
          </div>
        </div>

        {/* Descripción */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <label className="block text-lg font-bold text-gray-800 mb-2">
            Cuéntanos con detalle <span className="text-red-600">*</span>
          </label>
          <p className="text-sm text-gray-600 mb-3">
            Incluye qué pasó, cuándo, dónde y cualquier información adicional que sea útil
          </p>

          <textarea
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Escribe aquí tu descripción..."
            rows={6}
            className="w-full border border-gray-300 rounded-lg p-3 font-normal resize-none focus:outline-none focus:border-green-500"
          />

          <p className="text-xs text-gray-500 mt-2">
            Mínimo 20 caracteres ({descripcion.length}/20)
          </p>
        </div>

        {/* Fotos */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <label className="block text-lg font-bold text-gray-800 mb-2">
            Fotos (opcional)
          </label>
          <p className="text-sm text-gray-600 mb-4">
            Puedes agregar hasta 3 fotos para documentar el problema
          </p>

          {/* Previews */}
          {previewFotos.length > 0 && (
            <div className="grid grid-cols-3 gap-3 mb-4">
              {previewFotos.map((preview, idx) => (
                <div key={idx} className="relative">
                  <img src={preview} alt={`Preview ${idx}`} className="w-full h-24 object-cover rounded-lg" />
                  <button
                    type="button"
                    onClick={() => removerFoto(idx)}
                    aria-label={`Quitar imagen ${idx + 1}`}
                    className="absolute -top-2 -right-2 bg-red-600 text-white rounded-full w-6 h-6 flex items-center justify-center font-bold"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Input fotos */}
          {fotos.length < 3 && (
            <label className="block border-2 border-dashed border-gray-300 rounded-lg p-6 text-center cursor-pointer hover:border-green-500 hover:bg-green-50 transition">
              <span className="text-3xl">📸</span>
              <p className="font-semibold text-gray-800 mt-2">Agregar foto</p>
              <p className="text-xs text-gray-500 mt-1">JPG o PNG, máx 5 MB</p>
              <input
                type="file"
                multiple
                accept="image/*"
                onChange={handleAgregarFoto}
                className="hidden"
              />
            </label>
          )}
        </div>

        {/* Botones */}
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setMostrarConfirm(true)}
            disabled={!tipo || descripcion.trim().length < 20 || enviando}
            className="w-full bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-3 px-6 rounded-lg transition"
          >
            {enviando ? '⏳ Enviando...' : '✅ Enviar Reporte'}
          </button>

          <button
            type="button"
            onClick={() => navigate('/pasajero/incidencias')}
            className="w-full bg-gray-200 hover:bg-gray-300 text-gray-800 font-semibold py-3 rounded-lg transition"
          >
            ← Cancelar
          </button>
        </div>
      </div>

      {/* Modal confirmar */}
      <ConfirmModal
        isOpen={mostrarConfirm}
        titulo="Confirmar Reporte"
        mensaje={`¿Deseas reportar esta incidencia? Se notificará a nuestro equipo de soporte.`}
        textoBotonConfirmar="Sí, reportar"
        textoBotonCancelar="Cancelar"
        onConfirmar={handleEnviar}
        onCancelar={() => setMostrarConfirm(false)}
        cargando={enviando}
        tipo="info"
      />
    </div>
  );
};
