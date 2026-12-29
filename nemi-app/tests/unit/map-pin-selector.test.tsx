import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

const mapMocks = vi.hoisted(() => ({
  clickHandler: null as null | ((event: { latlng: { lat: number; lng: number } }) => void),
  currentLocation: null as null | { lat: number; lng: number },
}));

vi.mock('leaflet', () => ({
  default: {
    Icon: class Icon {
      constructor(_options: unknown) {}
    },
  },
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children, center }: { children: ReactNode; center: [number, number] }) => (
    <div data-testid="map" data-center={center.join(',')}>{children}</div>
  ),
  TileLayer: () => null,
  Marker: ({ children, position }: { children: ReactNode; position: [number, number] }) => (
    <div data-testid="marker" data-position={position.join(',')}>{children}</div>
  ),
  Popup: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  useMapEvents: (handlers: { click: (event: { latlng: { lat: number; lng: number } }) => void }) => {
    mapMocks.clickHandler = handlers.click;
    return null;
  },
}));

vi.mock('../../src/hooks', () => ({
  useGeolocalizacion: () => ({ ubicacion: mapMocks.currentLocation }),
}));

import MapPinSelector from '../../src/components/common/MapPinSelector';

describe('MapPinSelector', () => {
  it('renderiza centro y pin iniciales y envía la nueva ubicación seleccionada', () => {
    mapMocks.currentLocation = null;
    const onLocation = vi.fn();
    const onReference = vi.fn();
    render(
      <MapPinSelector
        titulo="Punto de partida"
        lat={18.7881}
        lng={-98.9032}
        referencia=""
        onReferenciaChange={onReference}
        onUbicacionSeleccionada={onLocation}
      />,
    );

    expect(screen.getByTestId('map')).toHaveAttribute('data-center', '18.7881,-98.9032');
    expect(screen.getByTestId('marker')).toHaveAttribute('data-position', '18.7881,-98.9032');
    expect(screen.getByText('Ubicación seleccionada')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Ej: Frente a la tienda, cerca de la iglesia'), {
      target: { value: 'Frente a la clínica' },
    });
    expect(onReference).toHaveBeenCalledWith('Frente a la clínica');

    act(() => mapMocks.clickHandler?.({ latlng: { lat: 18.79, lng: -98.91 } }));
    expect(onLocation).toHaveBeenCalledWith(18.79, -98.91);
    expect(screen.getAllByTestId('marker')[0]).toHaveAttribute('data-position', '18.79,-98.91');
  });

  it('muestra la ubicación actual además del pin y acepta coordenadas dadas', () => {
    mapMocks.currentLocation = { lat: 18.8, lng: -98.92 };
    render(
      <MapPinSelector
        titulo="Destino"
        lat={18.81}
        lng={-98.93}
        referencia="Mercado"
        onReferenciaChange={vi.fn()}
        onUbicacionSeleccionada={vi.fn()}
      />,
    );

    expect(screen.getByTestId('map')).toHaveAttribute('data-center', '18.81,-98.93');
    expect(screen.getAllByTestId('marker')).toHaveLength(2);
    expect(screen.getByText('Mercado')).toBeInTheDocument();
    expect(screen.getByText('Mi ubicación actual')).toBeInTheDocument();
  });
});
