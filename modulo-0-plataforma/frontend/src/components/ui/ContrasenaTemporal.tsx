// Feature M0-002
// Muestra la contraseña temporal UNA sola vez (M0-002 NFR-002, M0-004 FR-006). Vive solo en el
// estado del componente: no se guarda en el navegador ni se vuelve a pedir al servidor.
import { useState } from 'react';
import { Button } from './Button';
import { Notice } from './Notice';
import styles from './ContrasenaTemporal.module.css';

interface Props {
  titulo: string;
  correo?: string;
  contrasena: string;
}

export function ContrasenaTemporal({ titulo, correo, contrasena }: Props) {
  const [copiada, setCopiada] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(contrasena);
      setCopiada(true);
    } catch {
      setCopiada(false);
    }
  }

  return (
    <Notice
      variant="warning"
      title={titulo}
      description="Se muestra una sola vez y no se puede volver a consultar. Entréguela a la persona por un medio seguro: deberá cambiarla al iniciar sesión."
    >
      {correo && <p className={styles.correo}>Usuario: {correo}</p>}
      <div className={styles.fila}>
        <code className={styles.codigo} aria-label="Contraseña temporal">
          {contrasena}
        </code>
        <Button variant="secondary" onClick={copiar}>
          {copiada ? 'Copiada' : 'Copiar'}
        </Button>
      </div>
    </Notice>
  );
}
