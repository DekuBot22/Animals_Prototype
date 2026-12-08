// Feature M4-012
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { mensajeDe } from '../../api/http';
import {
  productosDeOrdenes,
  sugerirOrden,
  type BorradorDeOrdenApi,
  type OrdenDeCompraApi,
  type SugerenciaDeOrdenApi,
} from '../../api/ordenes-compra';
import type { ProductoApi } from '../../api/productos';
import type { ProveedorApi } from '../../api/proveedores';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Cargando } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import styles from './GenerarOrdenDeCompra.module.css';

interface Linea {
  clave: number;
  productoId: string;
  cantidad: string;
  costoEstimado: string;
}

interface Props {
  sedeId: string;
  direccionDeSede: string;
  puedeSugerir: boolean;
  proveedores: ProveedorApi[] | null;
  orden?: OrdenDeCompraApi;
  operando: boolean;
  error: unknown;
  onCerrar(): void;
  onGuardar(datos: BorradorDeOrdenApi): void;
}

export function FormularioOrdenCompra({
  sedeId,
  direccionDeSede,
  puedeSugerir,
  proveedores,
  orden,
  operando,
  error,
  onCerrar,
  onGuardar,
}: Props) {
  const [proveedorId, setProveedor] = useState(orden?.proveedorId ?? '');
  const [direccionEntrega, setDireccion] = useState(orden?.direccionEntrega ?? direccionDeSede);
  const [observaciones, setObservaciones] = useState(orden?.observaciones ?? '');
  const [lineas, setLineas] = useState<Linea[]>(
    () =>
      orden?.items.map((item, clave) => ({
        clave,
        productoId: item.productoId,
        cantidad: item.cantidad,
        costoEstimado: item.costoEstimado ?? '',
      })) ?? [],
  );
  const siguiente = useRef(lineas.length);
  const [productos, setProductos] = useState<ProductoApi[] | null>(null);
  const [errorCatalogo, setErrorCatalogo] = useState<string | null>(null);
  const [sugerencias, setSugerencias] = useState<SugerenciaDeOrdenApi[] | null>(null);
  const [errorSugerencia, setErrorSugerencia] = useState<string | null>(null);
  const [consultando, setConsultando] = useState(false);
  const errores = erroresPorCampo(error);
  const seleccionados = new Set(lineas.map((linea) => linea.productoId));

  useEffect(() => {
    let vigente = true;
    productosDeOrdenes()
      .then((items) => {
        if (vigente) setProductos(items);
      })
      .catch((causa) => {
        if (vigente) setErrorCatalogo(mensajeDe(causa));
      });
    return () => {
      vigente = false;
    };
  }, []);

  async function consultar() {
    setConsultando(true);
    setErrorSugerencia(null);
    try {
      setSugerencias((await sugerirOrden(proveedorId, sedeId)).items);
    } catch (causa) {
      setErrorSugerencia(mensajeDe(causa));
    } finally {
      setConsultando(false);
    }
  }

  function agregar(productoId = '', cantidad = '') {
    const clave = siguiente.current++;
    setLineas((previas) => [...previas, { clave, productoId, cantidad, costoEstimado: '' }]);
  }

  function cambiar(clave: number, datos: Partial<Linea>) {
    setLineas((previas) =>
      previas.map((linea) => (linea.clave === clave ? { ...linea, ...datos } : linea)),
    );
  }

  function guardar(evento: FormEvent) {
    evento.preventDefault();
    if (operando || !lineas.length) return;
    onGuardar({
      sedeId,
      proveedorId,
      direccionEntrega,
      observaciones,
      items: lineas.map(({ productoId, cantidad, costoEstimado }) => ({
        productoId,
        cantidad: cantidad.trim(),
        ...(costoEstimado.trim() ? { costoEstimado: costoEstimado.trim() } : {}),
      })),
    });
  }

  return (
    <Modal
      titulo={orden ? 'Editar borrador' : 'Nueva orden de compra'}
      ancho="ancho"
      onCerrar={operando ? undefined : onCerrar}
    >
      {error ? (
        <Notice variant="danger" title="No se guardó la orden" description={mensajeDe(error)} />
      ) : null}
      {errorCatalogo ? (
        <Notice variant="danger" title="No se cargaron los productos" description={errorCatalogo} />
      ) : null}
      {productos && proveedores ? (
        <form className={pantalla.formulario} onSubmit={guardar}>
          <div className={pantalla.rejilla}>
            <Campo etiqueta="Proveedor" obligatorio error={errores.proveedorId}>
              {(props) => (
                <select
                  {...props}
                  className="control"
                  required
                  value={proveedorId}
                  disabled={operando || consultando}
                  onChange={(e) => {
                    setProveedor(e.target.value);
                    setSugerencias(null);
                    setErrorSugerencia(null);
                  }}
                >
                  <option value="">Elija un proveedor</option>
                  {proveedores
                    .filter((p) => p.activo || p.proveedorId === orden?.proveedorId)
                    .map((p) => (
                      <option key={p.proveedorId} value={p.proveedorId}>
                        {p.razonSocial}
                        {p.activo ? '' : ' (inactivo)'}
                      </option>
                    ))}
                </select>
              )}
            </Campo>
            <Campo etiqueta="Dirección de entrega" obligatorio error={errores.direccionEntrega}>
              {(props) => (
                <input
                  {...props}
                  className="control"
                  required
                  value={direccionEntrega}
                  onChange={(e) => setDireccion(e.target.value)}
                />
              )}
            </Campo>
          </div>
          <Campo etiqueta="Observaciones">
            {(props) => (
              <textarea
                {...props}
                className="control"
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
              />
            )}
          </Campo>
          <div className={styles.acciones}>
            <Button
              type="button"
              variant="secondary"
              disabled={!puedeSugerir || !proveedorId || consultando || operando}
              onClick={() => void consultar()}
            >
              {consultando ? 'Consultando…' : 'Sugerir productos'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={operando || lineas.length >= 200}
              onClick={() => agregar()}
            >
              Agregar producto
            </Button>
          </div>
          {errorSugerencia ? (
            <Notice
              variant="danger"
              title="No se cargó la sugerencia"
              description={errorSugerencia}
            />
          ) : null}
          {sugerencias ? (
            <section className={pantalla.bloque} aria-label="Productos sugeridos">
              {sugerencias.length === 0 ? (
                <p>No hay productos de este proveedor bajo el mínimo.</p>
              ) : (
                sugerencias.map((item) => (
                  <div key={item.productoId} className={styles.linea}>
                    <p>
                      {item.nombre} · sugerido {item.cantidadSugerida} · existencia{' '}
                      {item.existencia} · mínimo {item.stockMinimo}
                    </p>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={
                        seleccionados.has(item.productoId) || operando || lineas.length >= 200
                      }
                      onClick={() => agregar(item.productoId, item.cantidadSugerida)}
                    >
                      Agregar {item.nombre}
                    </Button>
                  </div>
                ))
              )}
            </section>
          ) : null}
          <div className={styles.items}>
            {lineas.map((linea, indice) => {
              const campo = `items[${indice}]`;
              const anterior = orden?.items.find((item) => item.productoId === linea.productoId);
              const fueraDeCatalogo =
                anterior && !productos.some((item) => item.productoId === anterior.productoId);
              return (
                <div key={linea.clave} className={styles.linea}>
                  <Campo
                    etiqueta={`Producto ${indice + 1}`}
                    obligatorio
                    error={errores[`${campo}.productoId`]}
                  >
                    {(props) => (
                      <select
                        {...props}
                        className="control"
                        required
                        value={linea.productoId}
                        onChange={(e) => cambiar(linea.clave, { productoId: e.target.value })}
                      >
                        <option value="">Elija un producto</option>
                        {fueraDeCatalogo ? (
                          <option value={anterior.productoId}>
                            {anterior.productoNombre} (archivado)
                          </option>
                        ) : null}
                        {productos.map((p) => (
                          <option
                            key={p.productoId}
                            value={p.productoId}
                            disabled={
                              p.productoId !== linea.productoId && seleccionados.has(p.productoId)
                            }
                          >
                            {p.codigo} · {p.nombre}
                          </option>
                        ))}
                      </select>
                    )}
                  </Campo>
                  <Campo
                    etiqueta={`Cantidad ${indice + 1}`}
                    obligatorio
                    error={errores[`${campo}.cantidad`]}
                  >
                    {(props) => (
                      <input
                        {...props}
                        className="control"
                        required
                        inputMode="decimal"
                        value={linea.cantidad}
                        onChange={(e) => cambiar(linea.clave, { cantidad: e.target.value })}
                      />
                    )}
                  </Campo>
                  <Campo
                    etiqueta={`Costo estimado ${indice + 1}`}
                    error={errores[`${campo}.costoEstimado`]}
                  >
                    {(props) => (
                      <input
                        {...props}
                        className="control"
                        inputMode="decimal"
                        value={linea.costoEstimado}
                        onChange={(e) => cambiar(linea.clave, { costoEstimado: e.target.value })}
                      />
                    )}
                  </Campo>
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={`Quitar producto ${indice + 1}`}
                    disabled={operando}
                    onClick={() =>
                      setLineas((anteriores) => anteriores.filter((x) => x.clave !== linea.clave))
                    }
                  >
                    Quitar
                  </Button>
                </div>
              );
            })}
          </div>
          <div className={styles.acciones}>
            <Button type="button" variant="secondary" disabled={operando} onClick={onCerrar}>
              Cerrar
            </Button>
            <Button type="submit" disabled={!lineas.length || operando}>
              {operando ? 'Guardando…' : 'Guardar borrador'}
            </Button>
          </div>
        </form>
      ) : !errorCatalogo ? (
        <Cargando texto="Cargando proveedores y productos…" />
      ) : null}
    </Modal>
  );
}
