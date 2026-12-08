// Feature M4-012
import { useEffect, useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ErrorApi, mensajeDe } from '../../api/http';
import {
  cancelarOrden,
  crearOrden,
  editarOrden,
  enviarOrden,
  ESTADOS_DE_ORDEN,
  listarOrdenes,
  proveedoresDeOrdenes,
  recibirOrden,
  type EstadoDeOrden,
  type FiltroDeOrdenes,
  type OrdenDeCompraApi,
  type PaginaDeOrdenes,
} from '../../api/ordenes-compra';
import type { SedePlataforma } from '../../api/plataforma';
import type { ProveedorApi } from '../../api/proveedores';
import { useAuth } from '../../auth/AuthContext';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Cargando, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import { Paginacion } from '../../components/ui/Paginacion';
import pantalla from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { formatearCantidad, formatearImporte } from '../../lib/importes';
import { FormularioOrdenCompra } from './FormularioOrdenCompra';
import { FormularioRecepcionCompra } from './FormularioRecepcionCompra';
import styles from './GenerarOrdenDeCompra.module.css';

type Dialogo =
  | { tipo: 'crear' }
  | { tipo: 'detalle' | 'editar' | 'cancelar' | 'recibir'; orden: OrdenDeCompraApi };
type Aviso = { texto: string; advertencias?: string[] };

export function GenerarOrdenDeCompraPage() {
  const { sesion } = useAuth();
  const administrador = sesion?.roles.includes('ADMIN_CLINICA') ?? false;
  const sedeActiva = useSedeActiva();
  const sedes = useOutletContext<SedePlataforma[]>() ?? [];
  const sede = sedes.find((item) => item.sedeId === sedeActiva);
  const [filtro, setFiltro] = useState<FiltroDeOrdenes>({ pagina: 1 });
  const [pagina, setPagina] = useState<PaginaDeOrdenes | null>(null);
  const [proveedores, setProveedores] = useState<ProveedorApi[] | null>(null);
  const [cargaOrdenes, setCargaOrdenes] = useState<string | null>(null);
  const [cargaProveedores, setCargaProveedores] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [revisionProveedores, setRevisionProveedores] = useState(0);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [operando, setOperando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [conflicto, setConflicto] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    listarOrdenes(filtro)
      .then((datos) => {
        if (vigente) setPagina(datos);
      })
      .catch((causa) => {
        if (vigente) setCargaOrdenes(mensajeDe(causa));
      });
    return () => {
      vigente = false;
    };
  }, [filtro, revision]);

  useEffect(() => {
    let vigente = true;
    proveedoresDeOrdenes()
      .then((datos) => {
        if (vigente) setProveedores(datos);
      })
      .catch((causa) => {
        if (vigente) setCargaProveedores(mensajeDe(causa));
      });
    return () => {
      vigente = false;
    };
  }, [revisionProveedores]);

  function recargar() {
    setCargaOrdenes(null);
    setPagina(null);
    setRevision((valor) => valor + 1);
  }

  function aplicarFiltro(cambios: FiltroDeOrdenes) {
    setCargaOrdenes(null);
    setPagina(null);
    setFiltro((anterior) => ({ ...anterior, pagina: 1, ...cambios }));
  }

  function abrir(nuevo: Dialogo | null) {
    setError(null);
    setDialogo(nuevo);
  }

  async function ejecutar(accion: () => Promise<Aviso>) {
    if (operando) return;
    setOperando(true);
    setError(null);
    setConflicto(null);
    setAviso(null);
    try {
      const resultado = await accion();
      setAviso(resultado);
      abrir(null);
      recargar();
    } catch (causa) {
      if (causa instanceof ErrorApi && causa.esConflictoDeVersion) {
        setConflicto(causa.message);
        abrir(null);
        recargar();
      } else {
        setError(causa);
      }
    } finally {
      setOperando(false);
    }
  }

  const orden = dialogo && 'orden' in dialogo ? dialogo.orden : undefined;
  const sedeBorrador = orden?.sedeId ?? sedeActiva;
  const nombreSede = (id: string) => sedes.find((item) => item.sedeId === id)?.nombre ?? id;

  return (
    <section className={pantalla.pagina}>
      <header className={pantalla.cabecera}>
        <h1 className={pantalla.titulo}>Órdenes de compra</h1>
        {administrador ? (
          <Button disabled={!sedeActiva || !proveedores} onClick={() => abrir({ tipo: 'crear' })}>
            Nueva orden
          </Button>
        ) : null}
      </header>
      {administrador && !sedeActiva ? (
        <Notice variant="info" title="Seleccione una sede activa para crear una orden." />
      ) : null}
      {conflicto ? (
        <Notice variant="warning" title="La orden cambió" description={conflicto} />
      ) : null}
      {aviso ? (
        <Notice
          variant={aviso.advertencias?.length ? 'warning' : 'success'}
          title={aviso.texto}
          description={aviso.advertencias?.join(' ')}
        />
      ) : null}
      {cargaProveedores ? (
        <Notice
          variant="warning"
          title="No se cargaron los proveedores"
          description={cargaProveedores}
        >
          <Button
            variant="secondary"
            onClick={() => {
              setCargaProveedores(null);
              setRevisionProveedores((valor) => valor + 1);
            }}
          >
            Reintentar proveedores
          </Button>
        </Notice>
      ) : null}
      <div className={pantalla.filtros}>
        <Campo etiqueta="Estado">
          {(props) => (
            <select
              {...props}
              className="control"
              value={filtro.estado ?? ''}
              onChange={(e) =>
                aplicarFiltro({
                  estado: (e.target.value || undefined) as EstadoDeOrden | undefined,
                })
              }
            >
              <option value="">Todos</option>
              {Object.entries(ESTADOS_DE_ORDEN).map(([id, etiqueta]) => (
                <option key={id} value={id}>
                  {etiqueta}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Proveedor">
          {(props) => (
            <select
              {...props}
              className="control"
              value={filtro.proveedorId ?? ''}
              disabled={!proveedores}
              onChange={(e) => aplicarFiltro({ proveedorId: e.target.value || undefined })}
            >
              <option value="">Todos</option>
              {proveedores?.map((item) => (
                <option key={item.proveedorId} value={item.proveedorId}>
                  {item.razonSocial}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Desde">
          {(props) => (
            <input
              {...props}
              className="control"
              type="date"
              value={filtro.desde ?? ''}
              onChange={(e) => aplicarFiltro({ desde: e.target.value || undefined })}
            />
          )}
        </Campo>
        <Campo etiqueta="Hasta">
          {(props) => (
            <input
              {...props}
              className="control"
              type="date"
              value={filtro.hasta ?? ''}
              onChange={(e) => aplicarFiltro({ hasta: e.target.value || undefined })}
            />
          )}
        </Campo>
      </div>
      {cargaOrdenes ? (
        <Notice variant="danger" title="No se cargaron las órdenes" description={cargaOrdenes}>
          <Button variant="secondary" onClick={recargar}>
            Reintentar
          </Button>
        </Notice>
      ) : !pagina ? (
        <Cargando texto="Cargando órdenes de compra…" />
      ) : pagina.items.length === 0 && pagina.pagina === 1 ? (
        <Vacio titulo="No hay órdenes de compra" />
      ) : (
        <>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla}>
              <thead>
                <tr>
                  <th>Número</th>
                  <th>Proveedor</th>
                  <th>Sede</th>
                  <th>Creada</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {pagina.items.map((item) => (
                  <tr key={item.ordenId}>
                    <td>{item.numero ?? 'Sin número'}</td>
                    <td>{item.proveedor}</td>
                    <td>{nombreSede(item.sedeId)}</td>
                    <td>{formatearFechaHora(item.creadaEn, sesion?.zonaHoraria)}</td>
                    <td>
                      {ESTADOS_DE_ORDEN[item.estado]}
                      {item.correoPendiente ? ' · Correo pendiente' : ''}
                    </td>
                    <td>
                      <Button
                        variant="secondary"
                        onClick={() => abrir({ tipo: 'detalle', orden: item })}
                      >
                        Ver orden
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion
            pagina={pagina.pagina}
            tamanoPagina={pagina.tamanoPagina}
            total={pagina.total}
            onCambiar={(n) => aplicarFiltro({ pagina: n })}
          />
        </>
      )}
      {(dialogo?.tipo === 'crear' || dialogo?.tipo === 'editar') && sedeBorrador ? (
        <FormularioOrdenCompra
          key={`${sedeBorrador}:${orden?.ordenId ?? 'nueva'}`}
          sedeId={sedeBorrador}
          direccionDeSede={sede?.direccion ?? ''}
          puedeSugerir={sedeBorrador === sedeActiva}
          proveedores={proveedores}
          orden={orden}
          operando={operando}
          error={error}
          onCerrar={() => abrir(null)}
          onGuardar={(datos) =>
            void ejecutar(async () => {
              if (orden) await editarOrden(orden, datos);
              else await crearOrden(datos);
              if (!orden) setFiltro({ pagina: 1 });
              return { texto: 'Borrador guardado' };
            })
          }
        />
      ) : null}
      {orden && dialogo?.tipo === 'detalle' ? (
        <Modal
          titulo={orden.numero ?? 'Detalle del borrador'}
          ancho="ancho"
          onCerrar={operando ? undefined : () => abrir(null)}
        >
          <div className={pantalla.formulario}>
            {error ? (
              <Notice
                variant="danger"
                title="No se completó la operación"
                description={mensajeDe(error)}
              />
            ) : null}
            <dl className={pantalla.datos}>
              <dt>Proveedor</dt>
              <dd>{orden.proveedor}</dd>
              <dt>Sede</dt>
              <dd>{nombreSede(orden.sedeId)}</dd>
              <dt>Estado</dt>
              <dd>{ESTADOS_DE_ORDEN[orden.estado]}</dd>
              <dt>Dirección de entrega</dt>
              <dd>{orden.direccionEntrega}</dd>
              {orden.enviadaEn ? (
                <>
                  <dt>Enviada</dt>
                  <dd>{formatearFechaHora(orden.enviadaEn, sesion?.zonaHoraria)}</dd>
                </>
              ) : null}
              {orden.observaciones ? (
                <>
                  <dt>Observaciones</dt>
                  <dd>{orden.observaciones}</dd>
                </>
              ) : null}
              {orden.motivoCancelacion ? (
                <>
                  <dt>Motivo de cancelación</dt>
                  <dd>{orden.motivoCancelacion}</dd>
                </>
              ) : null}
            </dl>
            <div className={tabla.envoltura}>
              <table className={tabla.tabla}>
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Pedido</th>
                    <th>Recibido</th>
                    <th>Costo estimado</th>
                  </tr>
                </thead>
                <tbody>
                  {orden.items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.productoNombre}</td>
                      <td>{formatearCantidad(item.cantidad)}</td>
                      <td>{formatearCantidad(item.cantidadRecibida)}</td>
                      <td>
                        {item.costoEstimado === null ? '—' : formatearImporte(item.costoEstimado)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {orden.correoPendiente ? <Notice variant="warning" title="Correo pendiente" /> : null}
            {(orden.estado === 'ENVIADA' || orden.estado === 'RECIBIDA_PARCIAL') &&
            sedeActiva !== orden.sedeId ? (
              <Notice
                variant="info"
                title="Seleccione la sede de la orden para registrar su recepción."
              />
            ) : null}
            <div className={styles.acciones}>
              <Button variant="secondary" disabled={operando} onClick={() => abrir(null)}>
                Cerrar
              </Button>
              {administrador && (orden.estado === 'BORRADOR' || orden.estado === 'ENVIADA') ? (
                <Button
                  variant="secondary"
                  disabled={operando}
                  onClick={() => abrir({ tipo: 'cancelar', orden })}
                >
                  Cancelar orden
                </Button>
              ) : null}
              {administrador && orden.estado === 'BORRADOR' ? (
                <>
                  <Button
                    variant="secondary"
                    disabled={operando || !proveedores}
                    onClick={() => abrir({ tipo: 'editar', orden })}
                  >
                    Editar borrador
                  </Button>
                  <Button
                    disabled={operando}
                    onClick={() =>
                      void ejecutar(async () => {
                        const resultado = await enviarOrden(orden, false);
                        return resultado.correoPendiente
                          ? {
                              texto: `Orden ${resultado.numero} enviada`,
                              advertencias: ['Correo pendiente. Puede reenviarlo desde la orden.'],
                            }
                          : { texto: `Orden ${resultado.numero} enviada por correo` };
                      })
                    }
                  >
                    Enviar orden
                  </Button>
                </>
              ) : null}
              {administrador && orden.correoPendiente ? (
                <Button
                  variant="secondary"
                  disabled={operando}
                  onClick={() =>
                    void ejecutar(async () => {
                      const resultado = await enviarOrden(orden, true);
                      return resultado.correoPendiente
                        ? {
                            texto: 'Correo pendiente',
                            advertencias: ['No se pudo enviar. Puede volver a intentarlo.'],
                          }
                        : { texto: 'Correo reenviado' };
                    })
                  }
                >
                  Reenviar correo
                </Button>
              ) : null}
              {(orden.estado === 'ENVIADA' || orden.estado === 'RECIBIDA_PARCIAL') &&
              sedeActiva === orden.sedeId ? (
                <Button disabled={operando} onClick={() => abrir({ tipo: 'recibir', orden })}>
                  Registrar recepción
                </Button>
              ) : null}
            </div>
          </div>
        </Modal>
      ) : null}
      {orden && dialogo?.tipo === 'cancelar' ? (
        <CancelarOrdenDialogo
          orden={orden}
          error={error}
          operando={operando}
          onCerrar={() => abrir({ tipo: 'detalle', orden })}
          onCancelar={(motivo) =>
            void ejecutar(async () => {
              await cancelarOrden(orden, motivo);
              return { texto: 'Orden cancelada' };
            })
          }
        />
      ) : null}
      {orden && dialogo?.tipo === 'recibir' && sedeActiva === orden.sedeId ? (
        <FormularioRecepcionCompra
          orden={orden}
          error={error}
          operando={operando}
          onCerrar={() => abrir({ tipo: 'detalle', orden })}
          onRecibir={(datos) =>
            void ejecutar(async () => {
              const resultado = await recibirOrden(orden, sedeActiva, datos);
              return {
                texto: `Recepción registrada · ${ESTADOS_DE_ORDEN[resultado.estadoOrden]}`,
                advertencias: resultado.advertencias.map((item) => item.mensaje),
              };
            })
          }
        />
      ) : null}
      {orden && dialogo?.tipo === 'recibir' && sedeActiva !== orden.sedeId ? (
        <Modal
          titulo="Cambió la sede activa"
          onCerrar={() => abrir(null)}
          acciones={
            <Button variant="secondary" onClick={() => abrir(null)}>
              Cerrar
            </Button>
          }
        >
          <p>Seleccione la sede de la orden para registrar su recepción.</p>
        </Modal>
      ) : null}
    </section>
  );
}

function CancelarOrdenDialogo({
  orden,
  error,
  operando,
  onCerrar,
  onCancelar,
}: {
  orden: OrdenDeCompraApi;
  error: unknown;
  operando: boolean;
  onCerrar(): void;
  onCancelar(motivo: string): void;
}) {
  const [motivo, setMotivo] = useState('');
  function cancelar(evento: FormEvent) {
    evento.preventDefault();
    if (motivo.trim() && !operando) onCancelar(motivo.trim());
  }
  return (
    <Modal
      titulo="Cancelar orden"
      descripcion={orden.numero ?? undefined}
      onCerrar={operando ? undefined : onCerrar}
    >
      <form className={pantalla.formulario} onSubmit={cancelar}>
        {error ? (
          <Notice variant="danger" title="No se canceló la orden" description={mensajeDe(error)} />
        ) : null}
        <Campo etiqueta="Motivo de cancelación" obligatorio>
          {(props) => (
            <textarea
              {...props}
              className="control"
              required
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          )}
        </Campo>
        <div className={styles.acciones}>
          <Button type="button" variant="secondary" disabled={operando} onClick={onCerrar}>
            Volver
          </Button>
          <Button type="submit" disabled={!motivo.trim() || operando}>
            Confirmar cancelación
          </Button>
        </div>
      </form>
    </Modal>
  );
}
