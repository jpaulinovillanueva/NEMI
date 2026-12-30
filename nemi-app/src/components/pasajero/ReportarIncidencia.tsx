import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { soporteService } from '../../services/soporte';
import { NavBar, type AyudaContexto } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';

type OrigenIncidencia = 'pasajero' | 'chofer' | 'comercio' | 'repartidor';

function esOrigenIncidencia(value: string | null): value is OrigenIncidencia {
  return value === 'pasajero' || value === 'chofer' || value === 'comercio' || value === 'repartidor';
}

function esAyudaContexto(value: unknown): value is AyudaContexto {
  if (!value || typeof value !== 'object') return false;
  const contexto = value as Record<string, unknown>;
  return ['viaje', 'mandado', 'pedido'].includes(String(contexto.tipo))
    && typeof contexto.id === 'string'
    && typeof contexto.resumen === 'string';
}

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
  const location = useLocation();
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const perfilTipo = perfil?.tipo_usuario ?? null;
  const origenTipo: string | null = esOrigenIncidencia(perfilTipo)
    ? perfilTipo
    : !perfilTipo && id ? 'pasajero' : null;
  const puedeReportar = esOrigenIncidencia(origenTipo);
  const estadoRuta: unknown = location.state;
  const contextoEstado = estadoRuta && typeof estadoRuta === 'object'
    ? (estadoRuta as { contexto?: unknown }).contexto
    : undefined;
  const contextoRuta: AyudaContexto | null = esAyudaContexto(contextoEstado)
    ? contextoEstado
    : null;
  const contexto = contextoRuta ?? (id ? { tipo: 'viaje' as const, id, resumen: '' } : null);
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
    if (!esOrigenIncidencia(origenTipo)) {
      setError('Este perfil no puede abrir un reporte. Revisa la bandeja de incidencias de soporte.');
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
        origenTipo,
        tipo === 'acoso' || tipo === 'seguridad'
          ? 'seguridad'
          : tipo === 'otro' ? 'otro' : contexto?.tipo === 'pedido' || contexto?.tipo === 'mandado' ? 'pedido' : 'viaje',
        contextoRuta
          ? `${descripcion.trim()}\n\nContexto: ${contextoRuta.tipo} #${contextoRuta.id}${contextoRuta.resumen ? ` — ${contextoRuta.resumen}` : ''}`
          : descripcion,
        tipo === 'acoso' || tipo === 'accidente' ? 'alta' : 'media',
        {
          ...(contexto?.tipo === 'viaje' ? { viajeId: contexto.id } : {}),
          ...(contexto?.tipo === 'pedido' ? { pedidoId: contexto.id } : {}),
          fotos: rutasFotos,
        },
      );

      setIncidenciaEnviada(true);
      setMostrarConfirm(false);

      redirectTimer.current = window.setTimeout(() => {
        navigate('/ayuda');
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
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Ayuda" mostrarRetorno={false} />
        <div className="min-h-[70vh] flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-md p-8 text-center max-w-md">
            <div className="text-6xl mb-4">✅</div>
            <h1 className="text-2xl font-bold text-green-900 mb-2">Incidencia Reportada</h1>
            <p className="text-gray-600 mb-6">
              Gracias por reportar. Nuestro equipo de soporte revisará tu caso y se pondrá en contacto contigo pronto.
            </p>
            <p className="text-sm text-gray-500">Redirigiendo...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Ayuda" mostrarRetorno={false} />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">Ayuda</h1>
          <p className="text-gray-600">Respuestas rápidas para tus viajes, mandados y pedidos.</p>
        </div>

        <section className="rounded-lg bg-white p-6 shadow-md" aria-labelledby="preguntas-ayuda">
          <h2 id="preguntas-ayuda" className="text-xl font-bold text-green-900">Preguntas comunes</h2>
          <dl className="mt-4 space-y-4">
            <div><dt className="font-bold">¿Cómo pido un viaje o mandado?</dt><dd className="text-gray-700">En tu inicio, toca “Pedir viaje” o “Pedir mandado” y sigue los pasos.</dd></div>
            <div><dt className="font-bold">¿Cómo pago?</dt><dd className="text-gray-700">Antes de confirmar verás el precio y quién recibe el pago. Sigue lo que indique tu solicitud.</dd></div>
            <div><dt className="font-bold">¿Qué hago si no llega el chofer?</dt><dd className="text-gray-700">Abre el viaje para revisar su estado. Si necesitas apoyo, reporta el problema aquí.</dd></div>
            <div><dt className="font-bold">¿El comercio está cerrado?</dt><dd className="text-gray-700">No podrás hacer un pedido nuevo. Puedes revisar otros comercios abiertos.</dd></div>
            <div><dt className="font-bold">¿Te quedaste sin señal?</dt><dd className="text-gray-700">Tu solicitud puede quedar pendiente en el teléfono. Se enviará al volver la señal.</dd></div>
          </dl>
        </section>

        {puedeReportar ? (
          <>
            <section className="rounded-lg border border-blue-200 bg-blue-50 p-5">
              <h2 className="text-xl font-bold text-blue-900">Reportar un problema</h2>
              {contexto ? (
                <p className="mt-2 text-blue-900">
                  Ya agregamos {contexto.tipo} #{contexto.id}{contexto.resumen ? `: ${contexto.resumen}` : ''} a tu reporte.
                </p>
              ) : (
                <p className="mt-2 text-blue-900">Cuéntanos qué pasó y soporte recibirá los datos que ya están cargados.</p>
              )}
            </section>

            {error && (
              <div role="alert" className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded-lg">
                {error}
              </div>
            )}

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

            <div className="bg-white rounded-lg shadow-md p-6">
              <label className="block text-lg font-bold text-gray-800 mb-2" htmlFor="incidencia-descripcion">
                Cuéntanos con detalle <span className="text-red-600">*</span>
              </label>
              <p className="text-sm text-gray-600 mb-3">Incluye qué pasó y cualquier información adicional útil.</p>
              <textarea
                id="incidencia-descripcion"
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                placeholder="Escribe aquí tu descripción..."
                rows={6}
                className="w-full border border-gray-300 rounded-lg p-3 font-normal resize-none focus:outline-none focus:border-green-500"
              />
              <p className="text-xs text-gray-500 mt-2">Mínimo 20 caracteres ({descripcion.length}/20)</p>
            </div>

            <div className="bg-white rounded-lg shadow-md p-6">
              <label className="block text-lg font-bold text-gray-800 mb-2">Fotos (opcional)</label>
              <p className="text-sm text-gray-600 mb-4">Puedes agregar hasta 3 fotos de máximo 5 MB.</p>
              {previewFotos.length > 0 && (
                <div className="grid grid-cols-3 gap-3 mb-4">
                  {previewFotos.map((preview, idx) => (
                    <div key={idx} className="relative">
                      <img src={preview} alt={`Vista previa ${idx + 1}`} className="w-full h-24 object-cover rounded-lg" />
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
              {fotos.length < 3 && (
                <label className="block border-2 border-dashed border-gray-300 rounded-lg p-6 text-center cursor-pointer hover:border-green-500 hover:bg-green-50 transition">
                  <span className="text-3xl">📸</span>
                  <p className="font-semibold text-gray-800 mt-2">Agregar foto</p>
                  <input type="file" multiple accept="image/*" onChange={handleAgregarFoto} className="hidden" />
                </label>
              )}
            </div>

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
                onClick={() => navigate('/')}
                className="w-full bg-gray-200 hover:bg-gray-300 text-gray-800 font-semibold py-3 rounded-lg transition"
              >
                ← Cancelar
              </button>
            </div>

            <ConfirmModal
              isOpen={mostrarConfirm}
              titulo="Confirmar Reporte"
              mensaje="¿Deseas reportar esta incidencia? Se notificará a nuestro equipo de soporte."
              textoBotonConfirmar="Sí, reportar"
              textoBotonCancelar="Cancelar"
              onConfirmar={handleEnviar}
              onCancelar={() => setMostrarConfirm(false)}
              cargando={enviando}
              tipo="info"
            />
          </>
        ) : (
          <section className="rounded-lg bg-white p-6 shadow-md">
            <h2 className="text-xl font-bold text-green-900">Seguimiento de soporte</h2>
            <p className="mt-2 text-gray-700">Para revisar o atender casos, abre la bandeja de incidencias.</p>
            <button type="button" onClick={() => navigate('/soporte/incidencias')} className="mt-4 min-h-11 rounded-lg bg-green-800 px-5 font-semibold text-white">
              Abrir incidencias
            </button>
          </section>
        )}
      </div>
    </div>
  );
};
