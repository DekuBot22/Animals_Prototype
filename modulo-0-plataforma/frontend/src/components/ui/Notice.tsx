// Feature M0-001
import { ReactNode } from 'react';
import styles from './Notice.module.css';

export type NoticeVariant = 'info' | 'success' | 'warning' | 'danger';

interface NoticeProps {
  variant: NoticeVariant;
  title: string;
  description?: string;
  children?: ReactNode;
}

// Aviso con franja de color; los errores se anuncian a lectores de pantalla (role="alert").
export function Notice({ variant, title, description, children }: NoticeProps) {
  return (
    <div
      className={`${styles.notice} ${styles[variant]}`}
      role={variant === 'danger' ? 'alert' : 'status'}
    >
      <p className={styles.title}>{title}</p>
      {description && <p className={styles.description}>{description}</p>}
      {children}
    </div>
  );
}
