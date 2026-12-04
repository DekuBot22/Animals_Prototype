// Feature M4-003
// Feature M4-004: se vuelve a cargar sola al cambiar la sede activa.
// Pantalla «Entradas de mercancía» (/inventario/entradas): el auxiliar de farmacia (y el
// administrador) registra lo que llega de un proveedor a la sede activa y consulta las entradas ya
// registradas con su detalle. Una entrada no se edita ni se borra.
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  detalleDeEntrada,
  listarEntradas,
  type EntradaApi,
  type EntradaDetalleApi,
  type PaginaDeEntradas,
} from '../../api/entradas';
import { mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { Paginacion } from '../../components/ui/Paginacion';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { formatearCantidad, formatearImporte } from '../../lib/importes';
import { FormularioDeEntrada } from './FormularioDeEntrada';
import styles from './RegistrarEntradaDeMercancia.module.css';

const TAMANO_PAGINA = 20;

export function RegistrarEntradaDeMercanciaPage() {
  const { sesion } = useAuth();
  const sedeId = useSedeActiva();
  const [datos, setDatos] = useState<PaginaDeEntradas | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [filtro, setFiltro] = useState({ desde: '', hasta: '' });
  const [pagina, setPagina] = useState(1);
  const [formulario, setFormulario] = useState(false);
  const [detalle, setDetalle] = useState<EntradaDetalleApi | null>(null);
  const [errorDetalle, setErrorDetalle] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // Una respuesta que llega tarde, de una sede que ya no es la activa, no pisa a la actual.
  const ultima = useRef(0);

  // Al cambiar la sede: primera página, sin lo de la sede anterior y sin ventanas abiertas.
  useEffect(() => {
    setPagina(1);
    setDatos(null);
    setErrorCarga(null);
    setFormulario(false);
    setDetalle(null);
    setErrorDetalle(null);
    setAviso(null);
  }, [sedeId]);

  const cargar = useCallback(async () => {
    if (!sedeId) return;
    const numero = ++ultima.current;
    setErrorCarga(null);
    try {
      const respuesta = await listarEntradas({ ...filtro, pagina, tamanoPagina: TAMANO_PAGINA });
      if (numero === ultima.current) setDatos(respuesta);
    } catch (causa) {
      if (numero === ultima.current) setErrorCarga(mensajeDe(causa));
    }
  }, [sedeId, filtro, pagina]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  function aplicar(evento: FormEvent) {
    evento.preventDefault();
    setPagina(1);
    setFiltro({ desde, hasta });
  }

  async function registrada(texto: string) {
    setFormulario(false);
    setAviso(texto);
    setPagina(1);
    await cargar();
  }

  async function ver(e: EntradaApi) {
    setErrorDetalle(null);
    try {
      setDetalle(await detalleDeEntrada(e.entradaId));
    } catch (causa) {
      setErrorDetalle(mensajeDe(causa));
    }
  }

  const hayFiltros = filtro.desde !== '' || filtro.hasta !== '';

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <div>
          <h1 className={pantalla.titulo}>Entradas de mercancía</h1>
          <p className={tabla.secundario}>
            Lo que llega de un proveedor a la sede activa, con su lote, vencimiento y costo.
          </p>
        </div>
        <Button onClick={() => setFormulario(true)}>Registrar entrada</Button>
      </div>

      {aviso && <Notice variant="success" title={aviso} />}
      {errorDetalle && (
        <Notice variant="danger" title="No se pudo abrir la entrada" description={errorDetalle} />
      )}

      <form
        className={pantalla.filtros}
        onSubmit={aplicar}
        role="search"
        aria-label="Filtros de entradas"
      >
        <Campo etiqueta="Desde" ayuda="AAAA-MM-DD">
          {(props) => (
            <input
              {...props}
              className="control"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Hasta" ayuda="AAAA-MM-DD">
          {(props) => (
            <input
              {...props}
              className="control"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
            />
          )}
        </Campo>
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
      </form>

      {errorCarga ? (
        <ErrorDeCarga mensaje={errorCarga} onReintentar={() => void cargar()} />
      ) : !datos ? (
        <Cargando texto="Cargando entradas…" />
      ) : datos.total === 0 ? (
        hayFiltros ? (
          <Vacio titulo="Ninguna entrada coincide" descripcion="Pruebe con otras fechas." />
        ) : (
          <Vacio
            titulo="Todavía no hay entradas en esta sede"
            descripcion="Registre la primera cuando llegue mercancía."
          />
        )
      ) : (
        <Card>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Entradas de mercancía">
              <thead>
                <tr>
                  <th scope="col">Recibida</th>
                  <th scope="col">Proveedor</th>
                  <th scope="col">Documento</th>
                  <th scope="col">Ítems</th>
                  <th scope="col">Valor total</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((e) => (
                  <tr key={e.entradaId}>
                    <td>{formatearFechaHora(e.recibidaEn, sesion?.zonaHoraria)}</td>
                    <td>{e.proveedor}</td>
                    <td>{e.documentoProveedor}</td>
                    <td className={styles.numero}>{e.totalItems}</td>
                    <td className={styles.numero}>{formatearImporte(e.valorTotal)}</td>
                    <td>
                      <div className={styles.acciones}>
                        <Button
                          variant="secondary"
                          aria-label={`Ver detalle de ${e.documentoProveedor}`}
                          onClick={() => void ver(e)}
                        >
                          Ver detalle
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion
            pagina={datos.pagina}
            tamanoPagina={datos.tamanoPagina}
            total={datos.total}
            onCambiar={setPagina}
          />
        </Card>
      )}

      {formulario && (
        <FormularioDeEntrada onCerrar={() => setFormulario(false)} onRegistrada={registrada} />
      )}
      {detalle && (
        <Modal
          titulo={`Entrada ${detalle.documentoProveedor}`}
          descripcion={`${detalle.proveedor} · ${formatearFechaHora(detalle.recibidaEn, sesion?.zonaHoraria)}`}
          ancho="ancho"
          onCerrar={() => setDetalle(null)}
          acciones={<Button onClick={() => setDetalle(null)}>Cerrar</Button>}
        >
          {detalle.observaciones && <p>{detalle.observaciones}</p>}
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Ítems de la entrada">
              <thead>
                <tr>
                  <th scope="col">Producto</th>
                  <th scope="col">Lote</th>
                  <th scope="col">Vence</th>
                  <th scope="col">Cantidad</th>
                  <th scope="col">Costo</th>
                  <th scope="col">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {detalle.items.map((i) => (
                  <tr key={i.itemId}>
                    <td>{`${i.productoCodigo} · ${i.productoNombre}`}</td>
                    <td>{i.codigoLote === 'SIN-LOTE' ? 'Sin lote' : i.codigoLote}</td>
                    <td>{i.fechaVencimiento ?? '—'}</td>
                    <td className={styles.numero}>{formatearCantidad(i.cantidad)}</td>
                    <td className={styles.numero}>{formatearImporte(i.costoUnitario)}</td>
                    <td className={styles.numero}>{formatearImporte(i.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.numero}>Total: {formatearImporte(detalle.valorTotal)}</p>
        </Modal>
      )}
    </div>
  );
}
