// Feature M1-002
// Pantalla «Servicios y tarifas» (/configuracion/servicios): catálogo de servicios clínicos con su
// precio base (US1), historial de precios y archivado definitivo (US2). Solo la ve el
// administrador de la clínica.
import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  CATEGORIAS,
  TAMANOS,
  archivarServicio,
  listarServicios,
  type PaginaDeServicios,
  type ServicioApi,
} from '../../api/servicios';
import { ErrorApi, mensajeDe } from '../../api/http';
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
import { formatearPesos } from '../../lib/importes';
import { ETIQUETA_CATEGORIA, ETIQUETA_IMPUESTO, ETIQUETA_TAMANO } from './etiquetasDeServicios';
import { FormularioDeServicio } from './FormularioDeServicio';
import { HistorialDePrecios } from './HistorialDePrecios';
import styles from './GestionarServiciosYPrecioBase.module.css';

const TAMANO_PAGINA = 20;

type Ventana =
  | { tipo: 'formulario'; servicio: ServicioApi | null }
  | { tipo: 'historial'; servicio: ServicioApi }
  | { tipo: 'archivar'; servicio: ServicioApi };

export function GestionarServiciosYPrecioBasePage() {
  const [datos, setDatos] = useState<PaginaDeServicios | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [q, setQ] = useState('');
  const [categoria, setCategoria] = useState('');
  const [incluirArchivados, setIncluirArchivados] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'warning'; texto: string } | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [archivando, setArchivando] = useState(false);

  const cargar = useCallback(async () => {
    setErrorCarga(null);
    try {
      setDatos(
        await listarServicios({
          q,
          categoria,
          incluirArchivados,
          pagina,
          tamanoPagina: TAMANO_PAGINA,
        }),
      );
    } catch (causa) {
      setErrorCarga(mensajeDe(causa));
    }
  }, [q, categoria, incluirArchivados, pagina]);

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

  async function conflicto(texto: string) {
    setVentana(null);
    setAviso({ tipo: 'warning', texto });
    await cargar();
  }

  async function confirmarArchivado(servicio: ServicioApi) {
    setArchivando(true);
    setErrorAccion(null);
    try {
      await archivarServicio(servicio.servicioId, servicio.version);
      await guardado(`Servicio «${servicio.nombre}» archivado.`);
    } catch (causa) {
      if (causa instanceof ErrorApi && (causa.esConflictoDeVersion || causa.status === 404)) {
        // Otra persona lo cambió o ya lo archivó: se muestra el aviso del servidor y se vuelve a leer.
        await conflicto(causa.message);
      } else {
        setVentana(null);
        setErrorAccion(mensajeDe(causa));
      }
    } finally {
      setArchivando(false);
    }
  }

  const hayFiltros = q !== '' || categoria !== '' || incluirArchivados;

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <div>
          <h1 className={pantalla.titulo}>Servicios y tarifas</h1>
          <p className={tabla.secundario}>
            Servicios clínicos con su duración, categoría de impuesto y precio base (opcionalmente
            por tamaño de la mascota).
          </p>
        </div>
        <Button onClick={() => setVentana({ tipo: 'formulario', servicio: null })}>
          Nuevo servicio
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
        aria-label="Filtros de servicios"
      >
        <Campo etiqueta="Buscar por código o nombre">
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
                setCategoria(e.target.value);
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
        <label className={pantalla.opcion}>
          <input
            type="checkbox"
            checked={incluirArchivados}
            onChange={(e) => {
              setPagina(1);
              setIncluirArchivados(e.target.checked);
            }}
          />
          Mostrar archivados
        </label>
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>

      {errorCarga ? (
        <ErrorDeCarga mensaje={errorCarga} onReintentar={() => void cargar()} />
      ) : !datos ? (
        <Cargando texto="Cargando servicios…" />
      ) : datos.total === 0 ? (
        hayFiltros ? (
          <Vacio titulo="Ningún servicio coincide" descripcion="Pruebe con otros filtros." />
        ) : (
          <Vacio
            titulo="Todavía no hay servicios"
            descripcion="Cree el primer servicio para que la agenda y la atención tengan qué ofrecer y cobrar."
          />
        )
      ) : (
        <Card>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Servicios">
              <thead>
                <tr>
                  <th scope="col">Código</th>
                  <th scope="col">Servicio</th>
                  <th scope="col">Categoría</th>
                  <th scope="col">Duración</th>
                  <th scope="col">Precio base</th>
                  <th scope="col">Por tamaño</th>
                  <th scope="col">Impuesto</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((s) => (
                  <tr key={s.servicioId} className={s.activo ? '' : tabla.inactiva}>
                    <td>{s.codigo}</td>
                    <td>
                      {s.nombre}
                      <div className={tabla.secundario}>
                        {s.agendable ? 'Agendable' : 'No agendable'}
                        {s.requiereConsentimiento ? ' · Requiere consentimiento' : ''}
                      </div>
                    </td>
                    <td>{ETIQUETA_CATEGORIA[s.categoria]}</td>
                    <td>{s.duracionMin} min</td>
                    <td className={styles.importe}>{formatearPesos(s.precioBase)}</td>
                    <td>
                      {TAMANOS.filter((t) => s.preciosPorTamano[t] !== undefined).length === 0 ? (
                        <span className={tabla.secundario}>—</span>
                      ) : (
                        <ul className={styles.porTamano}>
                          {TAMANOS.filter((t) => s.preciosPorTamano[t] !== undefined).map((t) => (
                            <li key={t}>
                              {ETIQUETA_TAMANO[t]}:{' '}
                              {formatearPesos(s.preciosPorTamano[t] as string)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td>{ETIQUETA_IMPUESTO[s.categoriaImpuesto]}</td>
                    <td>
                      <Pill
                        label={s.activo ? 'Activo' : 'Archivado'}
                        variant={s.activo ? 'success' : 'neutral'}
                      />
                    </td>
                    <td>
                      {s.activo && (
                        <div className={styles.acciones}>
                          <Button
                            variant="secondary"
                            aria-label={`Editar ${s.nombre}`}
                            onClick={() => setVentana({ tipo: 'formulario', servicio: s })}
                          >
                            Editar
                          </Button>
                          <Button
                            variant="secondary"
                            aria-label={`Historial de precios de ${s.nombre}`}
                            onClick={() => setVentana({ tipo: 'historial', servicio: s })}
                          >
                            Historial
                          </Button>
                          <Button
                            variant="secondary"
                            aria-label={`Archivar ${s.nombre}`}
                            onClick={() => setVentana({ tipo: 'archivar', servicio: s })}
                          >
                            Archivar
                          </Button>
                        </div>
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
        <FormularioDeServicio
          servicio={ventana.servicio}
          onCerrar={() => setVentana(null)}
          onGuardado={guardado}
          onConflicto={conflicto}
        />
      )}
      {ventana?.tipo === 'historial' && (
        <HistorialDePrecios servicio={ventana.servicio} onCerrar={() => setVentana(null)} />
      )}
      {ventana?.tipo === 'archivar' && (
        <Modal
          titulo={`Archivar ${ventana.servicio.nombre}`}
          descripcion="Archivar es definitivo: el servicio deja de ofrecerse en la agenda y en la atención y no se puede volver a activar. Para ofrecerlo otra vez cree uno nuevo (puede usar el mismo código). El historial de precios y las atenciones ya registradas se conservan."
          onCerrar={() => setVentana(null)}
          acciones={
            <>
              <Button variant="secondary" onClick={() => setVentana(null)}>
                Cancelar
              </Button>
              <Button
                disabled={archivando}
                onClick={() => void confirmarArchivado(ventana.servicio)}
              >
                {archivando ? 'Archivando…' : 'Archivar servicio'}
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}
