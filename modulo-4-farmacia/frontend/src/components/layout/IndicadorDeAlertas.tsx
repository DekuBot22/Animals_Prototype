// Feature M4-011
// Indicador del menú «Alertas»: el total de alertas de la sede activa (FR-002). Se vuelve a pedir al
// cambiar la sede, al cambiar de pantalla y cuando la pantalla de alertas avisa que algo cambió; una
// respuesta que llega tarde, de una sede que ya no es la activa, no pisa a la actual. Si el resumen no
// responde, no muestra nada (el menú sigue funcionando).
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { resumenDeAlertas, suscribirCambioDeAlertas, totalDeAlertas } from '../../api/alertas';
import { useSedeActiva } from '../../auth/sedeActiva';
import styles from './AppLayout.module.css';

export function IndicadorDeAlertas() {
  const sedeId = useSedeActiva();
  const { pathname } = useLocation();
  const [total, setTotal] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  const ultima = useRef(0);

  useEffect(() => suscribirCambioDeAlertas(() => setVersion((v) => v + 1)), []);

  // Al cambiar de sede se borra el número de la anterior.
  useEffect(() => {
    setTotal(null);
  }, [sedeId]);

  useEffect(() => {
    if (!sedeId) return;
    const numero = ++ultima.current;
    resumenDeAlertas()
      .then((resumen) => {
        if (numero === ultima.current) setTotal(totalDeAlertas(resumen));
      })
      .catch(() => {
        if (numero === ultima.current) setTotal(null);
      });
    return () => {
      ultima.current += 1;
    };
  }, [sedeId, pathname, version]);

  if (!total) return null;
  return (
    <span className={styles.indicador} aria-label={`${total} alertas`}>
      {total > 99 ? '99+' : total}
    </span>
  );
}
