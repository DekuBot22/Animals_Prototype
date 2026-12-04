// Feature M4-002
// Formulario en ventana de «Productos»: producto nuevo o edición (el código no se edita). El precio se
// escribe como texto decimal con punto (`1200` o `1200.50`) y se envía tal cual, sin pasar por número.
// Medicamento y vacuna siempre manejan lote: la casilla queda marcada y bloqueada.
import { FormEvent, useEffect, useState } from 'react';
import { ErrorApi, mensajeDe } from '../../api/http';
import {
  CATEGORIAS,
  CATEGORIAS_DE_IMPUESTO,
  UNIDADES,
  crearProducto,
  editarProducto,
  type Categoria,
  type CategoriaImpuesto,
  type CuerpoDeProducto,
  type ProductoApi,
  type Unidad,
} from '../../api/productos';
import { listarProveedores, type ProveedorApi } from '../../api/proveedores';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { conDosDecimales, esDecimalValido } from '../../lib/importes';
import {
  ETIQUETA_CATEGORIA,
  ETIQUETA_IMPUESTO,
  ETIQUETA_UNIDAD,
  manejaLoteSiempre,
} from './productos-etiquetas';

export interface Borrador {
  codigo: string;
  nombre: string;
  presentacion: string;
  categoria: Categoria;
  unidad: Unidad;
  requiereReceta: boolean;
  facturableEnAtencion: boolean;
  manejaLote: boolean;
  precioBase: string;
  categoriaImpuesto: CategoriaImpuesto;
  proveedorPreferidoId: string;
}

const PATRON_CODIGO = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function borradorDe(p: ProductoApi | null): Borrador {
  return {
    codigo: p?.codigo ?? '',
    nombre: p?.nombre ?? '',
    presentacion: p?.presentacion ?? '',
    categoria: p?.categoria ?? 'MEDICAMENTO',
    unidad: p?.unidad ?? 'UNIDAD',
    requiereReceta: p?.requiereReceta ?? true,
    facturableEnAtencion: p?.facturableEnAtencion ?? true,
    manejaLote: p?.manejaLote ?? true,
    precioBase: p?.precioBase ?? '',
    categoriaImpuesto: p?.categoriaImpuesto ?? 'GENERAL',
    proveedorPreferidoId: p?.proveedorPreferidoId ?? '',
  };
}

/** Reglas del backend (FR-002), para marcar el campo antes de enviar. */
export function validarProducto(b: Borrador, esNuevo: boolean): Record<string, string> {
  const errores: Record<string, string> = {};
  if (esNuevo) {
    const codigo = b.codigo.trim();
    if (!codigo) errores.codigo = 'Escriba el código.';
    else if (codigo.length > 40) errores.codigo = 'Máximo 40 caracteres.';
    else if (!PATRON_CODIGO.test(codigo))
      errores.codigo = 'Use letras, números, punto, guion o guion bajo.';
  }
  if (!b.nombre.trim()) errores.nombre = 'Escriba el nombre.';
  else if (b.nombre.trim().length > 200) errores.nombre = 'Máximo 200 caracteres.';
  if (!b.presentacion.trim()) errores.presentacion = 'Escriba la presentación.';
  else if (b.presentacion.trim().length > 100) errores.presentacion = 'Máximo 100 caracteres.';
  if (!esDecimalValido(b.precioBase)) {
    errores.precioBase =
      'Escriba un precio de 0 en adelante, con punto y máximo 2 decimales (por ejemplo 1200 o 1200.50).';
  }
  return errores;
}

export function cuerpoDe(b: Borrador): CuerpoDeProducto {
  return {
    nombre: b.nombre.trim(),
    presentacion: b.presentacion.trim(),
    categoria: b.categoria,
    unidad: b.unidad,
    requiereReceta: b.requiereReceta,
    facturableEnAtencion: b.facturableEnAtencion,
    manejaLote: manejaLoteSiempre(b.categoria) ? true : b.manejaLote,
    precioBase: conDosDecimales(b.precioBase),
    categoriaImpuesto: b.categoriaImpuesto,
    proveedorPreferidoId: b.proveedorPreferidoId === '' ? null : b.proveedorPreferidoId,
  };
}

interface Props {
  /** Nulo = producto nuevo. */
  producto: ProductoApi | null;
  onCerrar(): void;
  /** Se guardó: la pantalla muestra el aviso y vuelve a cargar. */
  onGuardado(mensaje: string): Promise<void>;
  /** Otra persona cambió el dato: la pantalla muestra el aviso del servidor y vuelve a cargar. */
  onConflicto(mensaje: string): Promise<void>;
}

export function FormularioDeProducto({ producto, onCerrar, onGuardado, onConflicto }: Props) {
  const [b, setB] = useState<Borrador>(() => borradorDe(producto));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [proveedores, setProveedores] = useState<ProveedorApi[]>([]);

  const esNuevo = producto === null;
  const cambiar = (parcial: Partial<Borrador>) => setB((actual) => ({ ...actual, ...parcial }));

  // Proveedores activos para elegir el preferido; si falla la carga, el producto se guarda sin él.
  useEffect(() => {
    let vivo = true;
    listarProveedores({ activo: true, tamanoPagina: 100 })
      .then((pagina) => vivo && setProveedores(pagina.items))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, []);

  function elegirCategoria(categoria: Categoria) {
    // Al crear, el medicamento pide receta por defecto; el lote lo impone la categoría.
    cambiar({
      categoria,
      ...(esNuevo ? { requiereReceta: categoria === 'MEDICAMENTO' } : {}),
      ...(manejaLoteSiempre(categoria) ? { manejaLote: true } : {}),
    });
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const locales = validarProducto(b, esNuevo);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;

    setEnviando(true);
    try {
      if (producto) {
        await editarProducto(producto.productoId, { ...cuerpoDe(b), version: producto.version });
        await onGuardado('Producto actualizado.');
      } else {
        await crearProducto({ codigo: b.codigo.trim(), ...cuerpoDe(b) });
        await onGuardado('Producto creado.');
      }
    } catch (causa) {
      const delServidor = erroresPorCampo(causa);
      if (causa instanceof ErrorApi && causa.codigoError === 'CODIGO_PRODUCTO_DUPLICADO') {
        delServidor.codigo = 'Ya existe un producto con este código.';
      }
      if (causa instanceof ErrorApi && causa.codigoError === 'PRECIO_INVALIDO') {
        delServidor.precioBase = 'El precio no es válido.';
      }
      if (causa instanceof ErrorApi && causa.codigoError === 'CAMBIO_NO_PERMITIDO') {
        delServidor.unidad = 'Con movimientos no se cambia la unidad ni el manejo de lote.';
      }
      if (causa instanceof ErrorApi && causa.codigoError === 'PROVEEDOR_NO_ENCONTRADO') {
        delServidor.proveedorPreferidoId = 'El proveedor ya no existe.';
      }
      setErrores(delServidor);
      setError(mensajeDe(causa));
      if (causa instanceof ErrorApi && causa.esConflictoDeVersion) await onConflicto(causa.message);
    } finally {
      setEnviando(false);
    }
  }

  const texto = (campo: 'codigo' | 'nombre' | 'presentacion' | 'precioBase', desactivado = false) =>
    function Control(props: object) {
      return (
        <input
          {...props}
          className="control"
          disabled={desactivado}
          value={b[campo]}
          onChange={(e) => cambiar({ [campo]: e.target.value } as Partial<Borrador>)}
        />
      );
    };

  const casilla = (
    campo: 'requiereReceta' | 'facturableEnAtencion' | 'manejaLote',
    etiqueta: string,
    desactivado = false,
  ) => (
    <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <input
        type="checkbox"
        checked={b[campo]}
        disabled={desactivado}
        onChange={(e) => cambiar({ [campo]: e.target.checked } as Partial<Borrador>)}
      />
      {etiqueta}
    </label>
  );

  const loteObligatorio = manejaLoteSiempre(b.categoria);

  return (
    <Modal
      titulo={producto ? `Editar ${producto.nombre}` : 'Nuevo producto'}
      descripcion={
        producto
          ? 'El código no se puede cambiar. Un cambio de precio o de impuesto queda en el historial.'
          : 'El código es único en la clínica.'
      }
      ancho="ancho"
      onCerrar={onCerrar}
    >
      <form className={pantalla.formulario} onSubmit={enviar} noValidate>
        <div className={pantalla.rejilla}>
          <Campo
            etiqueta="Código"
            obligatorio
            error={errores.codigo}
            ayuda={esNuevo ? 'Por ejemplo AMX-250.' : undefined}
          >
            {texto('codigo', !esNuevo)}
          </Campo>
          <Campo etiqueta="Nombre" obligatorio error={errores.nombre}>
            {texto('nombre')}
          </Campo>
          <Campo etiqueta="Presentación" obligatorio error={errores.presentacion}>
            {texto('presentacion')}
          </Campo>
          <Campo etiqueta="Categoría" obligatorio error={errores.categoria}>
            {(props) => (
              <select
                {...props}
                className="control"
                value={b.categoria}
                onChange={(e) => elegirCategoria(e.target.value as Categoria)}
              >
                {CATEGORIAS.map((c) => (
                  <option key={c} value={c}>
                    {ETIQUETA_CATEGORIA[c]}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Unidad" obligatorio error={errores.unidad}>
            {(props) => (
              <select
                {...props}
                className="control"
                value={b.unidad}
                onChange={(e) => cambiar({ unidad: e.target.value as Unidad })}
              >
                {UNIDADES.map((u) => (
                  <option key={u} value={u}>
                    {ETIQUETA_UNIDAD[u]}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo
            etiqueta="Precio base"
            obligatorio
            error={errores.precioBase}
            ayuda="Con punto decimal y máximo 2 decimales."
          >
            {texto('precioBase')}
          </Campo>
          <Campo etiqueta="Categoría de impuesto" obligatorio error={errores.categoriaImpuesto}>
            {(props) => (
              <select
                {...props}
                className="control"
                value={b.categoriaImpuesto}
                onChange={(e) =>
                  cambiar({ categoriaImpuesto: e.target.value as CategoriaImpuesto })
                }
              >
                {CATEGORIAS_DE_IMPUESTO.map((i) => (
                  <option key={i} value={i}>
                    {ETIQUETA_IMPUESTO[i]}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Proveedor preferido" error={errores.proveedorPreferidoId}>
            {(props) => (
              <select
                {...props}
                className="control"
                value={b.proveedorPreferidoId}
                onChange={(e) => cambiar({ proveedorPreferidoId: e.target.value })}
              >
                <option value="">Sin proveedor preferido</option>
                {proveedores.map((p) => (
                  <option key={p.proveedorId} value={p.proveedorId}>
                    {p.razonSocial}
                  </option>
                ))}
                {producto?.proveedorPreferidoId &&
                  !proveedores.some((p) => p.proveedorId === producto.proveedorPreferidoId) && (
                    <option value={producto.proveedorPreferidoId}>
                      Proveedor actual (inactivo)
                    </option>
                  )}
              </select>
            )}
          </Campo>
        </div>

        <div>
          {casilla('requiereReceta', 'Requiere receta')}
          {casilla('facturableEnAtencion', 'Se cobra aparte cuando se usa en una atención')}
          {casilla(
            'manejaLote',
            loteObligatorio ? 'Maneja lote (siempre en medicamentos y vacunas)' : 'Maneja lote',
            loteObligatorio,
          )}
          {errores.manejaLote && <Notice variant="danger" title={errores.manejaLote} />}
        </div>

        {error && (
          <Notice variant="danger" title="No se pudo guardar el producto" description={error} />
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar producto'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
