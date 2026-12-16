// Feature M3-010
import { useCallback, useEffect, useState } from 'react';
import { mensajeDe } from '../../api/http';

// Carga un dato al montar y cada vez que cambian las dependencias; `recargar` lo pide de nuevo.
export function usarCarga<T>(cargar: () => Promise<T>, dependencias: unknown[]) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cargarEstable = useCallback(cargar, dependencias);
  useEffect(() => {
    let vigente = true;
    setError('');
    cargarEstable().then(
      (resultado) => {
        if (vigente) setDatos(resultado);
      },
      (fallo) => {
        if (vigente) setError(mensajeDe(fallo));
      },
    );
    return () => {
      vigente = false;
    };
  }, [cargarEstable, intento]);
  const recargar = useCallback(() => {
    setDatos(null);
    setError('');
    setIntento((i) => i + 1);
  }, []);
  return { datos, error, recargar };
}
