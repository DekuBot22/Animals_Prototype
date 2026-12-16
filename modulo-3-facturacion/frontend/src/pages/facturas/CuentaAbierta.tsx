// Feature M3-010
import { useState, type FormEvent } from 'react';
import {
  descartarCargo,
  emitirFactura,
  obtenerCuenta,
  type CargoDeCuenta,
  type GrupoDeCuenta,
  type SolicitudAdquiriente,
  type TipoAdquiriente,
} from '../../api/facturas';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { formatearFecha } from '../../lib/fechas';
import { formatearCantidad, formatearImporte } from '../../lib/importes';
import { usarCarga } from './usarCarga';

const AVISO_HOSPITALIZACION =
  'Hay cargos de una hospitalización sin alta; se facturan cuando llegue el alta.';
const TIPOS_DOCUMENTO = ['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'];
const OPCIONES: Array<[TipoAdquiriente, string]> = [
  ['TUTOR', 'Tutor'],
  ['CONSUMIDOR_FINAL', 'Consumidor final'],
  ['OTRO', 'Otro'],
];

const tituloDelGrupo = (grupo: GrupoDeCuenta) =>
  (grupo.mascota.nombre ?? 'Sin mascota') +
  (grupo.origen === 'HOSPITALIZACION' ? ' · Hospitalización' : ' · Atención');

function FilaCargo({
  cargo,
  facturable,
  seleccionado,
  esAdmin,
  zona,
  onAlternar,
  onDescartar,
}: {
  cargo: CargoDeCuenta;
  facturable: boolean;
  seleccionado: boolean;
  esAdmin: boolean;
  zona?: string;
  onAlternar(): void;
  onDescartar(): void;
}) {
  return (
    <tr>
      <td>
        {facturable && (
          <input
            type="checkbox"
            checked={seleccionado}
            onChange={onAlternar}
            aria-label={'Seleccionar ' + cargo.descripcion}
          />
        )}
      </td>
      <td>
        {cargo.descripcion}
        <span className={tabla.secundario}>
          {' '}
          · {formatearFecha(cargo.fechaServicio, zona)}
          {cargo.recargoTipo &&
            ` · recargo ${cargo.recargoTipo === 'NOCTURNO' ? 'nocturno' : 'festivo'}`}
        </span>
      </td>
      <td>{formatearCantidad(cargo.cantidad)}</td>
      <td>{formatearImporte(cargo.precioUnitario)}</td>
      <td>{formatearImporte(cargo.impuestoEstimado)}</td>
      <td>{formatearImporte(cargo.totalEstimado)}</td>
      <td>
        {esAdmin && (
          <Button
            variant="secondary"
            aria-label={'Descartar ' + cargo.descripcion}
            onClick={onDescartar}
          >
            Descartar
          </Button>
        )}
      </td>
    </tr>
  );
}

function DescartarCargo({
  cargo,
  onCerrar,
  onDescartado,
}: {
  cargo: CargoDeCuenta;
  onCerrar(): void;
  onDescartado(error?: ErrorApi): void;
}) {
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState<unknown>(null);
  const campos = erroresPorCampo(fallo);
  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setFallo(null);
    try {
      await descartarCargo(cargo.cargoId, motivo.trim());
      onDescartado();
    } catch (error) {
      setFallo(error);
      // Si ya no estaba pendiente, la cuenta cambió: se cierra y se recarga con el mensaje.
      if (error instanceof ErrorApi && error.codigoError === 'CARGO_NO_PENDIENTE') {
        onDescartado(error);
      }
    } finally {
      setOcupado(false);
    }
  }
  return (
    <Modal
      titulo={'Descartar ' + cargo.descripcion}
      descripcion="El cargo deja de aparecer en la cuenta y no se factura. Indique el motivo."
      onCerrar={onCerrar}
    >
      <form onSubmit={enviar} className={styles.formulario}>
        <Campo etiqueta="Motivo" obligatorio error={campos.motivo} ayuda="De 10 a 500 caracteres.">
          {(props) => (
            <textarea
              {...props}
              className="control"
              value={motivo}
              maxLength={500}
              onChange={(e) => setMotivo(e.target.value)}
            />
          )}
        </Campo>
        {fallo ? <Notice variant="danger" title={mensajeDe(fallo)} /> : null}
        <div className={tabla.acciones}>
          <Button type="submit" variant="danger" disabled={ocupado || motivo.trim().length < 10}>
            Confirmar descarte
          </Button>
          <Button variant="secondary" disabled={ocupado} onClick={onCerrar}>
            Cancelar
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function CuentaAbierta({
  tutorId,
  onVolver,
  onEmitida,
}: {
  tutorId: string;
  onVolver(): void;
  onEmitida(facturaId: string, numero: string): void;
}) {
  const { sesion } = useAuth();
  const esAdmin = sesion?.roles.includes('ADMIN_CLINICA') ?? false;
  const { datos, error, recargar } = usarCarga(() => obtenerCuenta(tutorId), [tutorId]);
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  const [tipo, setTipo] = useState<TipoAdquiriente>('TUTOR');
  const [otro, setOtro] = useState({
    tipoDocumento: 'CC',
    numeroDocumento: '',
    nombre: '',
    email: '',
    direccion: '',
    ciudad: '',
  });
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState<unknown>(null);
  const [aDescartar, setADescartar] = useState<CargoDeCuenta | null>(null);
  const campos = fallo instanceof ErrorApi ? erroresPorCampo(fallo) : {};

  const facturables = (datos?.grupos ?? [])
    .filter((grupo) => grupo.liquidada)
    .flatMap((grupo) => grupo.cargos);

  function alternar(cargoId: string) {
    setSeleccion((actual) => {
      const nuevo = new Set(actual);
      if (!nuevo.delete(cargoId)) nuevo.add(cargoId);
      return nuevo;
    });
  }
  function recargarCuenta() {
    setSeleccion(new Set());
    recargar();
  }

  async function emitir() {
    if (ocupado || seleccion.size === 0) return;
    setOcupado(true);
    setFallo(null);
    const adquiriente: SolicitudAdquiriente =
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
        : { tipo };
    try {
      // Se envían en el orden en que se muestran, no en el de los clics.
      const ids = facturables.map((c) => c.cargoId).filter((id) => seleccion.has(id));
      const factura = await emitirFactura(tutorId, ids, adquiriente);
      onEmitida(factura.facturaId, factura.numero);
    } catch (error) {
      setFallo(error);
      // Otro cajero facturó o descartó un cargo: la cuenta cambió y se vuelve a leer.
      if (error instanceof ErrorApi && error.codigoError === 'CARGO_NO_PENDIENTE') {
        recargarCuenta();
      }
    } finally {
      setOcupado(false);
    }
  }

  const tutor = datos?.tutor;
  return (
    <div className={styles.pagina}>
      <div className={styles.cabecera}>
        <h2 className={styles.subtitulo}>
          {tutor ? `Cuenta de ${tutor.nombre ?? 'tutor'}` : 'Cuenta del tutor'}
        </h2>
        <Button variant="secondary" onClick={onVolver}>
          Volver a las cuentas
        </Button>
      </div>
      {tutor && (
        <p className={tabla.secundario}>
          {tutor.tipoDocumento} {tutor.numeroDocumento}
        </p>
      )}
      {fallo ? <Notice variant="danger" title={mensajeDe(fallo)} /> : null}
      {error ? (
        <ErrorDeCarga mensaje={error} onReintentar={recargar} />
      ) : !datos ? (
        <Cargando />
      ) : datos.grupos.length === 0 ? (
        <Vacio titulo="Esta cuenta no tiene cargos pendientes" />
      ) : (
        <>
          {datos.grupos.map((grupo) => (
            <Card
              key={`${grupo.mascota.mascotaId}-${grupo.origen}-${grupo.origenId ?? grupo.hospitalizacionId}`}
              aria-label={tituloDelGrupo(grupo)}
            >
              <h3 className={styles.subtitulo}>{tituloDelGrupo(grupo)}</h3>
              {!grupo.liquidada && <Notice variant="warning" title={AVISO_HOSPITALIZACION} />}
              <div className={tabla.envoltura}>
                <table className={tabla.tabla} aria-label={'Cargos de ' + tituloDelGrupo(grupo)}>
                  <thead>
                    <tr>
                      <th>Elegir</th>
                      <th>Cargo</th>
                      <th>Cantidad</th>
                      <th>Precio</th>
                      <th>Impuesto est.</th>
                      <th>Total est.</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grupo.cargos.map((cargo) => (
                      <FilaCargo
                        key={cargo.cargoId}
                        cargo={cargo}
                        facturable={grupo.liquidada}
                        seleccionado={seleccion.has(cargo.cargoId)}
                        esAdmin={esAdmin}
                        zona={sesion?.zonaHoraria}
                        onAlternar={() => alternar(cargo.cargoId)}
                        onDescartar={() => setADescartar(cargo)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
          <p>
            Total estimado de la cuenta: <strong>{formatearImporte(datos.totales.total)}</strong>{' '}
            <span className={tabla.secundario}>
              (impuestos {formatearImporte(datos.totales.totalImpuestos)})
            </span>
          </p>
          <Card aria-labelledby="adquiriente" className={styles.formulario}>
            <h3 className={styles.subtitulo} id="adquiriente">
              Adquiriente de la factura
            </h3>
            <fieldset className={styles.grupo}>
              <legend>Quién recibe la factura</legend>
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
                  error={campos['adquiriente.tipoDocumento']}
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
                    error={campos['adquiriente.' + campo]}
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
            <div>
              <Button disabled={ocupado || seleccion.size === 0} onClick={() => void emitir()}>
                Emitir factura
              </Button>{' '}
              <span className={tabla.secundario}>
                {seleccion.size === 0
                  ? 'Elija al menos un cargo.'
                  : `${seleccion.size} ${seleccion.size === 1 ? 'cargo elegido' : 'cargos elegidos'}`}
              </span>
            </div>
          </Card>
        </>
      )}
      {aDescartar && (
        <DescartarCargo
          cargo={aDescartar}
          onCerrar={() => setADescartar(null)}
          onDescartado={(error) => {
            setFallo(error ?? null);
            setADescartar(null);
            recargarCuenta();
          }}
        />
      )}
    </div>
  );
}
