// Feature M0-001
import { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Notice } from '../../components/ui/Notice';
import { CambiarContrasenaForm } from './CambiarContrasenaForm';
import styles from './IniciarSesionPage.module.css';

// Cambio voluntario de contraseña desde el menú del usuario (US4).
export function CambiarContrasenaPage() {
  const [cambiada, setCambiada] = useState(false);
  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Cambiar contraseña</h1>
      <Card className={styles.tarjetaAncha}>
        {cambiada && (
          <Notice
            variant="success"
            title="Contraseña actualizada"
            description="La contraseña nueva ya está vigente. La anterior dejó de servir."
          />
        )}
        <CambiarContrasenaForm key={String(cambiada)} onCambiada={() => setCambiada(true)} />
      </Card>
    </div>
  );
}
