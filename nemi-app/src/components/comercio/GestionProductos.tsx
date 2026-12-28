import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { comercioService, type Producto } from '../../services/comercio';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';
import { Loading } from '../common/States';

interface ProductoForm {
  nombre: string;
  descripcion: string;
  precio: string;
  categoria: string;
  disponible: boolean;
}

export const GestionProductos: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const usuarioId = usuario?.id;
  const [comercioId, setComercioId] = useState<string | null>(null);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [mensajeExito, setMensajeExito] = useState('');
  const [modoEdicion, setModoEdicion] = useState(false);
  const [productoEditando, setProductoEditando] = useState<string | null>(null);
  const [productoAEliminar, setProductoAEliminar] = useState<Producto | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showConfirmEliminar, setShowConfirmEliminar] = useState(false);
  const requestGeneration = useRef(0);
  const operationInProgress = useRef(false);

  const [form, setForm] = useState<ProductoForm>({
    nombre: '',
    descripcion: '',
    precio: '',
    categoria: 'general',
    disponible: true,
  });

  const cargarDatos = useCallback(async () => {
    const generation = ++requestGeneration.current;
    try {
      setLoading(true);
      setError('');

      if (!usuarioId) throw new Error('Se requiere una sesión para cargar el catálogo');
      const comercioData = await comercioService.obtenerComercioPorPerfil(usuarioId);
      if (generation !== requestGeneration.current) return;
      if (!comercioData) {
        setError('No hay comercio registrado');
        setComercioId(null);
        setProductos([]);
        return;
      }

      setComercioId(comercioData.id);
      const productosCargados = await comercioService.obtenerProductos(comercioData.id);
      if (generation !== requestGeneration.current) return;
      setProductos(productosCargados);
    } catch (err) {
      if (generation === requestGeneration.current) {
        const mensaje = err instanceof Error ? err.message : 'Error cargando datos';
        setError(mensaje);
        console.error('Error cargando catálogo:', err);
      }
    } finally {
      if (generation === requestGeneration.current) setLoading(false);
    }
  }, [usuarioId]);

  useEffect(() => {
    if (!usuarioId) {
      setComercioId(null);
      setProductos([]);
      setLoading(false);
      return;
    }

    void cargarDatos();
    return () => {
      requestGeneration.current += 1;
    };
  }, [usuarioId, cargarDatos]);

  const limpiarFormulario = () => {
    setForm({
      nombre: '',
      descripcion: '',
      precio: '',
      categoria: 'general',
      disponible: true,
    });
    setProductoEditando(null);
    setModoEdicion(false);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setMensajeExito('');

    if (!form.nombre.trim()) {
      setError('El nombre del producto es obligatorio');
      return;
    }

    const precio = Number(form.precio);
    if (!Number.isFinite(precio) || precio <= 0) {
      setError('El precio debe ser mayor que 0');
      return;
    }

    if (!comercioId) {
      setError('No hay comercio registrado');
      return;
    }

    setShowConfirm(true);
  };

  const guardarProducto = async () => {
    if (operationInProgress.current) return;
    operationInProgress.current = true;
    setGuardando(true);
    setError('');
    setMensajeExito('');
    try {
      if (!comercioId) throw new Error('No hay comercio registrado');
      const cambios = { ...form, precio: Number(form.precio) };
      if (modoEdicion && productoEditando) {
        await comercioService.actualizarProducto(comercioId, productoEditando, cambios);
      } else {
        await comercioService.crearProducto(comercioId, cambios);
      }

      await cargarDatos();
      setShowConfirm(false);
      limpiarFormulario();
      setMensajeExito(modoEdicion ? 'Producto actualizado correctamente.' : 'Producto agregado al catálogo.');
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error guardando producto';
      setError(mensaje);
      console.error('Error guardando producto:', err);
    } finally {
      operationInProgress.current = false;
      setGuardando(false);
    }
  };

  const handleEditar = (producto: Producto) => {
    setForm({
      nombre: producto.nombre,
      descripcion: producto.descripcion || '',
      precio: String(producto.precio),
      categoria: producto.categoria,
      disponible: producto.disponible,
    });
    setProductoEditando(producto.id);
    setModoEdicion(true);
  };

  const desactivarProducto = async () => {
    if (!productoAEliminar || operationInProgress.current) return;
    operationInProgress.current = true;
    setGuardando(true);
    setError('');
    setMensajeExito('');
    try {
      if (!comercioId) throw new Error('No hay comercio registrado');
      await comercioService.desactivarProducto(comercioId, productoAEliminar.id);
      await cargarDatos();
      setShowConfirmEliminar(false);
      setMensajeExito(`“${productoAEliminar.nombre}” se marcó como no disponible.`);
      setProductoAEliminar(null);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error desactivando producto';
      setError(mensaje);
      console.error('Error desactivando producto:', err);
    } finally {
      operationInProgress.current = false;
      setGuardando(false);
    }
  };

  const toggleDisponibilidad = async (producto: Producto) => {
    if (operationInProgress.current) return;
    operationInProgress.current = true;
    setGuardando(true);
    setError('');
    setMensajeExito('');
    try {
      if (!comercioId) throw new Error('No hay comercio registrado');
      await comercioService.cambiarDisponibilidadProducto(comercioId, producto.id, !producto.disponible);
      await cargarDatos();
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error actualizando disponibilidad';
      setError(mensaje);
      console.error('Error actualizando disponibilidad:', err);
    } finally {
      operationInProgress.current = false;
      setGuardando(false);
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
          <div role="alert" className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}
        {mensajeExito && (
          <p role="status" className="bg-green-50 border border-green-200 rounded-lg p-4 text-green-800">
            {mensajeExito}
          </p>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Formulario */}
          <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow-md p-6 space-y-4">
            <h2 className="text-xl font-bold text-green-900">
              {modoEdicion ? '✏️ Editar Producto' : '➕ Nuevo Producto'}
            </h2>

            {/* Nombre */}
            <div>
              <label htmlFor="producto-nombre" className="block text-sm font-bold text-gray-700 mb-1">Nombre</label>
              <input
                id="producto-nombre"
                type="text"
                value={form.nombre}
                onChange={e => setForm(current => ({ ...current, nombre: e.target.value }))}
                placeholder="Ej: Tacos al pastor"
                aria-required="true"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
                disabled={guardando}
              />
            </div>

            {/* Descripción */}
            <div>
              <label htmlFor="producto-descripcion" className="block text-sm font-bold text-gray-700 mb-1">Descripción</label>
              <textarea
                id="producto-descripcion"
                value={form.descripcion}
                onChange={e => setForm(current => ({ ...current, descripcion: e.target.value }))}
                placeholder="Detalles del producto..."
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none resize-none h-20"
                disabled={guardando}
              />
            </div>

            {/* Precio */}
            <div>
              <label htmlFor="producto-precio" className="block text-sm font-bold text-gray-700 mb-1">Precio ($)</label>
              <input
                id="producto-precio"
                type="number"
                step="0.01"
                min="0"
                value={form.precio}
                onChange={e => setForm(current => ({ ...current, precio: e.target.value }))}
                placeholder="0.00"
                aria-required="true"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none"
                disabled={guardando}
              />
            </div>

            {/* Categoría */}
            <div>
              <label htmlFor="producto-categoria" className="block text-sm font-bold text-gray-700 mb-1">Categoría</label>
              <select
                id="producto-categoria"
                value={form.categoria}
                onChange={e => setForm(current => ({ ...current, categoria: e.target.value }))}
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
            <label htmlFor="producto-disponible" className="flex items-center gap-2 p-2 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50">
              <input
                id="producto-disponible"
                type="checkbox"
                checked={form.disponible}
                onChange={e => setForm(current => ({ ...current, disponible: e.target.checked }))}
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
                          aria-label={producto.disponible
                            ? `Marcar ${producto.nombre} como no disponible`
                            : `Marcar ${producto.nombre} como disponible`}
                          title={producto.disponible ? 'Marcar como no disponible' : 'Marcar como disponible'}
                          className="min-h-11 min-w-11 w-full text-xs font-bold py-1 px-2 rounded bg-blue-100 text-blue-700 hover:bg-blue-200 transition disabled:opacity-50"
                        >
                          {producto.disponible ? '🚫' : '✓'}
                        </button>
                        <button
                          onClick={() => handleEditar(producto)}
                          disabled={guardando}
                          aria-label={`Editar ${producto.nombre}`}
                          title="Editar producto"
                          className="min-h-11 min-w-11 w-full text-xs font-bold py-1 px-2 rounded bg-yellow-100 text-yellow-700 hover:bg-yellow-200 transition disabled:opacity-50"
                        >
                          ✏️
                        </button>
                        <button
                          onClick={() => {
                            setProductoAEliminar(producto);
                            setShowConfirmEliminar(true);
                          }}
                          disabled={guardando || !producto.disponible}
                          aria-label={`Desactivar ${producto.nombre}`}
                          title="Desactivar producto"
                          className="min-h-11 min-w-11 w-full text-xs font-bold py-1 px-2 rounded bg-red-100 text-red-700 hover:bg-red-200 transition disabled:opacity-50"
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
        textoBtnConfirmar={modoEdicion ? 'Actualizar' : 'Agregar producto'}
        onConfirmar={guardarProducto}
        onCancelar={() => setShowConfirm(false)}
        cargando={guardando}
      />

      <ConfirmModal
        mostrar={showConfirmEliminar}
        titulo="Desactivar producto"
        mensaje={productoAEliminar
          ? `¿Marcar “${productoAEliminar.nombre}” como no disponible? El producto y su historial de pedidos se conservarán.`
          : '¿Marcar este producto como no disponible?'}
        textoBtnConfirmar="Desactivar"
        onConfirmar={desactivarProducto}
        onCancelar={() => {
          setShowConfirmEliminar(false);
          setProductoAEliminar(null);
        }}
        cargando={guardando}
      />
    </div>
  );
};
