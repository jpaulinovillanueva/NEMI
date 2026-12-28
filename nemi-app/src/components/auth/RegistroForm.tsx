import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authService, type RolRegistroPublico } from '../../services/auth';
import { supabase } from '../../config/supabase';
import { useAuthStore } from '../../stores';
import type { Region, Zona } from '../../types/database';

function isPublicRegistrationRole(role: string): role is RolRegistroPublico {
  return role === 'pasajero'
    || role === 'chofer'
    || role === 'comercio'
    || role === 'repartidor';
}

export const RegistroForm: React.FC = () => {
  const navigate = useNavigate();
  const setUsuario = useAuthStore(state => state.setUsuario);
  const setPerfil = useAuthStore(state => state.setPerfil);
  const setError = useAuthStore(state => state.setError);
  const [regiones, setRegiones] = useState<Pick<Region, 'id' | 'nombre' | 'estado'>[]>([]);
  const [zonas, setZonas] = useState<Pick<Zona, 'id' | 'nombre'>[]>([]);
  const [zonaHabitualId, setZonaHabitualId] = useState('');

  const [formData, setFormData] = useState<{
    email: string;
    password: string;
    nombre: string;
    telefono: string;
    tipoUsuario: RolRegistroPublico;
    regionId: string;
  }>({
    email: '',
    password: '',
    nombre: '',
    telefono: '',
    tipoUsuario: 'pasajero',
    regionId: '',
  });

  const [cargando, setCargandoLocal] = useState(false);

  useEffect(() => {
    let active = true;
    const cargarRegiones = async () => {
      try {
        const { data, error } = await supabase
          .from('regiones')
          .select('id, nombre, estado')
          .eq('activo', true)
          .eq('operativa', true)
          .order('nombre');
        if (!active) return;
        if (error) {
          setError(error.message);
          return;
        }
        const available = data ?? [];
        setRegiones(available);
        setFormData(current => ({
          ...current,
          regionId: current.regionId || available[0]?.id || '',
        }));
      } catch (error: unknown) {
        if (active) setError(error instanceof Error ? error.message : 'No se pudieron cargar las regiones');
      }
    };
    void cargarRegiones();
    return () => {
      active = false;
    };
  }, [setError]);

  useEffect(() => {
    let active = true;
    setZonas([]);
    setZonaHabitualId('');
    if (!formData.regionId) return () => { active = false; };

    const cargarZonas = async () => {
      try {
        const { data, error } = await supabase
          .from('zonas')
          .select('id, nombre')
          .eq('region_id', formData.regionId)
          .eq('activa', true)
          .eq('operativa', true)
          .order('nombre');
        if (!active) return;
        if (error) {
          setError(error.message);
          return;
        }
        setZonas(data ?? []);
      } catch (error: unknown) {
        if (active) setError(error instanceof Error ? error.message : 'No se pudieron cargar las zonas');
      }
    };
    void cargarZonas();
    return () => {
      active = false;
    };
  }, [formData.regionId, setError]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    if (name === 'tipoUsuario') {
      if (!isPublicRegistrationRole(value)) {
        setError('El tipo de usuario seleccionado no es válido');
        return;
      }
      setFormData(prev => ({ ...prev, tipoUsuario: value }));
      return;
    }
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCargandoLocal(true);
    setError(null);

    try {
      const result = await authService.registrarse(
        formData.email,
        formData.password,
        formData.nombre,
        formData.telefono,
        formData.tipoUsuario,
        formData.regionId,
        zonaHabitualId || null
      );

      if (result.user) {
        const perfil = await authService.obtenerPerfil(result.user.id);
        setPerfil(perfil);
        setUsuario(result.user);
      }

      navigate(`/dashboard/${formData.tipoUsuario}`);
    } catch (error: any) {
      setError(error.message || 'Error en el registro');
    } finally {
      setCargandoLocal(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-900 to-green-800 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-xl p-8 w-full max-w-md">
        <h1 className="text-3xl font-bold text-center mb-2 text-green-900">Nemi</h1>
        <p className="text-center text-gray-600 mb-8">Plataforma de Movilidad Rural</p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nombre Completo</label>
            <input
              type="text"
              name="nombre"
              value={formData.nombre}
              onChange={handleChange}
              required
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
              placeholder="Tu nombre"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Correo Electrónico</label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              required
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
              placeholder="tu@correo.com"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Teléfono (obligatorio)</label>
            <input
              type="tel"
              name="telefono"
              value={formData.telefono}
              onChange={handleChange}
              required
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
              placeholder="+52 ..."
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Contraseña</label>
            <input
              type="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              required
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
              placeholder="••••••••"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">¿Qué eres?</label>
            <select
              name="tipoUsuario"
              value={formData.tipoUsuario}
              onChange={handleChange}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
            >
              <option value="pasajero">Pasajero</option>
              <option value="chofer">Chofer</option>
              <option value="comercio">Comercio</option>
              <option value="repartidor">Repartidor</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Región</label>
            <select
              name="regionId"
              value={formData.regionId}
              required
              onChange={handleChange}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
            >
              <option value="">Selecciona una región operativa</option>
              {regiones.map(region => (
                <option key={region.id} value={region.id}>{region.nombre}, {region.estado}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Zona habitual (opcional)</label>
            <select
              value={zonaHabitualId}
              onChange={event => setZonaHabitualId(event.target.value)}
              disabled={!zonas.length}
              className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:border-transparent focus:ring-2 focus:ring-green-500"
            >
              <option value="">Sin zona habitual</option>
              {zonas.map(zona => <option key={zona.id} value={zona.id}>{zona.nombre}</option>)}
            </select>
          </div>

          <button
            type="submit"
            disabled={cargando || !formData.regionId}
            className="w-full bg-green-600 text-white py-2 rounded-lg font-semibold hover:bg-green-700 disabled:opacity-50"
          >
            {cargando ? 'Creando cuenta...' : 'Registrarse'}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-gray-600">
          ¿Ya tienes cuenta? <Link to="/login" className="text-green-800 underline">Iniciar sesión</Link>
        </p>
      </div>
    </div>
  );
};
