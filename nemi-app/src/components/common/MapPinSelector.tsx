import React, { useCallback, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { useGeolocalizacion } from '../../hooks';
import 'leaflet/dist/leaflet.css';

interface MapaConPinProps {
  onUbicacionSeleccionada: (lat: number, lng: number) => void;
  lat: number;
  lng: number;
  referencia: string;
  onReferenciaChange: (referencia: string) => void;
  titulo: string;
  iniciarSinPin?: boolean;
}

const pinIcon = new L.Icon({
  iconUrl: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBkPSJNMTIgMEM2LjQ4IDAgMiA0LjQ4IDIgMTBjMCA3IDEwIDEzIDEwIDEzczEwLTYgMTAtMTNjMC01LjUyLTQuNDgtMTAtMTAtMTB6TTEyIDE1Yy0yLjc2IDAtNS0yLjI0LTUtNXMyLjI0LTUgNS01IDUgMi4yNCA1IDUtMi4yNCA1LTUgNXoiIGZpbGw9IiMxNDUzMkQiLz48L3N2Zz4=',
  iconSize: [32, 32],
  iconAnchor: [16, 32],
  popupAnchor: [0, -32],
});

const MapClickHandler: React.FC<{ onUbicacionSeleccionada: (lat: number, lng: number) => void }> = ({ onUbicacionSeleccionada }) => {
  useMapEvents({
    click(e) {
      const { lat, lng } = e.latlng;
      onUbicacionSeleccionada(lat, lng);
    },
  });
  return null;
};

const MapPinSelector: React.FC<MapaConPinProps> = ({
  onUbicacionSeleccionada,
  lat,
  lng,
  referencia,
  onReferenciaChange,
  titulo,
  iniciarSinPin = false,
}) => {
  const { ubicacion: ubicacionActual } = useGeolocalizacion();
  const [pinSeleccionado, setPinSeleccionado] = useState<{ lat: number; lng: number } | null>(
    !iniciarSinPin && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null
  );

  const handleMapClick = useCallback((newLat: number, newLng: number) => {
    setPinSeleccionado({ lat: newLat, lng: newLng });
    onUbicacionSeleccionada(newLat, newLng);
  }, [onUbicacionSeleccionada]);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">{titulo}</label>
        <MapContainer
          center={[lat, lng]}
          zoom={15}
          className="w-full h-80 rounded-lg border border-gray-300"
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; OpenStreetMap contributors'
          />
          {pinSeleccionado && (
            <Marker position={[pinSeleccionado.lat, pinSeleccionado.lng]} icon={pinIcon}>
              <Popup>{referencia || 'Ubicación seleccionada'}</Popup>
            </Marker>
          )}
          {ubicacionActual && (
            <Marker position={[ubicacionActual.lat, ubicacionActual.lng]}>
              <Popup>Mi ubicación actual</Popup>
            </Marker>
          )}
          <MapClickHandler onUbicacionSeleccionada={handleMapClick} />
        </MapContainer>
        <p className="text-xs text-gray-500 mt-2">Haz clic en el mapa para seleccionar la ubicación</p>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Referencia Local (obligatoria)</label>
        <input
          type="text"
          value={referencia}
          onChange={(e) => onReferenciaChange(e.target.value)}
          placeholder="Ej: Frente a la tienda, cerca de la iglesia"
          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
        />
        <p className="text-xs text-gray-500 mt-1">Ayuda al chofer a encontrarte fácilmente</p>
      </div>
    </div>
  );
};

export default MapPinSelector;
