import React from 'react';
import { useNavigate } from 'react-router-dom';

export interface AyudaContexto {
  tipo: 'viaje' | 'mandado' | 'pedido';
  id: string;
  resumen: string;
}

interface NavBarProps {
  titulo?: string;
  mostrarRetorno?: boolean;
  ayudaContexto?: AyudaContexto;
}

export const NavBar: React.FC<NavBarProps> = ({ titulo, mostrarRetorno = true, ayudaContexto }) => {
  const navigate = useNavigate();

  const handleVolver = () => {
    navigate(-1);
  };

  const handlePerfil = () => {
    navigate('/perfil');
  };

  return (
    <nav className="bg-green-900 text-white px-4 py-3 flex items-center justify-between shadow-md">
      <div className="flex items-center gap-4">
        {mostrarRetorno && (
          <button
            onClick={handleVolver}
            className="text-xl hover:bg-green-800 p-2 rounded transition"
          >
            ← Atrás
          </button>
        )}
        <h1 className="text-xl font-bold">{titulo || 'Nemi'}</h1>
      </div>

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => navigate('/ayuda', { state: ayudaContexto ? { contexto: ayudaContexto } : undefined })}
          className="rounded px-3 py-2 font-semibold hover:bg-green-800 transition"
        >
          Ayuda
        </button>
        <button
          onClick={handlePerfil}
          className="text-2xl hover:scale-110 transition"
          aria-label="Mi perfil"
        >
          👤
        </button>
      </div>
    </nav>
  );
};
