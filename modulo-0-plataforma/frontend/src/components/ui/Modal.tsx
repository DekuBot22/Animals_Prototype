// Feature M0-001
import { ReactNode, useEffect, useId, useRef } from 'react';
import styles from './Modal.module.css';

interface ModalProps {
  titulo: string;
  descripcion?: string;
  acciones?: ReactNode;
  children?: ReactNode;
  ancho?: 'normal' | 'ancho';
  onCerrar?(): void;
}

const CONTROLES =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]';

// Diálogo modal accesible: foco atrapado, Escape cierra y el foco vuelve a donde estaba.
export function Modal({
  titulo,
  descripcion,
  acciones,
  children,
  ancho = 'normal',
  onCerrar,
}: ModalProps) {
  const idTitulo = useId();
  const idDescripcion = useId();
  const dialogo = useRef<HTMLDivElement>(null);
  const cerrarRef = useRef(onCerrar);
  cerrarRef.current = onCerrar;

  useEffect(() => {
    const previo = document.activeElement;
    const nodo = dialogo.current;
    const inicial =
      nodo?.querySelector<HTMLElement>('[data-autofocus]') ??
      nodo?.querySelector<HTMLElement>(
        'input:not(:disabled), select:not(:disabled), textarea:not(:disabled)',
      ) ??
      nodo?.querySelector<HTMLElement>('button:not(:disabled)');
    inicial?.focus();

    function alTeclear(evento: KeyboardEvent) {
      if (evento.key === 'Escape' && cerrarRef.current) {
        evento.preventDefault();
        cerrarRef.current();
        return;
      }
      if (evento.key !== 'Tab' || !nodo) return;
      const controles = Array.from(nodo.querySelectorAll<HTMLElement>(CONTROLES));
      const primero = controles[0];
      const ultimo = controles[controles.length - 1];
      if (!primero) {
        evento.preventDefault();
        nodo.focus();
        return;
      }
      const dentro = nodo.contains(document.activeElement);
      if (evento.shiftKey && (document.activeElement === primero || !dentro)) {
        evento.preventDefault();
        ultimo.focus();
      } else if (!evento.shiftKey && (document.activeElement === ultimo || !dentro)) {
        evento.preventDefault();
        primero.focus();
      }
    }
    document.addEventListener('keydown', alTeclear);
    return () => {
      document.removeEventListener('keydown', alTeclear);
      if (previo instanceof HTMLElement && previo.isConnected) previo.focus();
    };
  }, []);

  return (
    <div className={styles.fondo}>
      <div
        ref={dialogo}
        className={`${styles.modal} ${ancho === 'ancho' ? styles.ancho : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        aria-describedby={descripcion ? idDescripcion : undefined}
        tabIndex={-1}
      >
        <h2 id={idTitulo} className={styles.titulo}>
          {titulo}
        </h2>
        {descripcion && (
          <p id={idDescripcion} className={styles.descripcion}>
            {descripcion}
          </p>
        )}
        {children}
        {acciones && <div className={styles.acciones}>{acciones}</div>}
      </div>
    </div>
  );
}
