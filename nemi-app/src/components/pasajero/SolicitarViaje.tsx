import React, { useState } from 'react';
import { useAuth } from '../../hooks';
import { viajeService } from '../../services/viaje';
import { useViajeStore, useAuthStore } from '../../stores';
import MapPinSelector from '../common/MapPinSelector';

export const SolicitarViaje: React.FC = () => {
  const { usuario } = useAuth();
  const regionId = useAuthStore(state => state.regionId);
  const setViajeActivo = useViajeStore(state => state.setViajeActivo);

  const [origen, setOrigen] = useState({ lat: 0, lng: 0, referencia: '' });
  const [destino, setDestino] = useState({ lat: 0, lng: 0, referencia: '' });
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSolicitar = async () => {
    if (!usuario || !regionId) {
      setError('Debes iniciar sesión primero');
      return;
    }

    if (!origen.referencia || !destino.referencia) {
      setError('Las referencias locales son obligatorias');
      return;
    }

    setCargando(true);
    setError(null);

    try {
      const solicitud = await viajeService.crearSolicitud(usuario.id, origen, destino, regionId);
      setViajeActivo(solicitud);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Error al crear solicitud');
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="p-4 space-y-6 pb-24">
      <div>
        <h2 className="text-2xl font-bold text-green-900 mb-4">Solicitar Viaje</h2>
      </div>

      <MapPinSelector
        titulo="Punto de partida"
        lat={18.7881}
        lng={-98.9032}
        referencia={origen.referencia}
        onReferenciaChange={(ref) => setOrigen(prev => ({ ...prev, referencia: ref }))}
        onUbicacionSeleccionada={(lat, lng) => setOrigen(prev => ({ ...prev, lat, lng }))}
      />

      <MapPinSelector
        titulo="Destino"
        lat={18.7881}
        lng={-98.9032}
        referencia={destino.referencia}
        onReferenciaChange={(ref) => setDestino(prev => ({ ...prev, referencia: ref }))}
        onUbicacionSeleccionada={(lat, lng) => setDestino(prev => ({ ...prev, lat, lng }))}
      />

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">
          {error}
        </div>
      )}

      <button
        onClick={handleSolicitar}
        disabled={cargando}
        className="w-full bg-green-600 text-white py-3 rounded-lg font-semibold hover:bg-green-700 disabled:opacity-50"
      >
        {cargando ? 'Solicitando viaje...' : 'Solicitar Viaje'}
      </button>
    </div>
  );
};
