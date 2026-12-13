// Feature M2-013
// Feature M2-014
// Feature M2-015
import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  consultarTablero,
  consultarDetalleHospitalizacion,
  type JaulaDelTablero,
  type TableroHospitalizacion,
  type DetalleHospitalizacion,
} from '../../api/hospitalizacion';
import { mensajeDe } from '../../api/http';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import estilos from '../../components/ui/Pantalla.module.css';
import { Pill } from '../../components/ui/Pill';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { RUTA_TABLERO_HOSPITALIZACION } from '../../lib/roles';
import { AREAS, CATEGORIAS, ESTADOS } from './etiquetas-jaulas';
import { HistorialHospitalizaciones } from './HistorialHospitalizaciones';
import estilosTablero from './TableroHospitalizacion.module.css';
import { TrasladarDeJaula } from './components/TrasladarDeJaula';

interface Props {
  zona: string;
  esVeterinario: boolean;
  puedeVerHistorial: boolean;
  puedeVerAlta?: boolean;
}

const REFRESCO_MS = 60_000;

export function ConsultarTableroDeHospitalizacionPage({
  zona,
  esVeterinario,
  puedeVerHistorial,
  puedeVerAlta,
}: Props) {
  const sede = useSedeActiva();
  return (
    <div className={estilos.pagina}>
      <h1 className={estilos.titulo}>Tablero de hospitalización</h1>
      <Fragment key={sede ?? ''}>
        {sede ? (
          <TableroDeSede
            sede={sede}
            zona={zona}
            esVeterinario={esVeterinario}
            puedeVerAlta={puedeVerAlta}
          />
        ) : (
          <Vacio titulo="Seleccione una sede para consultar el tablero." />
        )}
        {puedeVerHistorial ? (
          <HistorialHospitalizaciones sede={sede ?? undefined} zona={zona} />
        ) : null}
      </Fragment>
    </div>
  );
}

function TableroDeSede({
  sede,
  zona,
  esVeterinario,
  puedeVerAlta,
}: Pick<Props, 'zona' | 'esVeterinario' | 'puedeVerAlta'> & { sede: string }) {
  const [tablero, setTablero] = useState<TableroHospitalizacion>();
  const [error, setError] = useState<string>();
  const [recarga, setRecarga] = useState(0);
  const [seleccion, setSeleccion] = useState<{ id: string; nombre: string }>();
  const [traslado, setTraslado] = useState<NonNullable<JaulaDelTablero['ocupante']>>();

  function recargarTablero() {
    setRecarga((actual) => actual + 1);
  }

  useEffect(() => {
    let vigente = true;
    let pendiente = false;
    async function cargar() {
      if (pendiente) return;
      pendiente = true;
      try {
        const datos = await consultarTablero(sede);
        if (!vigente) return;
        setTablero(datos);
        setError(undefined);
      } catch (fallo) {
        if (vigente) setError(mensajeDe(fallo));
      } finally {
        pendiente = false;
      }
    }
    void cargar();
    const intervalo = window.setInterval(() => void cargar(), REFRESCO_MS);
    return () => {
      vigente = false;
      window.clearInterval(intervalo);
    };
  }, [sede, recarga]);

  return (
    <>
      {error ? (
        <ErrorDeCarga
          titulo="No se pudo consultar el tablero"
          mensaje={error}
          onReintentar={() => setRecarga((actual) => actual + 1)}
        />
      ) : null}
      {!tablero && !error ? <Cargando texto="Cargando tablero…" /> : null}
      {tablero?.areas.length === 0 ? (
        <Vacio titulo="No hay jaulas para mostrar en esta sede." />
      ) : null}
      {tablero?.areas.map(({ area, jaulas }) => (
        <section className={estilos.bloque} key={area}>
          <h2 className={estilos.subtitulo}>{AREAS[area]}</h2>
          <div className={estilosTablero.jaulas}>
            {jaulas.map((jaula) => (
              <Jaula
                key={jaula.jaulaId}
                jaula={jaula}
                zona={zona}
                esVeterinario={esVeterinario}
                puedeVerAlta={puedeVerAlta}
                onDetalle={({ hospitalizacionId, mascota }) =>
                  setSeleccion({ id: hospitalizacionId, nombre: mascota.nombre })
                }
                onTrasladar={setTraslado}
              />
            ))}
          </div>
        </section>
      ))}
      {traslado && esVeterinario ? (
        <TrasladarDeJaula
          key={traslado.hospitalizacionId}
          sede={sede}
          hospitalizacionId={traslado.hospitalizacionId}
          mascota={traslado.mascota}
          onCerrar={() => setTraslado(undefined)}
          onRecargar={recargarTablero}
        />
      ) : null}
      {seleccion ? (
        <Detalle
          key={seleccion.id}
          {...seleccion}
          zona={zona}
          onCerrar={() => setSeleccion(undefined)}
        />
      ) : null}
    </>
  );
}

function Jaula({
  jaula: { codigo, estado, ocupante },
  zona,
  esVeterinario,
  puedeVerAlta,
  onDetalle,
  onTrasladar,
}: {
  jaula: JaulaDelTablero;
  zona: string;
  esVeterinario: boolean;
  puedeVerAlta?: boolean;
  onDetalle(ocupante: NonNullable<JaulaDelTablero['ocupante']>): void;
  onTrasladar(ocupante: NonNullable<JaulaDelTablero['ocupante']>): void;
}) {
  return (
    <article className={estilosTablero.jaula}>
      <div className={estilos.cabecera}>
        <h3>{codigo}</h3>
        <Pill label={ESTADOS[estado]} />
      </div>
      {ocupante ? (
        <>
          <strong>
            {ocupante.mascota.nombre} · {ocupante.mascota.especieNombre}
          </strong>
          {ocupante.requiereAlta ? (
            <div>
              <Pill label="Requiere alta" variant="warning" />
              {ocupante.motivoRequiereAlta === 'FALLECIMIENTO' ? (
                <span> · Fallecimiento</span>
              ) : null}
            </div>
          ) : null}
          <dl className={estilos.datos}>
            <dt>Tutor</dt>
            <dd>{ocupante.tutorNombre}</dd>
            <dt>Ingreso</dt>
            <dd>{formatearFechaHora(ocupante.ingresoEn, zona)}</dd>
            <dt>Noches</dt>
            <dd>{ocupante.noches}</dd>
            <dt>Infeccioso</dt>
            <dd>{ocupante.infeccioso ? 'Sí' : 'No'}</dd>
            <dt>Veterinario</dt>
            <dd>{ocupante.veterinario.nombre}</dd>
            <dt>Alertas</dt>
            <dd>
              {ocupante.alertas.length ? (
                <ul>
                  {ocupante.alertas.map(({ tipo, texto }, indice) => (
                    <li key={tipo + indice}>{texto}</li>
                  ))}
                </ul>
              ) : (
                'Sin alertas'
              )}
            </dd>
          </dl>
          <div className={estilosTablero.acciones}>
            <Button
              variant="secondary"
              aria-label={`Ver estancia de ${ocupante.mascota.nombre} en ${codigo}`}
              onClick={() => onDetalle(ocupante)}
            >
              Ver estancia
            </Button>
            {esVeterinario ? (
              <Button variant="secondary" onClick={() => onTrasladar(ocupante)}>
                Trasladar
              </Button>
            ) : null}
            {esVeterinario ? (
              <a href={ocupante.urlEvolucion} className={estilosTablero.enlace}>
                Registrar evolución
              </a>
            ) : null}
            {puedeVerAlta ? (
              <Link
                to={RUTA_TABLERO_HOSPITALIZACION + '/' + ocupante.hospitalizacionId + '/alta'}
                className={estilosTablero.enlace}
              >
                Alta
              </Link>
            ) : null}
          </div>
        </>
      ) : (
        <span>Sin ocupante</span>
      )}
    </article>
  );
}

function Detalle({
  id,
  nombre,
  zona,
  onCerrar,
}: {
  id: string;
  nombre: string;
  zona: string;
  onCerrar(): void;
}) {
  const [detalle, setDetalle] = useState<DetalleHospitalizacion>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let vigente = true;
    void consultarDetalleHospitalizacion(id).then(
      (datos) => {
        if (vigente) setDetalle(datos);
      },
      (fallo: unknown) => {
        if (vigente) setError(mensajeDe(fallo));
      },
    );
    return () => {
      vigente = false;
    };
  }, [id]);

  return (
    <Modal
      titulo={'Estancia de ' + nombre}
      ancho="ancho"
      onCerrar={onCerrar}
      acciones={
        <Button variant="secondary" onClick={onCerrar}>
          Cerrar detalle
        </Button>
      }
    >
      {error ? <ErrorDeCarga mensaje={error} /> : null}
      {!detalle && !error ? <Cargando texto="Cargando estancia…" /> : null}
      {detalle ? (
        <>
          <dl className={estilos.datos}>
            <dt>Motivo de ingreso</dt>
            <dd>{detalle.motivo}</dd>
            {detalle.diagnosticoIngreso ? (
              <>
                <dt>Diagnóstico de ingreso</dt>
                <dd>{detalle.diagnosticoIngreso}</dd>
              </>
            ) : null}
            <dt>Ingreso</dt>
            <dd>{formatearFechaHora(detalle.ingresoEn, zona)}</dd>
            <dt>Noches</dt>
            <dd>{detalle.noches}</dd>
          </dl>
          {detalle.tramos.length ? (
            <div className={tabla.envoltura}>
              <table className={tabla.tabla} aria-label="Tramos de hospitalización">
                <thead>
                  <tr>
                    <th scope="col">Jaula</th>
                    <th scope="col">Área</th>
                    <th scope="col">Categoría</th>
                    <th scope="col">Tarifa por noche</th>
                    <th scope="col">Desde</th>
                    <th scope="col">Hasta</th>
                  </tr>
                </thead>
                <tbody>
                  {detalle.tramos.map((tramo) => (
                    <tr key={tramo.tramoId}>
                      <th scope="row">{tramo.jaulaCodigo}</th>
                      <td>{AREAS[tramo.area]}</td>
                      <td>{CATEGORIAS[tramo.categoriaImpuesto]}</td>
                      <td>{tramo.tarifaNoche} COP</td>
                      <td>{formatearFechaHora(tramo.desde, zona)}</td>
                      <td>{tramo.hasta ? formatearFechaHora(tramo.hasta, zona) : 'En curso'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Vacio titulo="No hay tramos registrados para esta estancia." />
          )}
        </>
      ) : null}
    </Modal>
  );
}
