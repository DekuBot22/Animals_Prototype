// Feature M0-001
// Estados de carga, vacío y error que comparten todas las pantallas.
import { ReactNode } from 'react';
import { Button } from './Button';
import { Notice } from './Notice';
import styles from './Estados.module.css';

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <p className={styles.cargando} role="status">
      {texto}
    </p>
  );
}

export function Vacio({
  titulo,
  descripcion,
  accion,
}: {
  titulo: string;
  descripcion?: string;
  accion?: ReactNode;
}) {
  return (
    <div className={styles.vacio}>
      <p className={styles.vacioTitulo}>{titulo}</p>
      {descripcion && <p className={styles.vacioDescripcion}>{descripcion}</p>}
      {accion}
    </div>
  );
}

export function ErrorDeCarga({
  titulo = 'No se pudieron cargar los datos',
  mensaje,
  onReintentar,
}: {
  titulo?: string;
  mensaje: string;
  onReintentar?(): void;
}) {
  return (
    <Notice variant="danger" title={titulo} description={mensaje}>
      {onReintentar && (
        <div className={styles.reintentar}>
          <Button variant="secondary" onClick={onReintentar}>
            Reintentar
          </Button>
        </div>
      )}
    </Notice>
  );
}
