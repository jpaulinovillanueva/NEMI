#!/usr/bin/env python3
"""
Quick fix for broken useCallback patterns in React components.
Reverts to simple async functions without memoization.
"""

import os
import re

files_to_fix = [
    "src/components/chofer/CalificarPasajero.tsx",
    "src/components/chofer/CerrarTurno.tsx",
    "src/components/chofer/Dashboard.tsx",
    "src/components/chofer/HistorialChofer.tsx",
    "src/components/chofer/SolicitudesDisponibles.tsx",
    "src/components/chofer/TurnoChofer.tsx",
    "src/components/comercio/Dashboard.tsx",
    "src/components/comercio/GestionProductos.tsx",
    "src/components/comercio/PedidoDetalle.tsx",
    "src/components/comercio/PedidosRecibidos.tsx",
    "src/components/pasajero/CompartirViaje.tsx",
    "src/components/pasajero/Dashboard.tsx",
    "src/components/pasajero/MisViajes.tsx",
    "src/components/pasajero/SOS.tsx",
    "src/components/repartidor/AsignacionesReparto.tsx",
    "src/components/repartidor/MisRelaciones.tsx",
    "src/components/soporte/AnalizadorCancelaciones.tsx",
    "src/components/soporte/Dashboard.tsx",
    "src/components/soporte/IncidenciaDetalle.tsx",
]

base_path = "C:/Users/jpaul/OneDrive/Documentos/NEMI/nemi-app"

def fix_file(filepath):
    full_path = os.path.join(base_path, filepath)
    
    if not os.path.exists(full_path):
        print(f"❌ Not found: {filepath}")
        return False
    
    try:
        with open(full_path, 'r', encoding='utf-8') as f:
            content = f.read()
        
        # Remove useCallback and useMemo from imports if they exist
        content = re.sub(
            r'import React, \{ ([^}]+) \} from [\'"]react[\'"];',
            lambda m: f"import React, {{ {', '.join(h for h in re.split(r',\s*', m.group(1)) if h not in ('useCallback', 'useMemo'))} }} from 'react';",
            content
        )
        
        # Remove useCallback wrappers but keep the function body
        # Pattern: const funcName = useCallback(async () => { ... }, [deps]);
        # Replace with: const funcName = async () => { ... };
        content = re.sub(
            r'const (\w+) = useCallback\(async \(\) => \{(.*?)\}, \[([^\]]*)\]\);',
            r'const \1 = async () => {\2};',
            content,
            flags=re.DOTALL
        )
        
        # Also handle non-async versions
        content = re.sub(
            r'const (\w+) = useCallback\(\(\) => \{(.*?)\}, \[([^\]]*)\]\);',
            r'const \1 = () => {\2};',
            content,
            flags=re.DOTALL
        )
        
        # Write back
        with open(full_path, 'w', encoding='utf-8') as f:
            f.write(content)
        
        print(f"✅ Fixed: {filepath}")
        return True
    
    except Exception as e:
        print(f"❌ Error in {filepath}: {str(e)}")
        return False

if __name__ == "__main__":
    print("Fixing broken useCallback patterns...")
    print(f"Base path: {base_path}\n")
    
    success_count = 0
    for filepath in files_to_fix:
        if fix_file(filepath):
            success_count += 1
    
    print(f"\n✅ Fixed {success_count}/{len(files_to_fix)} files")
