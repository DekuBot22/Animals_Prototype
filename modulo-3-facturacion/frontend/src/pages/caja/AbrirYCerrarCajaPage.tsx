// Feature M3-011
import { useState, type FormEvent } from 'react';
import {
  abrirCaja,
  cerrarCaja,
  consultarCaja,
  medios,
  type Arqueo,
  type MiCaja,
} from '../../api/caja';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { usarCarga } from '../facturas/usarCarga';
import { dinero, TotalesCaja } from './TotalesCaja';

function Turno({ caja }: { caja: MiCaja }) {
  const { sesion } = useAuth();
  return (
    <>
      {caja.deDiasAnteriores && (
        <Notice variant="warning" title="Esta caja está abierta desde un día anterior." />
      )}
      <Card className={styles.formulario}>
        <h2 className={styles.subtitulo}>Caja de {caja.cajeroNombre}</h2>
        <dl className={styles.datos}>
          <dt>Apertura</dt>
          <dd>{formatearFechaHora(caja.abiertaEn, sesion?.zonaHoraria)}</dd>
          <dt>Base inicial</dt>
          <dd>{dinero(caja.baseInicial)}</dd>
          <dt>Efectivo esperado</dt>
          <dd>{dinero(caja.efectivoEsperado)}</dd>
        </dl>
        <TotalesCaja totales={caja.totalesPorMedio} />
        <h3>Movimientos del turno</h3>
        {caja.pagos.length === 0 ? (
          <p>Aún no hay pagos ni devoluciones.</p>
        ) : (
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Movimientos del turno">
              <thead>
                <tr>
                  <th>Tipo</th>
                  <th>Medio</th>
                  <th>Valor</th>
                </tr>
              </thead>
              <tbody>
                {caja.pagos.map((p) => (
                  <tr key={p.pagoId}>
                    <td>{p.tipo === 'PAGO' ? 'Pago' : 'Devolución'}</td>
                    <td>{medios[p.medio]}</td>
                    <td>{dinero(p.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

export function AbrirYCerrarCajaPage() {
  const sedeId = useSedeActiva();
  const { datos, error, recargar } = usarCarga(consultarCaja, []);
  const [resultado, setResultado] = useState<Arqueo | null>(null);
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [importe, setImporte] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const caja = datos?.sesion;
  const sinSede = !caja && !sedeId;
  function limpiar() {
    setImporte('');
    setObservaciones('');
  }
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado || !datos || sinSede || !importe.trim()) return;
    setOcupado(true);
    setAviso('');
    try {
      if (caja) setResultado(await cerrarCaja(caja, importe.trim(), observaciones));
      else if (sedeId) {
        await abrirCaja(sedeId, importe.trim());
        recargar();
      }
      limpiar();
    } catch (fallo) {
      setAviso(mensajeDe(fallo));
      if (
        fallo instanceof ErrorApi &&
        (fallo.esConflictoDeVersion ||
          ['CAJA_YA_ABIERTA', 'SESION_CAJA_CERRADA'].includes(fallo.codigoError))
      ) {
        if (!fallo.esConflictoDeVersion) limpiar();
        recargar();
      }
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Mi caja</h1>
      {aviso && <Notice variant="danger" title={aviso} />}
      {resultado ? (
        <Card className={styles.formulario}>
          <Notice variant="success" title="Caja cerrada" />
          <h2 className={styles.subtitulo}>Resultado del arqueo</h2>
          <dl className={styles.datos}>
            <dt>Efectivo esperado</dt>
            <dd>{dinero(resultado.efectivoEsperado)}</dd>
            <dt>Efectivo contado</dt>
            <dd>{dinero(resultado.efectivoContado)}</dd>
            <dt>Diferencia</dt>
            <dd>{dinero(resultado.diferencia)}</dd>
          </dl>
          <TotalesCaja totales={resultado.totalesPorMedio} />
          <Button
            onClick={() => {
              setResultado(null);
              recargar();
            }}
          >
            Volver a mi caja
          </Button>
        </Card>
      ) : error ? (
        <ErrorDeCarga mensaje={error} onReintentar={recargar} />
      ) : !datos ? (
        <Cargando />
      ) : (
        <>
          {caja && <Turno caja={caja} />}
          <Card>
            <form className={styles.formulario} onSubmit={enviar}>
              <h2 className={styles.subtitulo}>{caja ? 'Cierre de caja' : 'Apertura de caja'}</h2>
              {sinSede && (
                <Notice variant="warning" title="Seleccione una sede para abrir la caja." />
              )}
              <Campo
                obligatorio
                etiqueta={caja ? 'Efectivo contado' : 'Base inicial'}
                ayuda="Use punto para los decimales y escriba el valor sin separadores de miles."
              >
                {(props) => (
                  <input
                    {...props}
                    required
                    inputMode="decimal"
                    className="control"
                    value={importe}
                    onChange={(e) => setImporte(e.target.value)}
                  />
                )}
              </Campo>
              {caja && (
                <Campo etiqueta="Observaciones">
                  {(props) => (
                    <textarea
                      {...props}
                      className="control"
                      value={observaciones}
                      maxLength={500}
                      onChange={(e) => setObservaciones(e.target.value)}
                    />
                  )}
                </Campo>
              )}
              <div>
                <Button type="submit" disabled={ocupado || sinSede || !importe.trim()}>
                  {caja ? 'Cerrar caja' : 'Abrir caja'}
                </Button>
              </div>
            </form>
          </Card>
        </>
      )}
    </div>
  );
}
