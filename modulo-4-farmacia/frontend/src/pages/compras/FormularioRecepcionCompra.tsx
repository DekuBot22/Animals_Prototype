// Feature M4-012
import { useRef, useState, type FormEvent } from 'react';
import type { ItemParaRegistrar } from '../../api/entradas';
import { mensajeDe } from '../../api/http';
import type { OrdenDeCompraApi, RecepcionApi } from '../../api/ordenes-compra';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import styles from './GenerarOrdenDeCompra.module.css';

type Linea = Required<ItemParaRegistrar> & { clave: number };

function lineaVacia(clave: number): Linea {
  return {
    clave,
    productoId: '',
    cantidad: '',
    costoUnitario: '',
    codigoLote: '',
    fechaVencimiento: '',
  };
}

interface Props {
  orden: OrdenDeCompraApi;
  operando: boolean;
  error: unknown;
  onCerrar(): void;
  onRecibir(datos: RecepcionApi): void;
}

export function FormularioRecepcionCompra({ orden, operando, error, onCerrar, onRecibir }: Props) {
  const [documentoProveedor, setDocumento] = useState('');
  const [lineas, setLineas] = useState<Linea[]>(() => [lineaVacia(0)]);
  const siguiente = useRef(1);
  const errores = erroresPorCampo(error);
  const productos = new Map(orden.items.map((item) => [item.productoId, item]));

  function cambiar(clave: number, datos: Partial<Linea>) {
    setLineas((previas) =>
      previas.map((linea) => (linea.clave === clave ? { ...linea, ...datos } : linea)),
    );
  }

  function recibir(evento: FormEvent) {
    evento.preventDefault();
    if (operando) return;
    onRecibir({
      documentoProveedor,
      items: lineas.map(
        ({ productoId, cantidad, costoUnitario, codigoLote, fechaVencimiento }) => ({
          productoId,
          cantidad: cantidad.trim(),
          costoUnitario: costoUnitario.trim(),
          ...(productos.get(productoId)?.manejaLote ? { codigoLote, fechaVencimiento } : {}),
        }),
      ),
    });
  }

  return (
    <Modal
      titulo="Registrar recepción"
      descripcion={orden.numero ?? undefined}
      ancho="ancho"
      onCerrar={operando ? undefined : onCerrar}
    >
      <form className={pantalla.formulario} onSubmit={recibir}>
        {error ? (
          <Notice
            variant="danger"
            title="No se registró la recepción"
            description={mensajeDe(error)}
          />
        ) : null}
        <Campo
          etiqueta="Documento del proveedor"
          ayuda="Factura o remisión."
          obligatorio
          error={errores.documentoProveedor}
        >
          {(props) => (
            <input
              {...props}
              className="control"
              required
              maxLength={60}
              value={documentoProveedor}
              onChange={(e) => setDocumento(e.target.value)}
            />
          )}
        </Campo>
        {lineas.map((linea, indice) => {
          const campo = `items[${indice}]`;
          const producto = productos.get(linea.productoId);
          return (
            <fieldset key={linea.clave} className={styles.itemRecepcion}>
              <legend>{producto?.productoNombre ?? 'Producto recibido'}</legend>
              <div className={pantalla.rejilla}>
                <Campo
                  etiqueta={`Producto recibido ${indice + 1}`}
                  obligatorio
                  error={errores[`${campo}.productoId`]}
                >
                  {(props) => (
                    <select
                      {...props}
                      className="control"
                      required
                      value={linea.productoId}
                      onChange={(e) => {
                        const productoId = e.target.value;
                        cambiar(linea.clave, {
                          productoId,
                          costoUnitario: productos.get(productoId)?.costoEstimado ?? '',
                          codigoLote: '',
                          fechaVencimiento: '',
                        });
                      }}
                    >
                      <option value="">Elija un producto</option>
                      {orden.items.map((item) => (
                        <option key={item.productoId} value={item.productoId}>
                          {item.productoNombre}
                        </option>
                      ))}
                    </select>
                  )}
                </Campo>
                <Campo
                  etiqueta={`Cantidad recibida ${indice + 1}`}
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
                  etiqueta={`Costo unitario ${indice + 1}`}
                  obligatorio
                  error={errores[`${campo}.costoUnitario`]}
                >
                  {(props) => (
                    <input
                      {...props}
                      className="control"
                      required
                      inputMode="decimal"
                      value={linea.costoUnitario}
                      onChange={(e) => cambiar(linea.clave, { costoUnitario: e.target.value })}
                    />
                  )}
                </Campo>
                {producto?.manejaLote ? (
                  <>
                    <Campo
                      etiqueta={`Código de lote ${indice + 1}`}
                      obligatorio
                      error={errores[`${campo}.codigoLote`]}
                    >
                      {(props) => (
                        <input
                          {...props}
                          className="control"
                          required
                          maxLength={40}
                          value={linea.codigoLote}
                          onChange={(e) => cambiar(linea.clave, { codigoLote: e.target.value })}
                        />
                      )}
                    </Campo>
                    <Campo
                      etiqueta={`Fecha de vencimiento ${indice + 1}`}
                      obligatorio
                      error={errores[`${campo}.fechaVencimiento`]}
                    >
                      {(props) => (
                        <input
                          {...props}
                          className="control"
                          type="date"
                          required
                          value={linea.fechaVencimiento}
                          onChange={(e) =>
                            cambiar(linea.clave, { fechaVencimiento: e.target.value })
                          }
                        />
                      )}
                    </Campo>
                  </>
                ) : null}
              </div>
              {lineas.length > 1 ? (
                <Button
                  type="button"
                  variant="secondary"
                  aria-label={`Quitar recepción ${indice + 1}`}
                  disabled={operando}
                  onClick={() =>
                    setLineas((previas) => previas.filter((x) => x.clave !== linea.clave))
                  }
                >
                  Quitar
                </Button>
              ) : null}
            </fieldset>
          );
        })}
        <div className={styles.acciones}>
          <Button
            type="button"
            variant="secondary"
            disabled={lineas.length >= 200 || operando}
            onClick={() => {
              const linea = lineaVacia(siguiente.current++);
              setLineas((previas) => [...previas, linea]);
            }}
          >
            Agregar producto o lote
          </Button>
          <Button type="button" variant="secondary" disabled={operando} onClick={onCerrar}>
            Cerrar
          </Button>
          <Button type="submit" disabled={operando}>
            {operando ? 'Registrando…' : 'Confirmar recepción'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
