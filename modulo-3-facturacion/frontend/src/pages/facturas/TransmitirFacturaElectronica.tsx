// Feature M3-013
import { obtenerTransmision } from '../../api/transmisiones';
import { useAuth } from '../../auth/AuthContext';
import { Cargando, ErrorDeCarga } from '../../components/ui/Estados';
import { Pill } from '../../components/ui/Pill';
import styles from '../../components/ui/Pantalla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { ETIQUETA_ESTADO, VARIANTE_ESTADO } from './estadosTransmision';
import { usarCarga } from './usarCarga';

// Estado de la factura ante la DIAN. No aparece cuando la factura no tiene transmisión.
export function TransmitirFacturaElectronica({
  facturaId,
  estadoDian,
}: {
  facturaId: string;
  estadoDian: string;
}) {
  if (estadoDian === 'NO_APLICA') return null;
  return <Detalle facturaId={facturaId} />;
}

function Detalle({ facturaId }: { facturaId: string }) {
  const { sesion } = useAuth();
  const { datos, error, recargar } = usarCarga(() => obtenerTransmision(facturaId), [facturaId]);
  if (error)
    return (
      <ErrorDeCarga
        titulo="No se pudo consultar la transmisión electrónica"
        mensaje={error}
        onReintentar={recargar}
      />
    );
  if (!datos) return <Cargando texto="Consultando la transmisión electrónica…" />;
  if (datos.estado === 'NO_APLICA') return null;
  return (
    <section className={styles.pagina} aria-label="Transmisión electrónica">
      <h3 className={styles.subtitulo}>Transmisión electrónica</h3>
      <p>
        <Pill
          label={ETIQUETA_ESTADO[datos.estado] ?? datos.estado}
          variant={VARIANTE_ESTADO[datos.estado] ?? 'neutral'}
        />
      </p>
      <dl>
        <dt>Código CUFE</dt>
        <dd style={{ overflowWrap: 'anywhere' }}>{datos.cufe}</dd>
        <dt>Reintentos programados</dt>
        <dd>{datos.intentos}</dd>
        {datos.proximoIntentoEn && (
          <>
            <dt>Próximo envío</dt>
            <dd>{formatearFechaHora(datos.proximoIntentoEn, sesion?.zonaHoraria)}</dd>
          </>
        )}
        {datos.mensajes.length > 0 && (
          <>
            <dt>Mensajes del proveedor</dt>
            <dd>
              <ul>
                {datos.mensajes.map((mensaje, i) => (
                  // Los mensajes se pueden repetir: el texto solo no sirve de clave.
                  <li key={i + ':' + mensaje}>{mensaje}</li>
                ))}
              </ul>
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}
