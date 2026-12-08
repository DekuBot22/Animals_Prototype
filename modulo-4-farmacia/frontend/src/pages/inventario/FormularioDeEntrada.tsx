// Feature M4-003
// Feature M4-006
// Formulario en ventana de «Entradas de mercancía»: proveedor activo, documento del proveedor e
// ítems (producto, lote y vencimiento si el producto maneja lote, cantidad y costo). Cantidades y
// costos se escriben con punto decimal y se envían como texto. Una entrada no se edita.
import { FormEvent, useEffect, useState } from 'react';
import { ErrorApi, mensajeDe } from '../../api/http';
import {
  productosParaEntrada,
  registrarEntrada,
  type CuerpoDeEntrada,
  type ProductoConExistenciaApi,
} from '../../api/entradas';
import { listarProveedores, type ProveedorApi } from '../../api/proveedores';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Cargando } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { conDosDecimales, esDecimalValido } from '../../lib/importes';
import styles from './RegistrarEntradaDeMercancia.module.css';

/** Lo que el formulario usa de un producto de `GET /api/productos`. */
export type ProductoParaEntrada = Pick<
  ProductoConExistenciaApi,
  'productoId' | 'codigo' | 'nombre' | 'unidad' | 'manejaLote'
>;

export interface BorradorDeItem {
  productoId: string;
  codigoLote: string;
  fechaVencimiento: string;
  cantidad: string;
  costoUnitario: string;
}

export interface BorradorDeEntrada {
  proveedorId: string;
  documentoProveedor: string;
  observaciones: string;
  items: BorradorDeItem[];
}

const itemVacio = (): BorradorDeItem => ({
  productoId: '',
  codigoLote: '',
  fechaVencimiento: '',
  cantidad: '',
  costoUnitario: '',
});

const esFecha = (t: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(`${t}T00:00:00Z`));

/** Reglas del backend, para marcar el campo antes de enviar. Las claves siguen a `detalles[].campo`. */
export function validarEntradaLocal(
  b: BorradorDeEntrada,
  productos: ProductoParaEntrada[],
): Record<string, string> {
  const e: Record<string, string> = {};
  if (!b.proveedorId) e.proveedorId = 'Elija el proveedor.';
  if (!b.documentoProveedor.trim())
    e.documentoProveedor = 'Escriba la factura o remisión del proveedor.';
  else if (b.documentoProveedor.trim().length > 60) e.documentoProveedor = 'Máximo 60 caracteres.';
  if (b.observaciones.trim().length > 500) e.observaciones = 'Máximo 500 caracteres.';
  if (b.items.length === 0) e.items = 'Agregue al menos un producto.';
  b.items.forEach((item, i) => {
    const p = `items[${i}]`;
    const producto = productos.find((x) => x.productoId === item.productoId);
    if (!producto) e[`${p}.productoId`] = 'Elija el producto.';
    if (producto?.manejaLote) {
      if (!item.codigoLote.trim()) e[`${p}.codigoLote`] = 'Este producto exige código de lote.';
      if (!item.fechaVencimiento.trim())
        e[`${p}.fechaVencimiento`] = 'Este producto exige fecha de vencimiento.';
      else if (!esFecha(item.fechaVencimiento.trim()))
        e[`${p}.fechaVencimiento`] = 'Use AAAA-MM-DD.';
    }
    const cantidad = item.cantidad.trim();
    if (!esDecimalValido(cantidad) || !/[1-9]/.test(cantidad)) {
      e[`${p}.cantidad`] = 'Mayor que 0, con punto y máximo 2 decimales.';
    }
    if (!esDecimalValido(item.costoUnitario.trim())) {
      e[`${p}.costoUnitario`] = 'De 0 en adelante, con punto y máximo 2 decimales.';
    }
  });
  return e;
}

export function cuerpoDeEntrada(
  b: BorradorDeEntrada,
  productos: ProductoParaEntrada[],
): CuerpoDeEntrada {
  return {
    proveedorId: b.proveedorId,
    documentoProveedor: b.documentoProveedor.trim(),
    ...(b.observaciones.trim() ? { observaciones: b.observaciones.trim() } : {}),
    items: b.items.map((item) => {
      const maneja = productos.find((x) => x.productoId === item.productoId)?.manejaLote;
      return {
        productoId: item.productoId,
        ...(maneja
          ? { codigoLote: item.codigoLote.trim(), fechaVencimiento: item.fechaVencimiento.trim() }
          : {}),
        cantidad: conDosDecimales(item.cantidad),
        costoUnitario: conDosDecimales(item.costoUnitario),
      };
    }),
  };
}

interface Props {
  onCerrar(): void;
  onRegistrada(mensaje: string): Promise<void>;
}

export function FormularioDeEntrada({ onCerrar, onRegistrada }: Props) {
  const [proveedores, setProveedores] = useState<ProveedorApi[] | null>(null);
  const [productos, setProductos] = useState<ProductoParaEntrada[]>([]);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [b, setB] = useState<BorradorDeEntrada>({
    proveedorId: '',
    documentoProveedor: '',
    observaciones: '',
    items: [itemVacio()],
  });
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let vigente = true;
    // El auxiliar solo recibe proveedores activos; al administrador se le filtran aquí.
    Promise.all([listarProveedores({ activo: true, tamanoPagina: 100 }), productosParaEntrada()])
      .then(([p, prod]) => {
        if (!vigente) return;
        setProveedores(p.items.filter((x) => x.activo));
        setProductos(prod); // `GET /api/productos` solo ofrece productos activos
      })
      .catch((causa) => vigente && setErrorCarga(mensajeDe(causa)));
    return () => {
      vigente = false;
    };
  }, []);

  const cambiarItem = (i: number, parcial: Partial<BorradorDeItem>) =>
    setB((a) => ({ ...a, items: a.items.map((it, j) => (j === i ? { ...it, ...parcial } : it)) }));

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const locales = validarEntradaLocal(b, productos);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;
    setEnviando(true);
    try {
      const r = await registrarEntrada(cuerpoDeEntrada(b, productos));
      const lotes = r.lotes.length;
      await onRegistrada(
        `Entrada registrada: ${lotes} ${lotes === 1 ? 'lote actualizado' : 'lotes actualizados'}.`,
      );
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa));
      if (!(causa instanceof ErrorApi))
        setError('No se pudo registrar la entrada. Intente de nuevo.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      titulo="Registrar entrada de mercancía"
      descripcion="La mercancía se suma a la sede activa. Una entrada no se edita: un error se corrige con un ajuste de inventario."
      ancho="ancho"
      onCerrar={onCerrar}
    >
      {errorCarga ? (
        <Notice
          variant="danger"
          title="No se pudieron cargar proveedores y productos"
          description={errorCarga}
        />
      ) : !proveedores ? (
        <Cargando texto="Cargando proveedores y productos…" />
      ) : (
        <form className={pantalla.formulario} onSubmit={enviar} noValidate>
          {error && (
            <Notice variant="danger" title="No se registró la entrada" description={error} />
          )}
          <div className={pantalla.rejilla}>
            <Campo etiqueta="Proveedor" obligatorio error={errores.proveedorId}>
              {(props) => (
                <select
                  {...props}
                  className="control"
                  value={b.proveedorId}
                  onChange={(e) => setB({ ...b, proveedorId: e.target.value })}
                >
                  <option value="">Elija…</option>
                  {proveedores.map((p) => (
                    <option key={p.proveedorId} value={p.proveedorId}>
                      {p.razonSocial}
                    </option>
                  ))}
                </select>
              )}
            </Campo>
            <Campo
              etiqueta="Documento del proveedor"
              obligatorio
              error={errores.documentoProveedor}
              ayuda="Factura o remisión."
            >
              {(props) => (
                <input
                  {...props}
                  className="control"
                  value={b.documentoProveedor}
                  onChange={(e) => setB({ ...b, documentoProveedor: e.target.value })}
                />
              )}
            </Campo>
            <Campo etiqueta="Observaciones" error={errores.observaciones}>
              {(props) => (
                <input
                  {...props}
                  className="control"
                  value={b.observaciones}
                  onChange={(e) => setB({ ...b, observaciones: e.target.value })}
                />
              )}
            </Campo>
          </div>

          {errores.items && <Notice variant="warning" title={errores.items} />}
          {b.items.map((item, i) => {
            const producto = productos.find((x) => x.productoId === item.productoId);
            const p = `items[${i}]`;
            return (
              <div key={i} className={styles.item} role="group" aria-label={`Ítem ${i + 1}`}>
                <div className={styles.itemCabecera}>
                  <p className={styles.itemTitulo}>Ítem {i + 1}</p>
                  {b.items.length > 1 && (
                    <Button
                      variant="secondary"
                      type="button"
                      aria-label={`Quitar ítem ${i + 1}`}
                      onClick={() =>
                        setB((a) => ({ ...a, items: a.items.filter((_, j) => j !== i) }))
                      }
                    >
                      Quitar
                    </Button>
                  )}
                </div>
                <div className={pantalla.rejilla}>
                  <Campo
                    etiqueta={`Producto (ítem ${i + 1})`}
                    obligatorio
                    error={errores[`${p}.productoId`]}
                  >
                    {(props) => (
                      <select
                        {...props}
                        className="control"
                        value={item.productoId}
                        onChange={(e) => cambiarItem(i, { productoId: e.target.value })}
                      >
                        <option value="">Elija…</option>
                        {productos.map((x) => (
                          <option key={x.productoId} value={x.productoId}>
                            {x.codigo} · {x.nombre}
                          </option>
                        ))}
                      </select>
                    )}
                  </Campo>
                  {producto?.manejaLote && (
                    <>
                      <Campo
                        etiqueta={`Código de lote (ítem ${i + 1})`}
                        obligatorio
                        error={errores[`${p}.codigoLote`]}
                      >
                        {(props) => (
                          <input
                            {...props}
                            className="control"
                            value={item.codigoLote}
                            onChange={(e) => cambiarItem(i, { codigoLote: e.target.value })}
                          />
                        )}
                      </Campo>
                      <Campo
                        etiqueta={`Vencimiento (ítem ${i + 1})`}
                        obligatorio
                        error={errores[`${p}.fechaVencimiento`]}
                        ayuda="AAAA-MM-DD"
                      >
                        {(props) => (
                          <input
                            {...props}
                            className="control"
                            placeholder="2027-09-30"
                            value={item.fechaVencimiento}
                            onChange={(e) => cambiarItem(i, { fechaVencimiento: e.target.value })}
                          />
                        )}
                      </Campo>
                    </>
                  )}
                  {producto && !producto.manejaLote && (
                    <p>Este producto no maneja lote: entra al lote «sin lote» de la sede.</p>
                  )}
                  <Campo
                    etiqueta={`Cantidad (ítem ${i + 1})`}
                    obligatorio
                    error={errores[`${p}.cantidad`]}
                    ayuda={producto ? `Unidad: ${producto.unidad.toLowerCase()}.` : undefined}
                  >
                    {(props) => (
                      <input
                        {...props}
                        className="control"
                        inputMode="decimal"
                        value={item.cantidad}
                        onChange={(e) => cambiarItem(i, { cantidad: e.target.value })}
                      />
                    )}
                  </Campo>
                  <Campo
                    etiqueta={`Costo unitario (ítem ${i + 1})`}
                    obligatorio
                    error={errores[`${p}.costoUnitario`]}
                  >
                    {(props) => (
                      <input
                        {...props}
                        className="control"
                        inputMode="decimal"
                        value={item.costoUnitario}
                        onChange={(e) => cambiarItem(i, { costoUnitario: e.target.value })}
                      />
                    )}
                  </Campo>
                </div>
              </div>
            );
          })}
          <div className={styles.acciones}>
            <Button
              variant="secondary"
              type="button"
              onClick={() => setB((a) => ({ ...a, items: [...a.items, itemVacio()] }))}
            >
              Agregar ítem
            </Button>
            <Button variant="secondary" type="button" onClick={onCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={enviando}>
              {enviando ? 'Guardando…' : 'Registrar entrada'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
