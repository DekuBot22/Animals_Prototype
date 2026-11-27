// Feature M0-001
import { Button } from './Button';
import styles from './Paginacion.module.css';

interface PaginacionProps {
  pagina: number;
  tamanoPagina: number;
  total: number;
  onCambiar(pagina: number): void;
}

export function Paginacion({ pagina, tamanoPagina, total, onCambiar }: PaginacionProps) {
  const paginas = Math.max(1, Math.ceil(total / tamanoPagina));
  return (
    <nav className={styles.paginacion} aria-label="Paginación">
      <p className={styles.texto}>
        Página {pagina} de {paginas} · {total} {total === 1 ? 'registro' : 'registros'}
      </p>
      <div className={styles.botones}>
        <Button variant="secondary" disabled={pagina <= 1} onClick={() => onCambiar(pagina - 1)}>
          Anterior
        </Button>
        <Button
          variant="secondary"
          disabled={pagina >= paginas}
          onClick={() => onCambiar(pagina + 1)}
        >
          Siguiente
        </Button>
      </div>
    </nav>
  );
}
