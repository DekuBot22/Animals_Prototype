// Feature M3-012
import Decimal from 'decimal.js';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { consultarCaja, medios } from '../../api/caja';
import { ErrorApi, mensajeDe } from '../../api/http';
import {
  devolverPago,
  facturaParaCobro,
  registrarPago,
  type EntradaPago,
  type Medio,
  type Movimiento,
} from '../../api/pagos';
import { useAuth } from '../../auth/AuthContext';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { esDecimalValido, formatearImporte as dinero } from '../../lib/importes';
import { RUTA_CAJA } from '../../lib/roles';
import { usarCarga } from '../facturas/usarCarga';

const estados: Record<string, string> = {
  PENDIENTE: 'Pendiente',
  PARCIAL: 'Parcial',
  PAGADA: 'Pagada',
};
function Formulario({ saldo, pagar }: { saldo: string; pagar: (p: EntradaPago) => void }) {
  const [medio, setMedio] = useState<Medio>('EFECTIVO');
  const [valor, setValor] = useState(saldo);
  const [recibido, setRecibido] = useState('');
  const [referencia, setReferencia] = useState('');
  const [error, setError] = useState('');
  const efectivo = medio === 'EFECTIVO';
  const valido = esDecimalValido(valor) && new Decimal(valor.trim()).gt('0');
  const cambio =
    efectivo && valido && esDecimalValido(recibido)
      ? new Decimal(recibido.trim()).minus(valor.trim())
      : null;
  function enviar(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!valido) return setError('Ingrese un valor positivo con máximo dos decimales.');
    if (efectivo) {
      if (!cambio) return setError('Ingrese el efectivo recibido con máximo dos decimales.');
      if (cambio.isNegative())
        return setError('El efectivo recibido es menor que el valor del pago.');
      pagar({ medio, valor: valor.trim(), recibido: recibido.trim() });
    } else {
      if (!referencia.trim())
        return setError('Los pagos con tarjeta o transferencia necesitan referencia.');
      pagar({ medio, valor: valor.trim(), referencia: referencia.trim() });
    }
  }
  return (
    <Card>
      <form onSubmit={enviar} className={styles.formulario}>
        <h2 className={styles.subtitulo}>Registrar pago</h2>
        <div className={styles.rejilla}>
          <Campo etiqueta="Medio de pago">
            {(props) => (
              <select
                {...props}
                className="control"
                value={medio}
                onChange={(e) => {
                  setMedio(e.target.value as Medio);
                  setError('');
                }}
              >
                {Object.entries(medios).map(([clave, texto]) => (
                  <option key={clave} value={clave}>
                    {texto}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Valor">
            {(props) => (
              <input
                {...props}
                className="control"
                inputMode="decimal"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
              />
            )}
          </Campo>
          {efectivo ? (
            <>
              <Campo etiqueta="Efectivo recibido">
                {(props) => (
                  <input
                    {...props}
                    className="control"
                    inputMode="decimal"
                    value={recibido}
                    onChange={(e) => setRecibido(e.target.value)}
                  />
                )}
              </Campo>
            </>
          ) : (
            <Campo etiqueta="Referencia">
              {(props) => (
                <input
                  {...props}
                  className="control"
                  maxLength={100}
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                />
              )}
            </Campo>
          )}
        </div>
        {efectivo && (
          <p aria-live="polite">
            Cambio previsto {cambio && !cambio.isNegative() ? dinero(cambio.toFixed(2)) : '—'}
          </p>
        )}
        {error && <Notice variant="danger" title={error} />}
        <div>
          <Button type="submit">Registrar pago</Button>
        </div>
      </form>
    </Card>
  );
}

function VentanaDevolucion({
  pago,
  ocupado,
  cerrar,
  confirmar,
}: {
  pago: Movimiento;
  ocupado: boolean;
  cerrar: () => void;
  confirmar: (motivo: string) => void;
}) {
  const [motivo, setMotivo] = useState('');
  const largo = [...motivo.trim()].length;
  return (
    <Modal
      titulo="Devolver pago"
      descripcion={medios[pago.medio] + ' · ' + dinero(pago.valor)}
      onCerrar={ocupado ? undefined : cerrar}
      acciones={
        <>
          <Button variant="secondary" disabled={ocupado} onClick={cerrar}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            disabled={ocupado || largo < 10 || largo > 500}
            onClick={() => confirmar(motivo.trim())}
          >
            Confirmar devolución
          </Button>
        </>
      }
    >
      <Campo etiqueta="Motivo" ayuda="Escriba de 10 a 500 caracteres.">
        {(props) => (
          <textarea
            {...props}
            className="control"
            rows={4}
            disabled={ocupado}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        )}
      </Campo>
    </Modal>
  );
}

function Cobro({ id, sedeId }: { id: string; sedeId: string }) {
  const { sesion } = useAuth();
  const factura = usarCarga(() => facturaParaCobro(id), [id]);
  const caja = usarCarga(consultarCaja, []);
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [seleccion, setSeleccion] = useState<Movimiento | null>(null);
  const [cerrada, setCerrada] = useState(false);
  async function enviar(accion: () => Promise<string>) {
    if (ocupado) return;
    setOcupado(true);
    setError('');
    setAviso('');
    try {
      setAviso(await accion());
      factura.recargar();
    } catch (fallo) {
      setError(mensajeDe(fallo));
      if (fallo instanceof ErrorApi) {
        if (fallo.codigoError === 'CAJA_NO_ABIERTA') setCerrada(true);
        if (
          fallo.esConflictoDeVersion ||
          ['PAGO_EXCEDE_SALDO', 'PAGO_YA_DEVUELTO', 'FACTURA_ANULADA'].includes(fallo.codigoError)
        )
          factura.recargar();
      }
    } finally {
      setSeleccion(null);
      setOcupado(false);
    }
  }
  function pagar(entrada: EntradaPago) {
    void enviar(async () => {
      const r = await registrarPago(id, sedeId, entrada);
      return (
        'Pago registrado. ' +
        (r.cambio === null ? '' : 'Cambio ' + dinero(r.cambio) + '. ') +
        'Nuevo saldo ' +
        dinero(r.saldo) +
        '.'
      );
    });
  }
  const f = factura.datos;
  const sinCaja = cerrada || caja.datos?.sesion?.sedeId !== sedeId;
  const cargaFallida = factura.error || caja.error;
  return (
    <>
      {aviso && <Notice variant="success" title={aviso} />}
      {error && <Notice variant="danger" title={error} />}
      {cargaFallida ? (
        <ErrorDeCarga
          mensaje={cargaFallida}
          onReintentar={() => {
            factura.recargar();
            caja.recargar();
          }}
        />
      ) : !f || !caja.datos ? (
        <Cargando />
      ) : (
        <>
          <Card className={styles.formulario}>
            <h2 className={styles.subtitulo}>Factura {f.numero}</h2>
            <dl className={styles.datos}>
              <dt>Total</dt>
              <dd>{dinero(f.total)}</dd>
              <dt>Saldo</dt>
              <dd>{dinero(f.saldo)}</dd>
              <dt>Estado de pago</dt>
              <dd>{estados[f.estadoPago]}</dd>
            </dl>
            {f.estado === 'ANULADA' ? (
              <Notice variant="warning" title="La factura está anulada." />
            ) : (
              f.estadoPago === 'PAGADA' && <Notice variant="success" title="Factura pagada." />
            )}
          </Card>
          {sinCaja && (
            <Notice variant="warning" title="No tiene una caja abierta en esta sede.">
              <Link to={RUTA_CAJA}>Ir a Mi caja</Link>
            </Notice>
          )}
          <fieldset disabled={ocupado} className={styles.grupo}>
            {!sinCaja && f.estado === 'EMITIDA' && new Decimal(f.saldo).gt('0') && (
              <Formulario saldo={f.saldo} pagar={pagar} />
            )}
            <Card className={styles.formulario}>
              <h2 className={styles.subtitulo}>Pagos y devoluciones</h2>
              {!f.pagos.length ? (
                <p>Aún no hay pagos ni devoluciones.</p>
              ) : (
                <div className={tabla.envoltura}>
                  <table className={tabla.tabla} aria-label="Pagos y devoluciones">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Movimiento</th>
                        <th>Medio</th>
                        <th>Valor</th>
                        <th>Referencia o motivo</th>
                        <th>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {f.pagos.map((p) => (
                        <tr key={p.pagoId}>
                          <td>{formatearFechaHora(p.registradoEn, sesion?.zonaHoraria)}</td>
                          <td>{p.tipo === 'PAGO' ? 'Pago' : 'Devolución'}</td>
                          <td>{medios[p.medio]}</td>
                          <td>{dinero(p.valor)}</td>
                          <td>{p.referencia ?? p.motivo ?? '—'}</td>
                          <td>
                            {p.devuelto ? (
                              'Devuelto'
                            ) : p.tipo === 'PAGO' && !sinCaja ? (
                              <Button variant="secondary" onClick={() => setSeleccion(p)}>
                                Devolver
                              </Button>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </fieldset>
          {seleccion && (
            <VentanaDevolucion
              pago={seleccion}
              ocupado={ocupado}
              cerrar={() => setSeleccion(null)}
              confirmar={(motivo) =>
                void enviar(async () => {
                  const r = await devolverPago(seleccion.pagoId, sedeId, motivo);
                  return 'Devolución registrada. Nuevo saldo ' + dinero(r.saldo) + '.';
                })
              }
            />
          )}
        </>
      )}
    </>
  );
}

export function RegistrarPagoPage() {
  const { id } = useParams();
  const sedeId = useSedeActiva();
  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Cobrar factura</h1>
      {id && sedeId ? (
        <Cobro key={id + ':' + sedeId} id={id} sedeId={sedeId} />
      ) : (
        <Notice variant="warning" title="Seleccione una sede para cobrar." />
      )}
    </div>
  );
}
