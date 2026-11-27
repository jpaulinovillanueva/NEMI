import React from 'react';
import { useNavigate } from 'react-router-dom';

interface NavBarProps {
  titulo?: string;
  mostrarRetorno?: boolean;
}

export const NavBar: React.FC<NavBarProps> = ({ titulo, mostrarRetorno = true }) => {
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
          onClick={handlePerfil}
          className="text-2xl hover:scale-110 transition"
        >
          👤
        </button>
      </div>
    </nav>
  );
};
