// Feature M3-014
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  anularFactura,
  MOTIVOS_ANULACION,
  type AnulacionRealizada,
  type MotivoAnulacion,
  type SolicitudAnulacion,
} from '../../api/anulaciones';
import { obtenerFactura, type FacturaDetalle, type TipoAdquiriente } from '../../api/facturas';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { formatearFechaHora } from '../../lib/fechas';
import { formatearImporte } from '../../lib/importes';
import { RUTA_CUENTAS } from '../../lib/roles';
import { usarCarga } from './usarCarga';

const OBSERVACION_MINIMA = 10;
const OBSERVACION_MAXIMA = 500;
const TIPOS_DOCUMENTO = ['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'];
const OPCIONES: Array<[TipoAdquiriente, string]> = [
  ['TUTOR', 'Tutor'],
  ['CONSUMIDOR_FINAL', 'Consumidor final'],
  ['OTRO', 'Otro'],
];

function pagosVigentes(factura: FacturaDetalle) {
  return (factura.pagos as Array<{ tipo: string; devuelto: boolean }>).filter(
    (p) => p.tipo === 'PAGO' && !p.devuelto,
  ).length;
}

function Resultado({ resultado }: { resultado: AnulacionRealizada }) {
  return (
    <Notice variant="success" title={`Factura anulada con la nota crédito ${resultado.numero}.`}>
      {resultado.facturaReemplazo && (
        <p>Se emitió la factura {resultado.facturaReemplazo.numero} con los mismos cargos.</p>
      )}
      <Link to={RUTA_CUENTAS}>Volver a las facturas</Link>
    </Notice>
  );
}

function Formulario({
  factura,
  sedeId,
  alConflicto,
}: {
  factura: FacturaDetalle;
  sedeId: string;
  alConflicto(mensaje: string): void;
}) {
  const ventaDeMostrador = factura.origen === 'VENTA_MOSTRADOR';
  const [motivo, setMotivo] = useState<MotivoAnulacion>('ERROR_EN_COBRO');
  const [observacion, setObservacion] = useState('');
  const [liberar, setLiberar] = useState(!ventaDeMostrador);
  const [refacturar, setRefacturar] = useState(false);
  const [tipo, setTipo] = useState<TipoAdquiriente>('TUTOR');
  const [otro, setOtro] = useState({
    tipoDocumento: 'NIT',
    numeroDocumento: '',
    nombre: '',
    email: '',
    direccion: '',
    ciudad: '',
  });
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState<unknown>(null);
  const [resultado, setResultado] = useState<AnulacionRealizada | null>(null);
  const vigentes = pagosVigentes(factura);
  const campos = fallo instanceof ErrorApi ? erroresPorCampo(fallo) : {};
  const largo = [...observacion.trim()].length;
  const observacionValida = largo >= OBSERVACION_MINIMA && largo <= OBSERVACION_MAXIMA;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado || !observacionValida || vigentes > 0) return;
    setOcupado(true);
    setFallo(null);
    const solicitud: SolicitudAnulacion = {
      motivo,
      observacion: observacion.trim(),
      liberarCargos: ventaDeMostrador ? false : liberar,
      version: factura.version,
      ...(refacturar && !ventaDeMostrador
        ? {
            refacturar: {
              adquiriente:
                tipo === 'OTRO'
                  ? {
                      tipo,
                      tipoDocumento: otro.tipoDocumento,
                      numeroDocumento: otro.numeroDocumento.trim(),
                      nombre: otro.nombre.trim(),
                      ...(otro.email.trim() && { email: otro.email.trim() }),
                      ...(otro.direccion.trim() && { direccion: otro.direccion.trim() }),
                      ...(otro.ciudad.trim() && { ciudad: otro.ciudad.trim() }),
                    }
                  : { tipo },
            },
          }
        : {}),
    };
    try {
      setResultado(await anularFactura(factura.facturaId, sedeId, solicitud));
    } catch (error) {
      // Otra persona cambió la factura: se vuelve a leer para ver su estado actual.
      if (error instanceof ErrorApi && error.esConflictoDeVersion) alConflicto(mensajeDe(error));
      else setFallo(error);
    } finally {
      setOcupado(false);
    }
  }

  if (resultado) return <Resultado resultado={resultado} />;
  return (
    <Card>
      <form onSubmit={(e) => void enviar(e)} className={styles.formulario}>
        <h2 className={styles.subtitulo}>Anular la factura {factura.numero}</h2>
        {vigentes > 0 && (
          <Notice
            variant="warning"
            title="La factura tiene pagos vigentes; regístrelos como devueltos antes de anularla."
          >
            <Link to={'/caja/facturas/' + factura.facturaId + '/pago'}>Ir a los pagos</Link>
          </Notice>
        )}
        {ventaDeMostrador && (
          <Notice
            variant="info"
            title="Es una venta de mostrador: sus cargos quedan descartados y no se refactura. Los productos no vuelven solos al inventario."
          />
        )}
        {fallo ? <Notice variant="danger" title={mensajeDe(fallo)} /> : null}
        <div className={styles.rejilla}>
          <Campo etiqueta="Motivo" obligatorio error={campos['motivo']}>
            {(props) => (
              <select
                {...props}
                className="control"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value as MotivoAnulacion)}
              >
                {Object.entries(MOTIVOS_ANULACION).map(([clave, texto]) => (
                  <option key={clave} value={clave}>
                    {texto}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo
            etiqueta="Observación"
            obligatorio
            ayuda={`Escriba de ${OBSERVACION_MINIMA} a ${OBSERVACION_MAXIMA} caracteres.`}
            error={campos['observacion']}
          >
            {(props) => (
              <textarea
                {...props}
                className="control"
                rows={3}
                value={observacion}
                onChange={(e) => setObservacion(e.target.value)}
              />
            )}
          </Campo>
        </div>
        <label>
          <input
            type="checkbox"
            checked={ventaDeMostrador ? false : liberar}
            disabled={ventaDeMostrador}
            onChange={(e) => {
              setLiberar(e.target.checked);
              if (!e.target.checked) setRefacturar(false);
            }}
          />{' '}
          Liberar los cargos para facturarlos de nuevo
        </label>
        {!ventaDeMostrador && (
          <label>
            <input
              type="checkbox"
              checked={refacturar}
              disabled={!liberar}
              onChange={(e) => setRefacturar(e.target.checked)}
            />{' '}
            Refacturar los mismos cargos
          </label>
        )}
        {refacturar && !ventaDeMostrador && (
          <>
            <fieldset className={styles.grupo}>
              <legend>Quién recibe la factura nueva</legend>
              {OPCIONES.map(([valor, etiqueta]) => (
                <label key={valor}>
                  <input
                    type="radio"
                    name="adquiriente"
                    checked={tipo === valor}
                    onChange={() => setTipo(valor)}
                  />{' '}
                  {etiqueta}
                </label>
              ))}
            </fieldset>
            {tipo === 'OTRO' && (
              <div className={styles.rejilla}>
                <Campo
                  etiqueta="Tipo de documento"
                  obligatorio
                  error={campos['refacturar.adquiriente.tipoDocumento']}
                >
                  {(props) => (
                    <select
                      {...props}
                      className="control"
                      value={otro.tipoDocumento}
                      onChange={(e) => setOtro({ ...otro, tipoDocumento: e.target.value })}
                    >
                      {TIPOS_DOCUMENTO.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  )}
                </Campo>
                {(
                  [
                    ['numeroDocumento', 'Número de documento', true],
                    ['nombre', 'Nombre o razón social', true],
                    ['email', 'Correo', false],
                    ['direccion', 'Dirección', false],
                    ['ciudad', 'Ciudad', false],
                  ] as const
                ).map(([campo, etiqueta, obligatorio]) => (
                  <Campo
                    key={campo}
                    etiqueta={etiqueta}
                    obligatorio={obligatorio}
                    error={campos['refacturar.adquiriente.' + campo]}
                  >
                    {(props) => (
                      <input
                        {...props}
                        className="control"
                        value={otro[campo]}
                        onChange={(e) => setOtro({ ...otro, [campo]: e.target.value })}
                      />
                    )}
                  </Campo>
                ))}
              </div>
            )}
          </>
        )}
        <div>
          <Button
            type="submit"
            variant="danger"
            disabled={ocupado || !observacionValida || vigentes > 0}
          >
            Anular factura
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function AnularFacturaPage() {
  const { id } = useParams();
  const sedeId = useSedeActiva();
  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Anular factura</h1>
      {id && sedeId ? (
        <Anulacion key={id + ':' + sedeId} id={id} sedeId={sedeId} />
      ) : (
        <Notice variant="warning" title="Seleccione una sede para anular facturas." />
      )}
    </div>
  );
}

function Anulacion({ id, sedeId }: { id: string; sedeId: string }) {
  const { sesion } = useAuth();
  const { datos, error, recargar } = usarCarga(() => obtenerFactura(id), [id]);
  const [aviso, setAviso] = useState('');
  if (error) return <ErrorDeCarga mensaje={error} onReintentar={recargar} />;
  if (!datos) return <Cargando />;
  return (
    <>
      {aviso && <Notice variant="warning" title={aviso} />}
      <Card className={styles.formulario}>
        <h2 className={styles.subtitulo}>Factura {datos.numero}</h2>
        <dl className={styles.datos}>
          <dt>Emitida</dt>
          <dd>{formatearFechaHora(datos.emitidaEn, sesion?.zonaHoraria)}</dd>
          <dt>Adquiriente</dt>
          <dd>{datos.adquiriente.nombre}</dd>
          <dt>Total</dt>
          <dd>{formatearImporte(datos.total)}</dd>
          <dt>Saldo</dt>
          <dd>{formatearImporte(datos.saldo)}</dd>
        </dl>
      </Card>
      {datos.estado === 'ANULADA' ? (
        <Notice variant="warning" title="La factura está anulada.">
          {datos.notaCredito && <p>Nota crédito {datos.notaCredito.numero}.</p>}
          <Link to={RUTA_CUENTAS}>Volver a las facturas</Link>
        </Notice>
      ) : (
        <Formulario
          key={datos.version}
          factura={datos}
          sedeId={sedeId}
          alConflicto={(mensaje) => {
            setAviso(mensaje);
            recargar();
          }}
        />
      )}
    </>
  );
}
