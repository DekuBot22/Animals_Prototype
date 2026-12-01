// Feature M0-005
import type { SedePlataforma } from '../../api/plataforma';
import styles from './AppLayout.module.css';

interface Props {
  sedes: SedePlataforma[];
  sedeId: string | null;
  alElegir(sedeId: string): void;
}

// Barra de sede: con una sola sede la muestra; con varias deja elegir la activa.
export function SedeActiva({ sedes, sedeId, alElegir }: Props) {
  if (sedes.length === 0 || !sedeId) return null;
  const actual = sedes.find((s) => s.sedeId === sedeId) ?? sedes[0];
  return (
    <div className={styles.sede}>
      {sedes.length === 1 ? (
        <>
          <p className={styles.sedeEtiqueta}>Sede activa</p>
          <p className={styles.sedeNombre}>{actual.nombre}</p>
        </>
      ) : (
        <label className={styles.sedeEtiqueta}>
          Sede activa
          <select
            className={styles.sedeSelect}
            value={actual.sedeId}
            onChange={(e) => alElegir(e.target.value)}
          >
            {sedes.map((s) => (
              <option key={s.sedeId} value={s.sedeId}>
                {s.nombre}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
