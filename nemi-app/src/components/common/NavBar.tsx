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
    <nav className="min-h-16 bg-green-900 px-3 py-2 text-white shadow-md sm:px-4">
      <div className="mx-auto flex min-h-12 max-w-7xl items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          {mostrarRetorno && (
            <button
              onClick={handleVolver}
              className="shrink-0 rounded-lg px-3 py-2 text-base font-semibold transition hover:bg-green-800"
            >
              ← Atrás
            </button>
          )}
          <span
            aria-label="Espacio provisional para el logo"
            title="Espacio provisional para el logo"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border-2 border-dashed border-amber-300 bg-white/10 text-[0.65rem] font-bold tracking-wide text-amber-100"
          >
            LOGO
          </span>
          <h1 className="truncate text-lg font-bold sm:text-xl">{titulo || 'Nemi'}</h1>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/ayuda', { state: ayudaContexto ? { contexto: ayudaContexto } : undefined })}
            className="min-h-11 rounded-lg bg-amber-700 px-3 py-2 font-bold text-white transition hover:bg-amber-800 sm:px-4"
          >
            Ayuda
          </button>
          <button
            onClick={handlePerfil}
            className="min-h-11 min-w-11 rounded-lg text-2xl transition hover:bg-green-800"
            aria-label="Mi perfil"
          >
            👤
          </button>
        </div>
      </div>
    </nav>
  );
};
