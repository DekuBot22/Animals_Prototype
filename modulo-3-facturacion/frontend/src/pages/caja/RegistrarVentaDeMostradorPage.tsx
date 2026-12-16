// Feature M3-008
import Decimal from 'decimal.js';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { consultarCaja } from '../../api/caja';
import type { AdquirienteOtro } from '../../api/facturas';
import { ErrorApi, mensajeDe } from '../../api/http';
import {
  buscarProductos,
  registrarVenta,
  type ProductoVenta,
  type VentaRegistrada,
} from '../../api/ventasMostrador';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import boton from '../../components/ui/Button.module.css';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import { formatearCantidad, formatearImporte } from '../../lib/importes';
import { RUTA_CAJA } from '../../lib/roles';
import { usarCarga } from '../facturas/usarCarga';

interface Linea {
  producto: ProductoVenta;
  cantidad: string;
}
function cantidadValida(valor: string) {
  return (
    /^\d+(\.\d{1,2})?$/.test(valor) &&
    new Decimal(valor).gt(0) &&
    new Decimal(valor).lte('99999999.99')
  );
}
function SinCaja() {
  return (
    <Notice variant="warning" title="No tiene una caja abierta en esta sede.">
      <Link to={RUTA_CAJA}>Ir a Mi caja</Link>
    </Notice>
  );
}
function Buscador({
  sedeId,
  lineas,
  agregar,
}: {
  sedeId: string;
  lineas: Linea[];
  agregar: (p: ProductoVenta) => void;
}) {
  const [texto, setTexto] = useState('');
  const [productos, setProductos] = useState<ProductoVenta[] | null>(null);
  const [error, setError] = useState('');
  const [buscando, setBuscando] = useState(false);
  async function buscar(e: FormEvent) {
    e.preventDefault();
    if (buscando || texto.trim().length < 2) return;
    setBuscando(true);
    setError('');
    setProductos(null);
    try {
      setProductos((await buscarProductos(sedeId, texto.trim())).items);
    } catch (fallo) {
      setError(mensajeDe(fallo));
    } finally {
      setBuscando(false);
    }
  }
  return (
    <Card className={styles.formulario}>
      <h2 className={styles.subtitulo}>Productos</h2>
      <form className={styles.filtros} onSubmit={buscar}>
        <Campo etiqueta="Buscar producto" ayuda="Escriba al menos dos caracteres.">
          {(p) => (
            <input
              {...p}
              className="control"
              value={texto}
              maxLength={100}
              disabled={buscando}
              onChange={(e) => setTexto(e.target.value)}
            />
          )}
        </Campo>
        <Button type="submit" disabled={buscando || texto.trim().length < 2}>
          Buscar
        </Button>
      </form>
      {buscando && <Cargando />}
      {error && <Notice variant="danger" title={error} />}
      {productos?.length === 0 && <p>No se encontraron productos.</p>}
      {productos?.map((p) => {
        const agregado = lineas.some((l) => l.producto.productoId === p.productoId);
        return (
          <div className={styles.cabecera} key={p.productoId}>
            <div>
              <strong>{p.nombre}</strong> · {p.codigo} · {p.presentacion}
              <p>
                {formatearImporte(p.precioBase)} por {p.unidad} · Existencia en sede{' '}
                {formatearCantidad(p.existenciaSede)}
              </p>
              {p.requiereReceta && <p>Requiere receta. Se entrega por Farmacia.</p>}
            </div>
            <Button
              variant="secondary"
              aria-label={'Agregar ' + p.nombre}
              disabled={agregado || p.requiereReceta || lineas.length >= 100}
              onClick={() => agregar(p)}
            >
              {agregado ? 'Agregado' : 'Agregar'}
            </Button>
          </div>
        );
      })}
    </Card>
  );
}

const campos = [
  ['numeroDocumento', 'Número de documento', 30, true],
  ['nombre', 'Nombre o razón social', 200, true],
  ['email', 'Correo electrónico', 254, false],
  ['direccion', 'Dirección', 200, false],
  ['ciudad', 'Ciudad', 100, false],
] as const;
function DatosOtro({
  otro,
  cambiar,
}: {
  otro: AdquirienteOtro;
  cambiar: (valor: AdquirienteOtro) => void;
}) {
  return (
    <div className={styles.rejilla}>
      <Campo obligatorio etiqueta="Tipo de documento">
        {(p) => (
          <select
            {...p}
            className="control"
            value={otro.tipoDocumento}
            onChange={(e) => cambiar({ ...otro, tipoDocumento: e.target.value })}
          >
            {['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'].map((tipo) => (
              <option key={tipo}>{tipo}</option>
            ))}
          </select>
        )}
      </Campo>
      {campos.map(([clave, nombre, max, obligatorio]) => (
        <Campo
          key={clave}
          etiqueta={nombre}
          obligatorio={obligatorio}
          ayuda={clave === 'email' ? 'Obligatorio para facturación electrónica.' : undefined}
        >
          {(p) => (
            <input
              {...p}
              className="control"
              type={clave === 'email' ? 'email' : 'text'}
              required={obligatorio}
              maxLength={max}
              value={otro[clave] ?? ''}
              onChange={(e) => cambiar({ ...otro, [clave]: e.target.value })}
            />
          )}
        </Campo>
      ))}
    </div>
  );
}

function VentaEnSede({ sedeId }: { sedeId: string }) {
  const caja = usarCarga(consultarCaja, []);
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [esOtro, setEsOtro] = useState(false);
  const [otro, setOtro] = useState<AdquirienteOtro>({
    tipo: 'OTRO',
    tipoDocumento: 'CC',
    nombre: '',
    numeroDocumento: '',
  });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [venta, setVenta] = useState<VentaRegistrada | null>(null);
  const lista = lineas.length > 0 && lineas.every((l) => cantidadValida(l.cantidad));
  async function vender(e: FormEvent) {
    e.preventDefault();
    if (enviando || !lista) return;
    setError('');
    setEnviando(true);
    try {
      const items = lineas.map(({ producto, cantidad }) => ({
        productoId: producto.productoId,
        cantidad,
      }));
      setVenta(await registrarVenta(sedeId, items, esOtro ? otro : { tipo: 'CONSUMIDOR_FINAL' }));
    } catch (fallo) {
      setError(mensajeDe(fallo));
      if (
        fallo instanceof ErrorApi &&
        (fallo.esConflictoDeVersion || fallo.codigoError === 'CAJA_NO_ABIERTA')
      )
        caja.recargar();
    } finally {
      setEnviando(false);
    }
  }
  if (venta) {
    const { factura, advertencias } = venta;
    return (
      <Card className={styles.formulario}>
        <Notice variant="success" title="Venta registrada" />
        <h2 className={styles.subtitulo}>Factura {factura.numero}</h2>
        <dl className={styles.datos}>
          <dt>Total</dt>
          <dd>{formatearImporte(factura.total)}</dd>
          <dt>Saldo</dt>
          <dd>{formatearImporte(factura.saldo)}</dd>
        </dl>
        {advertencias.map((a) => (
          <Notice
            key={a.productoId}
            variant="warning"
            title={
              'Existencia insuficiente para ' +
              lineas.find((l) => l.producto.productoId === a.productoId)?.producto.nombre
            }
          />
        ))}
        <div>
          <Link
            className={boton.button + ' ' + boton.primary}
            to={'/caja/facturas/' + factura.facturaId + '/pago'}
          >
            Cobrar
          </Link>
        </div>
      </Card>
    );
  }
  if (caja.error) return <ErrorDeCarga mensaje={caja.error} onReintentar={caja.recargar} />;
  if (!caja.datos) return <Cargando />;
  if (caja.datos.sesion?.sedeId !== sedeId) return <SinCaja />;
  return (
    <fieldset disabled={enviando} className={styles.grupo}>
      <Buscador
        sedeId={sedeId}
        lineas={lineas}
        agregar={(producto) => setLineas((prev) => [...prev, { producto, cantidad: '1' }])}
      />
      <form className={styles.formulario} onSubmit={vender}>
        <Card className={styles.formulario}>
          <h2 className={styles.subtitulo}>Detalle de la venta</h2>
          {!lineas.length && <p>Agregue un producto para empezar la venta.</p>}
          {lineas.length === 100 && <p>La venta admite hasta 100 productos.</p>}
          {lineas.map(({ producto: p, cantidad }, i) => {
            const valida = cantidadValida(cantidad);
            return (
              <div className={styles.bloque} key={p.productoId}>
                <div className={styles.cabecera}>
                  <div>
                    <strong>{p.nombre}</strong>
                    <p>
                      {formatearImporte(p.precioBase)} por {p.unidad}
                    </p>
                  </div>
                  <Campo
                    etiqueta={'Cantidad de ' + p.nombre}
                    error={
                      valida
                        ? undefined
                        : 'Indique una cantidad positiva de hasta 99999999.99 con máximo dos decimales.'
                    }
                  >
                    {(props) => (
                      <input
                        {...props}
                        className="control"
                        inputMode="decimal"
                        value={cantidad}
                        onChange={(e) =>
                          setLineas(
                            lineas.map((l, j) =>
                              i === j ? { ...l, cantidad: e.target.value } : l,
                            ),
                          )
                        }
                      />
                    )}
                  </Campo>
                  <Button
                    variant="secondary"
                    aria-label={'Quitar ' + p.nombre}
                    onClick={() =>
                      setLineas(lineas.filter((l) => l.producto.productoId !== p.productoId))
                    }
                  >
                    Quitar
                  </Button>
                </div>
                {valida && new Decimal(p.existenciaSede).lt(cantidad) && (
                  <Notice
                    variant="warning"
                    title={'Existencia insuficiente para ' + p.nombre}
                    description="Puede continuar si el cliente tiene el producto."
                  />
                )}
              </div>
            );
          })}
        </Card>
        <Card className={styles.formulario}>
          <fieldset className={styles.grupo}>
            <legend>Adquiriente</legend>
            <label className={styles.opcion}>
              <input
                type="radio"
                name="adquiriente"
                checked={!esOtro}
                onChange={() => setEsOtro(false)}
              />
              Consumidor final
            </label>
            <label className={styles.opcion}>
              <input
                type="radio"
                name="adquiriente"
                checked={esOtro}
                onChange={() => setEsOtro(true)}
              />
              Otro
            </label>
          </fieldset>
          {esOtro && <DatosOtro otro={otro} cambiar={setOtro} />}
          {error && <Notice variant="danger" title={error} />}
          <div>
            <Button type="submit" disabled={!lista || enviando}>
              {enviando ? 'Facturando…' : 'Vender y facturar'}
            </Button>
          </div>
        </Card>
      </form>
    </fieldset>
  );
}

export function RegistrarVentaDeMostradorPage() {
  const sedeId = useSedeActiva();
  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Venta de mostrador</h1>
      {sedeId ? (
        <VentaEnSede key={sedeId} sedeId={sedeId} />
      ) : (
        <Notice variant="warning" title="Seleccione una sede para vender." />
      )}
    </div>
  );
}
