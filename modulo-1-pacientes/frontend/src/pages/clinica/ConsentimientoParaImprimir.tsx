// Feature M1-012
// Hoja del consentimiento firmado para imprimir (`/consentimientos/:consentimientoId/imprimir`, FR-004):
// mascota, tutor, el texto aceptado, quién firmó (y su relación con el tutor), la firma y la hora.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  consentimientoParaImprimir,
  type ConsentimientoParaImprimirApi,
} from '../../api/atenciones';
import { mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Cargando, ErrorDeCarga } from '../../components/ui/Estados';
import pantalla from '../../components/ui/Pantalla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import styles from './RegistrarAtencionClinica.module.css';
import { ETIQUETA_DE_CONSENTIMIENTO } from './plantillasDeConsentimiento';

export function ConsentimientoParaImprimirPage() {
  const { consentimientoId = '' } = useParams();
  const { sesion } = useAuth();
  const navegar = useNavigate();
  const [c, setC] = useState<ConsentimientoParaImprimirApi | null>(null);
  const [errorDeCarga, setErrorDeCarga] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setErrorDeCarga(null);
    try {
      setC(await consentimientoParaImprimir(consentimientoId));
    } catch (causa) {
      setErrorDeCarga(mensajeDe(causa));
    }
  }, [consentimientoId]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (errorDeCarga) return <ErrorDeCarga mensaje={errorDeCarga} onReintentar={cargar} />;
  if (!c) return <Cargando />;

  return (
    <div className={pantalla.pagina}>
      <h1 className={pantalla.titulo}>
        Consentimiento informado: {ETIQUETA_DE_CONSENTIMIENTO[c.tipo]}
      </h1>
      <p>
        Paciente: {c.mascota.nombre} (historia {c.mascota.numeroHistoria})
      </p>
      <p>
        Tutor: {c.tutor.nombre} · {c.tutor.tipoDocumento} {c.tutor.numeroDocumento}
      </p>
      <p style={{ whiteSpace: 'pre-wrap' }}>{c.texto}</p>
      <p>
        Firmó: {c.firmante.nombre} · {c.firmante.tipoDocumento} {c.firmante.numeroDocumento} ·{' '}
        {c.firmante.tipo === 'TUTOR' ? 'el tutor' : 'persona autorizada por el tutor'}
        {c.firmante.relacionConTutor ? ` (${c.firmante.relacionConTutor})` : ''}
      </p>
      <img
        alt={`Firma de ${c.firmante.nombre}`}
        src={`data:image/png;base64,${c.firmaPng}`}
        style={{ maxWidth: 300, border: '1px solid #ccc' }}
      />
      <p>Firmado el {formatearFechaHora(c.firmadoEn, sesion?.zonaHoraria)}</p>
      <p>Médico veterinario: {c.veterinario.nombre}</p>
      <div className={styles.acciones}>
        <Button variant="secondary" onClick={() => navegar(`/atenciones/${c.atencionId}`)}>
          Volver a la atención
        </Button>
        <Button onClick={() => window.print()}>Imprimir</Button>
      </div>
    </div>
  );
}
