// Feature M0-001
import { ReactNode, useId } from 'react';
import styles from './Campo.module.css';

interface PropsDelControl {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

interface CampoProps {
  etiqueta: string;
  error?: string;
  ayuda?: string;
  obligatorio?: boolean;
  children(props: PropsDelControl): ReactNode;
}

// Etiqueta visible + control + ayuda + error enlazados por id (accesible por lectores de pantalla).
export function Campo({ etiqueta, error, ayuda, obligatorio, children }: CampoProps) {
  const id = useId();
  const idTexto = `${id}-texto`;
  const describedBy = error || ayuda ? idTexto : undefined;
  return (
    <div className={styles.campo}>
      <label className={styles.etiqueta} htmlFor={id}>
        {etiqueta}
        {obligatorio && (
          <span className={styles.obligatorio} aria-hidden="true">
            {' '}
            *
          </span>
        )}
      </label>
      {children({
        id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
      })}
      {error ? (
        <p id={idTexto} className={styles.error}>
          {error}
        </p>
      ) : ayuda ? (
        <p id={idTexto} className={styles.ayuda}>
          {ayuda}
        </p>
      ) : null}
    </div>
  );
}
