// Feature M4-004
// Feature M4-005 (cada lote lleva «Ajustar», que abre «Existencias · Ajustar»)
// Pantalla «Existencias y kardex» (/inventario): el auxiliar de farmacia (y el administrador) ve cuánto
// hay de cada producto en la sede activa y en qué lotes, y abre el kardex de un producto. «Existencia
// disponible» = suma de los lotes no vencidos (con los negativos y «sin lote»); los vencidos se
// muestran aparte, señalados, y no suman. Se vuelve a cargar sola al cambiar la sede activa.
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  listarExistencias,
  type ExistenciaApi,
  type LoteConsultadoApi,
  type Pagina,
} from '../../api/existencias';
import { mensajeDe } from '../../api/http';
import { CATEGORIAS, type Categoria } from '../../api/productos';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import pantalla from '../../components/ui/Pantalla.module.css';
import { Paginacion } from '../../components/ui/Paginacion';
import { Notice } from '../../components/ui/Notice';
import { Pill } from '../../components/ui/Pill';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFecha } from '../../lib/fechas';
import { useAuth } from '../../auth/AuthContext';
import { ETIQUETA_CATEGORIA, ETIQUETA_UNIDAD } from '../catalogo/productos-etiquetas';
import styles from './ConsultarExistenciasYKardex.module.css';
import { cantidadConSigno, nombreDeLote } from './existencias-etiquetas';
import { KardexModal } from './KardexModal';
import { RegistrarAjusteDeInventario } from './RegistrarAjusteDeInventario';

const TAMANO_PAGINA = 20;

export function ConsultarExistenciasYKardexPage() {
  const { sesion } = useAuth();
  const sedeId = useSedeActiva();
  const zona = sesion?.zonaHoraria;
  const [datos, setDatos] = useState<Pagina<ExistenciaApi> | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [categoria, setCategoria] = useState<Categoria | ''>('');
  const [soloBajoMinimo, setSoloBajoMinimo] = useState(false);
  const [filtroTexto, setFiltroTexto] = useState('');
  const [pagina, setPagina] = useState(1);
  const [kardex, setKardex] = useState<{ producto: ExistenciaApi; sedeId: string | null } | null>(
    null,
  );
  const [ajuste, setAjuste] = useState<{
    producto: ExistenciaApi;
    lote?: LoteConsultadoApi;
    sedeId: string | null;
  } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // Una respuesta que llega tarde, de una sede que ya no es la activa, no pisa a la actual.
  const ultima = useRef(0);

  // Al cambiar la sede: primera página, sin datos de la anterior y sin el kardex abierto.
  useEffect(() => {
    setPagina(1);
    setDatos(null);
    setErrorCarga(null);
    setAviso(null);
  }, [sedeId]);

  const cargar = useCallback(async () => {
    if (!sedeId) return;
    const numero = ++ultima.current;
    setErrorCarga(null);
    try {
      const respuesta = await listarExistencias({
        q: filtroTexto,
        categoria,
        soloBajoMinimo,
        pagina,
        tamanoPagina: TAMANO_PAGINA,
      });
      if (numero === ultima.current) setDatos(respuesta);
    } catch (causa) {
      if (numero === ultima.current) setErrorCarga(mensajeDe(causa));
    }
  }, [sedeId, filtroTexto, categoria, soloBajoMinimo, pagina]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  function buscar(evento: FormEvent) {
    evento.preventDefault();
    setPagina(1);
    setFiltroTexto(texto.trim());
  }

  const hayFiltros = filtroTexto !== '' || categoria !== '' || soloBajoMinimo;
  const ajusteAbierto = ajuste && ajuste.sedeId === sedeId ? ajuste : null;
  const boton = (p: ExistenciaApi, l: LoteConsultadoApi) => (
    <Button
      variant="secondary"
      aria-label={`Ajustar lote ${nombreDeLote(l.codigoLote)} de ${p.nombre}`}
      onClick={() => {
        setAviso(null);
        setAjuste({ producto: p, lote: l, sedeId });
      }}
    >
      Ajustar
    </Button>
  );
  async function ajustado(mensaje: string) {
    setAjuste(null);
    setAviso(mensaje);
    await cargar();
  }
  const kardexAbierto = kardex && kardex.sedeId === sedeId ? kardex.producto : null;

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <div>
          <h1 className={pantalla.titulo}>Existencias y kardex</h1>
          <p className={tabla.secundario}>
            La existencia disponible suma los lotes que no han vencido (con los negativos y «sin
            lote»). Los lotes vencidos se muestran aparte y no suman.
          </p>
        </div>
      </div>

      <form
        className={pantalla.filtros}
        onSubmit={buscar}
        role="search"
        aria-label="Filtros de existencias"
      >
        <Campo etiqueta="Buscar" ayuda="Código, nombre o presentación">
          {(props) => (
            <input
              {...props}
              className="control"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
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
            checked={soloBajoMinimo}
            onChange={(e) => {
              setPagina(1);
              setSoloBajoMinimo(e.target.checked);
            }}
          />
          Solo bajo el mínimo
        </label>
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>

      {aviso && <Notice variant="success" title={aviso} />}

      {errorCarga ? (
        <ErrorDeCarga mensaje={errorCarga} onReintentar={() => void cargar()} />
      ) : !datos ? (
        <Cargando texto="Cargando existencias…" />
      ) : datos.total === 0 ? (
        hayFiltros ? (
          <Vacio titulo="Ningún producto coincide" descripcion="Pruebe con otros filtros." />
        ) : (
          <Vacio
            titulo="Todavía no hay productos en el catálogo"
            descripcion="Cuando el administrador cree productos y se registre una entrada, aparecerán aquí."
          />
        )
      ) : (
        <Card>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Existencias de la sede">
              <thead>
                <tr>
                  <th scope="col">Producto</th>
                  <th scope="col">Mínimo</th>
                  <th scope="col">Existencia disponible</th>
                  <th scope="col">Lotes (vence primero, sale primero)</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((p) => {
                  const vigentes = p.lotes.filter((l) => !l.vencido);
                  const vencidos = p.lotes.filter((l) => l.vencido);
                  return (
                    <tr key={p.productoId}>
                      <td>
                        {p.codigo} · {p.nombre}
                        <div className={tabla.secundario}>
                          {ETIQUETA_UNIDAD[p.unidad as keyof typeof ETIQUETA_UNIDAD] ?? p.unidad}
                        </div>
                      </td>
                      <td className={styles.numero}>{cantidadConSigno(p.stockMinimo)}</td>
                      <td className={styles.numero}>
                        <span className={p.bajoMinimo ? styles.bajo : undefined}>
                          {cantidadConSigno(p.existencia)}
                        </span>
                        {p.bajoMinimo && (
                          <div>
                            <Pill label="Bajo el mínimo" variant="warning" />
                          </div>
                        )}
                      </td>
                      <td>
                        {p.lotes.length === 0 ? (
                          <span className={tabla.secundario}>Sin lotes con existencia</span>
                        ) : (
                          <>
                            <ul className={styles.lotes} aria-label={`Lotes de ${p.nombre}`}>
                              {vigentes.map((l) => (
                                <li key={l.loteId} className={styles.lote}>
                                  <span>{nombreDeLote(l.codigoLote)}</span>
                                  <span className={tabla.secundario}>
                                    {l.fechaVencimiento
                                      ? `vence ${formatearFecha(`${l.fechaVencimiento}T12:00:00Z`, 'UTC')}`
                                      : 'no vence'}
                                  </span>
                                  <span className={l.negativo ? styles.negativo : undefined}>
                                    {cantidadConSigno(l.cantidadDisponible)}
                                  </span>
                                  {l.negativo && (
                                    <Pill label="Negativo: ajustar" variant="warning" />
                                  )}
                                  {boton(p, l)}
                                </li>
                              ))}
                            </ul>
                            {vencidos.length > 0 && (
                              <div className={styles.seccionVencidos}>
                                <p className={tabla.secundario}>Vencidos (no suman)</p>
                                <ul
                                  className={styles.lotes}
                                  aria-label={`Lotes vencidos de ${p.nombre}`}
                                >
                                  {vencidos.map((l) => (
                                    <li key={l.loteId} className={styles.lote}>
                                      <span className={styles.vencido}>
                                        {nombreDeLote(l.codigoLote)}
                                      </span>
                                      <span className={tabla.secundario}>
                                        venció{' '}
                                        {l.fechaVencimiento &&
                                          formatearFecha(`${l.fechaVencimiento}T12:00:00Z`, 'UTC')}
                                      </span>
                                      <span>{cantidadConSigno(l.cantidadDisponible)}</span>
                                      <Pill label="Vencido" variant="warning" />
                                      {boton(p, l)}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </>
                        )}
                      </td>
                      <td>
                        <div className={styles.acciones}>
                          <Button
                            variant="secondary"
                            aria-label={`Ajustar otro lote de ${p.nombre}`}
                            onClick={() => {
                              setAviso(null);
                              setAjuste({ producto: p, sedeId });
                            }}
                          >
                            Otro lote
                          </Button>
                          <Button
                            variant="secondary"
                            aria-label={`Ver kardex de ${p.nombre}`}
                            onClick={() => setKardex({ producto: p, sedeId })}
                          >
                            Ver kardex
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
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

      {ajusteAbierto && (
        <RegistrarAjusteDeInventario
          producto={ajusteAbierto.producto}
          lote={ajusteAbierto.lote}
          onCerrar={() => setAjuste(null)}
          onRegistrado={ajustado}
        />
      )}

      {kardexAbierto && (
        <KardexModal producto={kardexAbierto} zonaHoraria={zona} onCerrar={() => setKardex(null)} />
      )}
    </div>
  );
}
