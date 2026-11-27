// Feature M0-001
import styles from './Pill.module.css';

export type PillVariant = 'success' | 'neutral' | 'warning' | 'info';

export function Pill({ label, variant = 'neutral' }: { label: string; variant?: PillVariant }) {
  return <span className={`${styles.pill} ${styles[variant]}`}>{label}</span>;
}
