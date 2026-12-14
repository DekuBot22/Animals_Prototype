// Feature M1-001
// Pantalla «Especies y vacunas» (/configuracion/especies): catálogo de especies y razas (US1) y
// esquema de vacunación por especie (US2). Solo la ve el administrador de la clínica.
import { useCallback, useEffect, useState } from 'react';
import {
  actualizarEspecie,
  actualizarRaza,
  listarEspecies,
  type EspecieApi,
  type RazaApi,
} from '../../api/catalogos';
import { mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import { Pill } from '../../components/ui/Pill';
import pantalla from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { EsquemaDeVacunacionEditor } from './EsquemaDeVacunacionEditor';
import { FormularioEspecie, FormularioRaza } from './FormulariosDeEspeciesYRazas';
import styles from './ConfigurarEspeciesYEsquemasDeVacunas.module.css';

type Ventana =
  | { tipo: 'especie'; especie: EspecieApi | null }
  | { tipo: 'raza'; raza: RazaApi | null };

export function ConfigurarEspeciesYEsquemasDeVacunasPage() {
  const [especies, setEspecies] = useState<EspecieApi[] | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [seleccionId, setSeleccionId] = useState<string | null>(null);
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'warning'; texto: string } | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setErrorCarga(null);
    try {
      const { items } = await listarEspecies();
      setEspecies(items);
      setSeleccionId((actual) =>
        actual && items.some((e) => e.especieId === actual)
          ? actual
          : (items[0]?.especieId ?? null),
      );
    } catch (causa) {
      setErrorCarga(mensajeDe(causa));
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const seleccionada = especies?.find((e) => e.especieId === seleccionId) ?? null;

  async function guardada(texto: string) {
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

  async function cambiarActiva(destino: { especie: EspecieApi } | { raza: RazaApi }) {
    setAviso(null);
    setErrorAccion(null);
    try {
      if ('especie' in destino) {
        const e = destino.especie;
        await actualizarEspecie(e.especieId, {
          nombre: e.nombre,
          activa: !e.activa,
          version: e.version,
        });
        setAviso({
          tipo: 'success',
          texto: e.activa ? 'Especie desactivada.' : 'Especie reactivada.',
        });
      } else {
        const r = destino.raza;
        await actualizarRaza(r.razaId, { nombre: r.nombre, activa: !r.activa, version: r.version });
        setAviso({ tipo: 'success', texto: r.activa ? 'Raza desactivada.' : 'Raza reactivada.' });
      }
    } catch (causa) {
      // Otra persona cambió el dato: se muestra el aviso y se vuelve a leer lo vigente.
      setErrorAccion(mensajeDe(causa));
    }
    await cargar();
  }

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <div>
          <h1 className={pantalla.titulo}>Especies y vacunas</h1>
          <p className={tabla.secundario}>
            Especies y razas que se pueden registrar y esquema de vacunación de cada especie.
          </p>
        </div>
        <Button onClick={() => setVentana({ tipo: 'especie', especie: null })}>
          Nueva especie
        </Button>
      </div>

      {aviso && <Notice variant={aviso.tipo} title={aviso.texto} />}
      {errorAccion && (
        <Notice variant="danger" title="No se pudo completar la acción" description={errorAccion} />
      )}

      {errorCarga ? (
        <ErrorDeCarga mensaje={errorCarga} onReintentar={() => void cargar()} />
      ) : !especies ? (
        <Cargando texto="Cargando especies…" />
      ) : especies.length === 0 ? (
        <Vacio
          titulo="Todavía no hay especies"
          descripcion="Cree la primera especie para poder registrar pacientes."
        />
      ) : (
        <div className={styles.maestroDetalle}>
          <Card>
            <div className={tabla.envoltura}>
              <table className={tabla.tabla} aria-label="Especies">
                <thead>
                  <tr>
                    <th scope="col">Especie</th>
                    <th scope="col">Código</th>
                    <th scope="col">Razas</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {especies.map((e) => (
                    <tr
                      key={e.especieId}
                      className={`${styles.fila} ${e.especieId === seleccionId ? styles.seleccionada : ''} ${e.activa ? '' : tabla.inactiva}`}
                      onClick={() => setSeleccionId(e.especieId)}
                    >
                      <td>
                        <button
                          type="button"
                          style={{
                            background: 'none',
                            border: 0,
                            padding: 0,
                            font: 'inherit',
                            color: 'inherit',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                          aria-pressed={e.especieId === seleccionId}
                          onClick={() => setSeleccionId(e.especieId)}
                        >
                          {e.nombre}
                        </button>
                      </td>
                      <td>{e.codigo}</td>
                      <td>{e.razas.filter((r) => r.activa).length}</td>
                      <td>
                        <Pill
                          label={e.activa ? 'Activa' : 'Inactiva'}
                          variant={e.activa ? 'success' : 'neutral'}
                        />
                      </td>
                      <td>
                        <div className={styles.acciones} onClick={(ev) => ev.stopPropagation()}>
                          <Button
                            variant="secondary"
                            aria-label={`Editar ${e.nombre}`}
                            onClick={() => setVentana({ tipo: 'especie', especie: e })}
                          >
                            Editar
                          </Button>
                          <Button
                            variant="secondary"
                            aria-label={`${e.activa ? 'Desactivar' : 'Reactivar'} ${e.nombre}`}
                            onClick={() => void cambiarActiva({ especie: e })}
                          >
                            {e.activa ? 'Desactivar' : 'Reactivar'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {seleccionada && (
            <>
              <Card>
                <div className={pantalla.cabecera}>
                  <h2 className={pantalla.subtitulo}>Razas de {seleccionada.nombre}</h2>
                  <Button
                    variant="secondary"
                    onClick={() => setVentana({ tipo: 'raza', raza: null })}
                  >
                    Nueva raza
                  </Button>
                </div>
                {seleccionada.razas.length === 0 ? (
                  <Vacio titulo="Esta especie no tiene razas" />
                ) : (
                  <div className={tabla.envoltura}>
                    <table className={tabla.tabla} aria-label={`Razas de ${seleccionada.nombre}`}>
                      <thead>
                        <tr>
                          <th scope="col">Raza</th>
                          <th scope="col">Estado</th>
                          <th scope="col">Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {seleccionada.razas.map((r) => (
                          <tr key={r.razaId} className={r.activa ? '' : tabla.inactiva}>
                            <td>{r.nombre}</td>
                            <td>
                              <Pill
                                label={r.activa ? 'Activa' : 'Inactiva'}
                                variant={r.activa ? 'success' : 'neutral'}
                              />
                            </td>
                            <td>
                              <div className={styles.acciones}>
                                <Button
                                  variant="secondary"
                                  aria-label={`Editar la raza ${r.nombre}`}
                                  onClick={() => setVentana({ tipo: 'raza', raza: r })}
                                >
                                  Editar
                                </Button>
                                <Button
                                  variant="secondary"
                                  aria-label={`${r.activa ? 'Desactivar' : 'Reactivar'} la raza ${r.nombre}`}
                                  onClick={() => void cambiarActiva({ raza: r })}
                                >
                                  {r.activa ? 'Desactivar' : 'Reactivar'}
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              <Card>
                <h2 className={pantalla.subtitulo}>
                  Esquema de vacunación de {seleccionada.nombre}
                </h2>
                <EsquemaDeVacunacionEditor especie={seleccionada} />
              </Card>
            </>
          )}
        </div>
      )}

      {ventana?.tipo === 'especie' && (
        <FormularioEspecie
          especie={ventana.especie}
          onCerrar={() => setVentana(null)}
          onGuardada={guardada}
          onConflicto={conflicto}
        />
      )}
      {ventana?.tipo === 'raza' && seleccionada && (
        <FormularioRaza
          especie={seleccionada}
          raza={ventana.raza}
          onCerrar={() => setVentana(null)}
          onGuardada={guardada}
          onConflicto={conflicto}
        />
      )}
    </div>
  );
}
