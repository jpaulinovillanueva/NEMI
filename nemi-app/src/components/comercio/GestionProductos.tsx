import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';
import { Loading } from '../common/States';

interface Producto {
  id: string;
  nombre: string;
  descripcion?: string;
  precio: number;
  categoria: string;
  disponible: boolean;
  foto_url?: string;
}

interface ProductoForm {
  nombre: string;
  descripcion: string;
  precio: number;
  categoria: string;
  disponible: boolean;
}

export const GestionProductos: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [comercioId, setComercioId] = useState<string | null>(null);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [modoEdicion, setModoEdicion] = useState(false);
  const [productoEditando, setProductoEditando] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showConfirmEliminar, setShowConfirmEliminar] = useState(false);

  const [form, setForm] = useState<ProductoForm>({
    nombre: '',
    descripcion: '',
    precio: 0,
    categoria: 'general',
    disponible: true,
  });

  const cargarDatos = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      // Obtener comercio del usuario
      const { data: comercioData } = await supabase
        .from('comercios')
        .select('id')
        .eq('usuario_id', usuario?.id)
        .single();

      if (!comercioData) {
        setError('No hay comercio registrado');
        setComercioId(null);
        return;
      }

      setComercioId(comercioData.id);

      // Cargar productos
      const { data: productosData } = await supabase
        .from('productos')
        .select('*')
        .eq('comercio_id', comercioData.id)
        .order('nombre', { ascending: true });

      setProductos(productosData || []);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando datos';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  }, [usuario]);

  useEffect(() => {
    if (!usuario) return;
    cargarDatos();
  }, [usuario, cargarDatos]);

  const limpiarFormulario = () => {
    setForm({
      nombre: '',
      descripcion: '',
      precio: 0,
      categoria: 'general',
      disponible: true,
    });
    setProductoEditando(null);
    setModoEdicion(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!form.nombre.trim()) {
      setError('El nombre del producto es obligatorio');
      return;
    }

    if (form.precio <= 0) {
      setError('El precio debe ser mayor que 0');
      return;
    }

    if (!comercioId) {
      setError('No hay comercio registrado');
      return;
    }

    setGuardando(true);

    try {
      if (modoEdicion && productoEditando) {
        // Actualizar producto
        const { error: updateError } = await supabase
          .from('productos')
          .update({
            nombre: form.nombre,
            descripcion: form.descripcion || null,
            precio: form.precio,
            categoria: form.categoria,
            disponible: form.disponible,
            fecha_actualizacion: new Date().toISOString(),
          })
          .eq('id', productoEditando);

        if (updateError) throw updateError;

        // Registrar en auditoría
        await supabase
          .from('auditoria')
          .insert([
            {
              usuario_id: usuario?.id,
              tipo_evento: 'producto_actualizado',
              detalles: {
                producto_id: productoEditando,
                nombre: form.nombre,
              },
              timestamp: new Date().toISOString(),
            },
          ]);
      } else {
        // Crear nuevo producto
        const { error: insertError } = await supabase
          .from('productos')
          .insert([
            {
              comercio_id: comercioId,
              nombre: form.nombre,
              descripcion: form.descripcion || null,
              precio: form.precio,
              categoria: form.categoria,
              disponible: form.disponible,
              fecha_registro: new Date().toISOString(),
            },
          ]);

        if (insertError) throw insertError;

        // Registrar en auditoría
        await supabase
          .from('auditoria')
          .insert([
            {
              usuario_id: usuario?.id,
              tipo_evento: 'producto_creado',
              detalles: {
                comercio_id: comercioId,
                nombre: form.nombre,
              },
              timestamp: new Date().toISOString(),
            },
          ]);
      }

      await cargarDatos();
      limpiarFormulario();
      setShowConfirm(false);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error guardando producto';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setGuardando(false);
    }
  };

  const handleEditar = (producto: Producto) => {
    setForm({
      nombre: producto.nombre,
      descripcion: producto.descripcion || '',
      precio: producto.precio,
      categoria: producto.categoria,
      disponible: producto.disponible,
    });
    setProductoEditando(producto.id);
    setModoEdicion(true);
  };

  const handleEliminar = async (productoId: string) => {
    try {
      setGuardando(true);

      const { error: deleteError } = await supabase
        .from('productos')
        .delete()
        .eq('id', productoId);

      if (deleteError) throw deleteError;

      // Registrar en auditoría
      await supabase
        .from('auditoria')
        .insert([
          {
            usuario_id: usuario?.id,
            tipo_evento: 'producto_eliminado',
            detalles: {
              producto_id: productoId,
            },
            timestamp: new Date().toISOString(),
          },
        ]);

      await cargarDatos();
      setShowConfirmEliminar(false);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error eliminando producto';
      setError(mensaje);
    } finally {
      setGuardando(false);
    }
  };

  const toggleDisponibilidad = async (producto: Producto) => {
    try {
      const { error } = await supabase
        .from('productos')
        .update({ disponible: !producto.disponible })
        .eq('id', producto.id);

      if (error) throw error;
      await cargarDatos();
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error actualizando disponibilidad';
      setError(mensaje);
    }
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Gestión de Productos" />
        <Loading mensaje="Cargando productos..." />
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Gestión de Productos" />

      <div className="max-w-4xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">Productos</h1>
          <p className="text-gray-600">Administra tu catálogo de productos</p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Formulario */}
          <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow-md p-6 space-y-4">
            <h2 className="text-xl font-bold text-green-900">
              {modoEdicion ? '✏️ Editar Producto' : '➕ Nuevo Producto'}
            </h2>

            {/* Nombre */}
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Nombre</label>
              <input
                type="text"
                value={form.nombre}
                onChange={e => setForm({ ...form, nombre: e.target.value })}
                placeholder="Ej: Tacos al pastor"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
                disabled={guardando}
              />
            </div>

            {/* Descripción */}
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Descripción</label>
              <textarea
                value={form.descripcion}
                onChange={e => setForm({ ...form, descripcion: e.target.value })}
                placeholder="Detalles del producto..."
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none resize-none h-20"
                disabled={guardando}
              />
            </div>

            {/* Precio */}
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Precio ($)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.precio}
                onChange={e => setForm({ ...form, precio: parseFloat(e.target.value) })}
                placeholder="0.00"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
                disabled={guardando}
              />
            </div>

            {/* Categoría */}
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Categoría</label>
              <select
                value={form.categoria}
                onChange={e => setForm({ ...form, categoria: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
                disabled={guardando}
              >
                <option value="comida">🍔 Comida</option>
                <option value="bebida">🥤 Bebida</option>
                <option value="postre">🍰 Postre</option>
                <option value="otro">❓ Otro</option>
              </select>
            </div>

            {/* Disponibilidad */}
            <label className="flex items-center gap-2 p-2 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50">
              <input
                type="checkbox"
                checked={form.disponible}
                onChange={e => setForm({ ...form, disponible: e.target.checked })}
                disabled={guardando}
                className="w-4 h-4"
              />
              <span className="text-gray-700 font-semibold">Disponible</span>
            </label>

            {/* Botones */}
            <div className="space-y-2 pt-2">
              <button
                type="submit"
                disabled={guardando}
                onClick={() => setShowConfirm(true)}
                className="w-full bg-green-900 text-white font-bold py-2 rounded-lg hover:bg-green-800 transition disabled:opacity-50"
              >
                {guardando ? '⏳...' : modoEdicion ? '💾 Actualizar' : '➕ Agregar'}
              </button>

              {modoEdicion && (
                <button
                  type="button"
                  onClick={limpiarFormulario}
                  disabled={guardando}
                  className="w-full bg-gray-300 text-gray-800 font-bold py-2 rounded-lg hover:bg-gray-400 transition"
                >
                  ✕ Cancelar
                </button>
              )}
            </div>
          </form>

          {/* Lista de productos */}
          <div className="bg-white rounded-lg shadow-md p-6 space-y-4">
            <h2 className="text-xl font-bold text-green-900">📋 Catálogo</h2>

            {productos.length === 0 ? (
              <p className="text-gray-500 text-center py-8">No hay productos aún</p>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {productos.map(producto => (
                  <div key={producto.id} className="border border-gray-200 rounded-lg p-3 hover:shadow-md transition">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <h3 className="font-bold text-gray-800">{producto.nombre}</h3>
                        {producto.descripcion && (
                          <p className="text-sm text-gray-600 mt-1">{producto.descripcion}</p>
                        )}
                        <div className="flex gap-2 mt-2 text-sm">
                          <span className="font-bold text-green-900">${producto.precio.toFixed(2)}</span>
                          <span className={`px-2 py-1 rounded-full text-xs font-semibold ${
                            producto.disponible
                              ? 'bg-green-100 text-green-700'
                              : 'bg-red-100 text-red-700'
                          }`}>
                            {producto.disponible ? '✓ Disponible' : '✕ No disponible'}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <button
                          onClick={() => toggleDisponibilidad(producto)}
                          disabled={guardando}
                          className="w-full text-xs font-bold py-1 px-2 rounded bg-blue-100 text-blue-700 hover:bg-blue-200 transition disabled:opacity-50"
                        >
                          {producto.disponible ? '🚫' : '✓'}
                        </button>
                        <button
                          onClick={() => handleEditar(producto)}
                          disabled={guardando}
                          className="w-full text-xs font-bold py-1 px-2 rounded bg-yellow-100 text-yellow-700 hover:bg-yellow-200 transition disabled:opacity-50"
                        >
                          ✏️
                        </button>
                        <button
                          onClick={() => setShowConfirmEliminar(true)}
                          disabled={guardando}
                          className="w-full text-xs font-bold py-1 px-2 rounded bg-red-100 text-red-700 hover:bg-red-200 transition disabled:opacity-50"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              onClick={() => navigate('/comercio/dashboard')}
              className="w-full bg-gray-200 text-gray-800 font-bold py-2 rounded-lg hover:bg-gray-300 transition mt-4"
            >
              ← Volver
            </button>
          </div>
        </div>
      </div>

      {/* Confirmaciones */}
      <ConfirmModal
        mostrar={showConfirm}
        titulo="Confirmar"
        mensaje={modoEdicion ? '¿Actualizar este producto?' : '¿Agregar este producto al catálogo?'}
        onConfirmar={() => {
          const form = document.querySelector('form') as HTMLFormElement;
          if (form) form.dispatchEvent(new Event('submit', { bubbles: true }));
        }}
        onCancelar={() => setShowConfirm(false)}
      />

      <ConfirmModal
        mostrar={showConfirmEliminar}
        titulo="Eliminar Producto"
        mensaje="¿Estás seguro de que quieres eliminar este producto? Esta acción no se puede deshacer."
        onConfirmar={() => {
          if (productoEditando) handleEliminar(productoEditando);
        }}
        onCancelar={() => setShowConfirmEliminar(false)}
      />
    </div>
  );
};
