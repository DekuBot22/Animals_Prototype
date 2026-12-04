// Feature M4-002
// Pantalla «Productos» (/configuracion/productos): el administrador mantiene el catálogo (alta,
// edición, archivado), consulta el historial de precios y define el stock mínimo por sede. Archivar no
// borra: el producto deja de ofrecerse y su kardex se conserva. M4 es el único dueño del precio.
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ErrorApi, mensajeDe } from '../../api/http';
import {
  CATEGORIAS,
  archivarProducto,
  listarProductos,
  type Categoria,
  type PaginaDeProductos,
  type ProductoApi,
} from '../../api/productos';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { Paginacion } from '../../components/ui/Paginacion';
import { Pill } from '../../components/ui/Pill';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearImporte } from '../../lib/importes';
import { FormularioDeProducto } from './FormularioDeProducto';
import styles from './GestionarProductos.module.css';
import { HistorialDePreciosModal } from './HistorialDePreciosModal';
import { StockMinimoModal } from './StockMinimoModal';
import { ETIQUETA_CATEGORIA, ETIQUETA_IMPUESTO, ETIQUETA_UNIDAD } from './productos-etiquetas';

const TAMANO_PAGINA = 20;
const siNo = (v: boolean) => (v ? 'Sí' : 'No');

type Ventana =
  | { tipo: 'formulario'; producto: ProductoApi | null }
  | { tipo: 'archivar'; producto: ProductoApi }
  | { tipo: 'historial'; producto: ProductoApi }
  | { tipo: 'minimo'; producto: ProductoApi };

export function GestionarProductosPage() {
  const { sesion } = useAuth();
  const [datos, setDatos] = useState<PaginaDeProductos | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [q, setQ] = useState('');
  const [categoria, setCategoria] = useState<Categoria | ''>('');
  const [archivados, setArchivados] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'warning'; texto: string } | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [archivando, setArchivando] = useState(false);

  const cargar = useCallback(async () => {
    setErrorCarga(null);
    try {
      setDatos(
        await listarProductos({
          q,
          categoria: categoria === '' ? undefined : categoria,
          incluirArchivados: archivados,
          pagina,
          tamanoPagina: TAMANO_PAGINA,
        }),
      );
    } catch (causa) {
      setErrorCarga(mensajeDe(causa));
    }
  }, [q, categoria, archivados, pagina]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  function buscar(evento: FormEvent) {
    evento.preventDefault();
    setPagina(1);
    setQ(busqueda.trim());
  }

  async function guardado(texto: string) {
    setVentana(null);
    setErrorAccion(null);
    setAviso({ tipo: 'success', texto });
    await cargar();
  }

  // Otra persona lo cambió: se muestra el aviso del servidor y se vuelve a leer.
  async function conflicto(texto: string) {
    setVentana(null);
    setAviso({ tipo: 'warning', texto });
    await cargar();
  }

  async function confirmarArchivado(p: ProductoApi) {
    setArchivando(true);
    setErrorAccion(null);
    try {
      await archivarProducto(p.productoId, p.version);
      await guardado(`Producto «${p.nombre}» archivado.`);
    } catch (causa) {
      if (causa instanceof ErrorApi && (causa.esConflictoDeVersion || causa.status === 404)) {
        await conflicto(causa.message);
      } else {
        setVentana(null);
        setErrorAccion(mensajeDe(causa));
      }
    } finally {
      setArchivando(false);
    }
  }

  const hayFiltros = q !== '' || categoria !== '' || archivados;

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <div>
          <h1 className={pantalla.titulo}>Productos</h1>
          <p className={tabla.secundario}>
            Catálogo de medicamentos, vacunas, insumos, alimentos y accesorios. Aquí se define el
            precio: atención, farmacia y caja usan los mismos datos.
          </p>
        </div>
        <Button onClick={() => setVentana({ tipo: 'formulario', producto: null })}>
          Nuevo producto
        </Button>
      </div>

      {aviso && <Notice variant={aviso.tipo} title={aviso.texto} />}
      {errorAccion && (
        <Notice variant="danger" title="No se pudo completar la acción" description={errorAccion} />
      )}

      <form
        className={pantalla.filtros}
        onSubmit={buscar}
        role="search"
        aria-label="Filtros de productos"
      >
        <Campo etiqueta="Buscar por código, nombre o presentación">
          {(props) => (
            <input
              {...props}
              className="control"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Categoría">
          {(props) => (
            <select
              {...props}
              className="control"
              value={categoria}
              onChange={(e) => {
                setPagina(1);
                setCategoria(e.target.value as Categoria | '');
              }}
            >
              <option value="">Todas</option>
              {CATEGORIAS.map((c) => (
                <option key={c} value={c}>
                  {ETIQUETA_CATEGORIA[c]}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <label className={styles.marca}>
          <input
            type="checkbox"
            checked={archivados}
            onChange={(e) => {
              setPagina(1);
              setArchivados(e.target.checked);
            }}
          />
          Incluir archivados
        </label>
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>

      {errorCarga ? (
        <ErrorDeCarga mensaje={errorCarga} onReintentar={() => void cargar()} />
      ) : !datos ? (
        <Cargando texto="Cargando productos…" />
      ) : datos.total === 0 ? (
        hayFiltros ? (
          <Vacio titulo="Ningún producto coincide" descripcion="Pruebe con otros filtros." />
        ) : (
          <Vacio
            titulo="Todavía no hay productos"
            descripcion="Registre el primer producto para poder recibir mercancía, dispensar y vender."
          />
        )
      ) : (
        <Card>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Productos">
              <thead>
                <tr>
                  <th scope="col">Código</th>
                  <th scope="col">Producto</th>
                  <th scope="col">Categoría</th>
                  <th scope="col">Unidad</th>
                  <th scope="col">Precio base</th>
                  <th scope="col">Impuesto</th>
                  <th scope="col">Receta</th>
                  <th scope="col">Cobro aparte</th>
                  <th scope="col">Lote</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((p) => (
                  <tr key={p.productoId} className={p.estado === 'ACTIVO' ? '' : tabla.inactiva}>
                    <td className={styles.codigo}>{p.codigo}</td>
                    <td>
                      {p.nombre}
                      <div className={tabla.secundario}>{p.presentacion}</div>
                    </td>
                    <td>{ETIQUETA_CATEGORIA[p.categoria]}</td>
                    <td>{ETIQUETA_UNIDAD[p.unidad]}</td>
                    <td className={styles.importe}>{formatearImporte(p.precioBase)}</td>
                    <td>{ETIQUETA_IMPUESTO[p.categoriaImpuesto]}</td>
                    <td>{siNo(p.requiereReceta)}</td>
                    <td>{siNo(p.facturableEnAtencion)}</td>
                    <td>{siNo(p.manejaLote)}</td>
                    <td>
                      <Pill
                        label={p.estado === 'ACTIVO' ? 'Activo' : 'Archivado'}
                        variant={p.estado === 'ACTIVO' ? 'success' : 'neutral'}
                      />
                    </td>
                    <td>
                      {p.estado === 'ACTIVO' ? (
                        <div className={styles.acciones}>
                          <Button
                            variant="secondary"
                            aria-label={`Editar ${p.nombre}`}
                            onClick={() => setVentana({ tipo: 'formulario', producto: p })}
                          >
                            Editar
                          </Button>
                          <Button
                            variant="secondary"
                            aria-label={`Stock mínimo de ${p.nombre}`}
                            onClick={() => setVentana({ tipo: 'minimo', producto: p })}
                          >
                            Stock mínimo
                          </Button>
                          <Button
                            variant="secondary"
                            aria-label={`Historial de precios de ${p.nombre}`}
                            onClick={() => setVentana({ tipo: 'historial', producto: p })}
                          >
                            Historial
                          </Button>
                          <Button
                            variant="secondary"
                            aria-label={`Archivar ${p.nombre}`}
                            onClick={() => setVentana({ tipo: 'archivar', producto: p })}
                          >
                            Archivar
                          </Button>
                        </div>
                      ) : (
                        <span className={tabla.secundario}>Archivado</span>
                      )}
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

      {ventana?.tipo === 'formulario' && (
        <FormularioDeProducto
          producto={ventana.producto}
          onCerrar={() => setVentana(null)}
          onGuardado={guardado}
          onConflicto={conflicto}
        />
      )}
      {ventana?.tipo === 'minimo' && (
        <StockMinimoModal
          producto={ventana.producto}
          sedesDelUsuario={sesion?.sedes ?? []}
          onCerrar={() => setVentana(null)}
          onGuardado={guardado}
          onConflicto={conflicto}
        />
      )}
      {ventana?.tipo === 'historial' && (
        <HistorialDePreciosModal
          producto={ventana.producto}
          zonaHoraria={sesion?.zonaHoraria}
          onCerrar={() => setVentana(null)}
        />
      )}
      {ventana?.tipo === 'archivar' && (
        <Modal
          titulo={`Archivar ${ventana.producto.nombre}`}
          descripcion="El producto deja de ofrecerse para entradas, dispensación y ventas nuevas. Su kardex y su historial se conservan; no se borra nada."
          onCerrar={() => setVentana(null)}
          acciones={
            <>
              <Button variant="secondary" onClick={() => setVentana(null)}>
                Cancelar
              </Button>
              <Button
                disabled={archivando}
                onClick={() => void confirmarArchivado(ventana.producto)}
              >
                {archivando ? 'Archivando…' : 'Archivar producto'}
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}
