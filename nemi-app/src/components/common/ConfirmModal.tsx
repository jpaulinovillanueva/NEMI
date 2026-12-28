import React from 'react';

interface ConfirmModalProps {
  isOpen?: boolean;
  mostrar?: boolean; // alias
  titulo: string;
  mensaje: string;
  textoBotonConfirmar?: string;
  textoBtnConfirmar?: string; // alias
  textoBotonCancelar?: string;
  textoBtnCancelar?: string; // alias
  onConfirmar: () => void;
  onCancelar: () => void;
  cargando?: boolean;
  tipo?: 'info' | 'advertencia' | 'error' | 'exito' | 'peligroso';
  children?: React.ReactNode;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  mostrar,
  titulo,
  mensaje,
  textoBotonConfirmar,
  textoBtnConfirmar,
  textoBotonCancelar,
  textoBtnCancelar,
  onConfirmar,
  onCancelar,
  cargando = false,
  tipo = 'info',
  children,
}) => {
  // Usar alias si es proporcionado
  const abierto = mostrar !== undefined ? mostrar : isOpen;
  const textConfirm = textoBtnConfirmar || textoBotonConfirmar || 'Confirmar';
  const textCancel = textoBtnCancelar || textoBotonCancelar || 'Cancelar';

  if (!abierto) return null;

  const iconosPorTipo = {
    info: '❓',
    advertencia: '⚠️',
    error: '🚫',
    exito: '✅',
    peligroso: '⚠️',
  };

  const coloresPorTipo = {
    info: 'bg-blue-100 text-blue-800',
    advertencia: 'bg-amber-100 text-amber-800',
    error: 'bg-red-100 text-red-800',
    exito: 'bg-green-100 text-green-800',
    peligroso: 'bg-red-100 text-red-800',
  };

  const colorBotonPorTipo = {
    info: 'bg-blue-600 hover:bg-blue-700',
    advertencia: 'bg-amber-600 hover:bg-amber-700',
    error: 'bg-red-600 hover:bg-red-700',
    exito: 'bg-green-600 hover:bg-green-700',
    peligroso: 'bg-red-600 hover:bg-red-700',
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4">
        <div className={`p-6 ${coloresPorTipo[tipo]} text-center`}>
          <div className="text-5xl mb-2">{iconosPorTipo[tipo]}</div>
          <h2 className="text-xl font-bold">{titulo}</h2>
        </div>
        
        <div className="p-6">
          <p className="text-gray-700 mb-6">{mensaje}</p>
          {children}
          
          <div className="flex gap-3">
            <button
              onClick={onCancelar}
              disabled={cargando}
              className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 disabled:opacity-50 transition"
            >
              {textCancel}
            </button>
            <button
              onClick={onConfirmar}
              disabled={cargando}
              className={`flex-1 px-4 py-2 ${colorBotonPorTipo[tipo]} text-white rounded-lg disabled:opacity-50 transition flex items-center justify-center gap-2`}
            >
              {cargando && <span className="animate-spin">⏳</span>}
              {textConfirm}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
