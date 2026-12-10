// Feature M2-006
// Feature M2-007
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  consultarAgenda,
  consultarDetalle,
  ESTADOS,
  MOTIVOS,
  type AgendaConsultada,
  type DetalleCita,
} from '../../api/agenda';
import { veterinariosDeSede, type VeterinarioCita } from '../../api/citas';
import { mensajeDe } from '../../api/http';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import styles from '../../components/ui/Pantalla.module.css';
import { Pill } from '../../components/ui/Pill';
import { formatearFecha, formatearFechaHora, formatearHora } from '../../lib/fechas';
import { RUTA_AGENDAR_CITA } from '../../lib/roles';
import { columnasDe, diasVisibles, horaDeMarca, hoyEnZona, prepararDia } from './calendario-agenda';
import calendario from './ConsultarAgendaPage.module.css';
import { ReprogramarOCancelarCita } from './components/ReprogramarOCancelarCita';

type Carga<T> = { datos: T; error?: never } | { datos?: never; error: string };
type Vista = 'dia' | 'semana';

interface Props {
  zona: string;
  veterinarioPropio?: VeterinarioCita;
  puedeProgramar: boolean;
}

export function ConsultarAgendaPage(props: Props) {
  const sede = useSedeActiva();
  return sede ? (
    <AgendaDeSede key={sede} sede={sede} {...props} />
  ) : (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Agenda</h1>
      <Vacio titulo="Seleccione una sede para consultar la agenda." />
    </div>
  );
}

function AgendaDeSede({ sede, zona, veterinarioPropio, puedeProgramar }: Props & { sede: string }) {
  const [fecha, elegirFecha] = useState(() => hoyEnZona(zona));
  const [vista, elegirVista] = useState<Vista>('dia');
  const [vet, elegirVet] = useState(veterinarioPropio?.veterinarioId ?? '');
  const [estado, elegirEstado] = useState('');
  const [directorio, guardarDirectorio] = useState<VeterinarioCita[]>([]);

  useEffect(() => {
    let vigente = true;
    void veterinariosDeSede(sede).then(
      ({ items }) => {
        if (vigente) guardarDirectorio(items);
      },
      () => {
        if (vigente) guardarDirectorio([]);
      },
    );
    return () => {
      vigente = false;
    };
  }, [sede]);

  const dias = diasVisibles(fecha, vista);
  const desde = dias[0];
  const hasta = dias[dias.length - 1];
  const filtros = { desde, hasta, veterinarioId: vet, estado };
  const [actualizacion, actualizar] = useState(0);
  const [resultado, guardarResultado] = useState<{
    clave: string;
    carga: Carga<AgendaConsultada>;
  }>();
  const claveFiltros = JSON.stringify(filtros);
  const clave = JSON.stringify([claveFiltros, actualizacion]);
  const [citaId, elegirCita] = useState<string>();

  useEffect(() => {
    let vigente = true;
    void consultarAgenda(sede, { desde, hasta, veterinarioId: vet, estado }).then(
      (datos) => {
        if (vigente) guardarResultado({ clave, carga: { datos } });
      },
      (error: unknown) => {
        if (vigente) guardarResultado({ clave, carga: { error: mensajeDe(error) } });
      },
    );
    return () => {
      vigente = false;
    };
  }, [sede, desde, hasta, vet, estado, clave]);

  const carga = resultado?.clave === clave ? resultado.carga : undefined;
  const agenda = carga?.datos;
  const nombres = useMemo(() => {
    const porId = new Map(
      directorio.map((veterinario) => [veterinario.veterinarioId, veterinario]),
    );
    if (veterinarioPropio && !porId.has(veterinarioPropio.veterinarioId)) {
      porId.set(veterinarioPropio.veterinarioId, veterinarioPropio);
    }
    for (const cita of agenda?.items ?? []) {
      if (cita.veterinario) porId.set(cita.veterinario.veterinarioId, cita.veterinario);
    }
    return porId;
  }, [agenda, directorio, veterinarioPropio]);
  const opciones = [...nombres.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  return (
    <div className={styles.pagina}>
      <header className={styles.cabecera}>
        <h1 className={styles.titulo}>Agenda</h1>
        {puedeProgramar && <Link to={RUTA_AGENDAR_CITA}>Agendar cita</Link>}
      </header>
      <Card className={styles.filtros}>
        <Campo etiqueta="Vista">
          {(props) => (
            <select
              {...props}
              value={vista}
              onChange={(e) => {
                elegirCita(undefined);
                elegirVista(e.target.value === 'semana' ? 'semana' : 'dia');
              }}
            >
              <option value="dia">Día</option>
              <option value="semana">Semana</option>
            </select>
          )}
        </Campo>
        <Campo etiqueta="Fecha">
          {(props) => (
            <input
              {...props}
              type="date"
              value={fecha}
              onChange={(e) => {
                if (e.target.value && e.target.validity.valid) {
                  elegirCita(undefined);
                  elegirFecha(e.target.value);
                }
              }}
            />
          )}
        </Campo>
        <Campo etiqueta="Veterinario">
          {(props) => (
            <select
              {...props}
              value={vet}
              onChange={(e) => {
                elegirCita(undefined);
                elegirVet(e.target.value);
              }}
            >
              <option value="">Todos</option>
              {vet && !nombres.has(vet) && <option value={vet}>Veterinario seleccionado</option>}
              {opciones.map(({ veterinarioId, nombre }) => (
                <option key={veterinarioId} value={veterinarioId}>
                  {nombre}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Estado">
          {(props) => (
            <select
              {...props}
              value={estado}
              onChange={(e) => {
                elegirCita(undefined);
                elegirEstado(e.target.value);
              }}
            >
              <option value="">Todos</option>
              {Object.entries(ESTADOS).map(([valor, etiqueta]) => (
                <option key={valor} value={valor}>
                  {etiqueta}
                </option>
              ))}
            </select>
          )}
        </Campo>
      </Card>
      {!carga && <Cargando texto="Cargando agenda…" />}
      {carga?.error && (
        <ErrorDeCarga
          titulo="No se pudo consultar la agenda"
          mensaje={carga.error}
          onReintentar={() => actualizar((n) => n + 1)}
        />
      )}
      {agenda && (
        <Calendario
          agenda={agenda}
          dias={dias}
          nombres={nombres}
          seleccionado={vet}
          zona={zona}
          abrir={elegirCita}
        />
      )}
      {citaId && (
        <Detalle
          key={citaId}
          citaId={citaId}
          zona={zona}
          sede={sede}
          veterinarios={directorio}
          puedeProgramar={puedeProgramar}
          cerrar={() => elegirCita(undefined)}
          actualizarAgenda={() => actualizar((n) => n + 1)}
        />
      )}
    </div>
  );
}

function Calendario({
  agenda,
  dias,
  nombres,
  seleccionado,
  zona,
  abrir,
}: {
  agenda: AgendaConsultada;
  dias: string[];
  nombres: ReadonlyMap<string, VeterinarioCita>;
  seleccionado: string;
  zona: string;
  abrir(id: string): void;
}) {
  const columnas = useMemo(
    () => columnasDe(agenda, nombres, seleccionado),
    [agenda, nombres, seleccionado],
  );
  const parrilla = {
    '--columnas': columnas.length,
  } as CSSProperties;
  return (
    <>
      {!agenda.items.length && <Vacio titulo="No hay citas para este rango y filtros." />}
      {columnas.length > 0 && (
        <>
          <div className={calendario.leyenda}>
            <span>Franja de atención</span>
            <span>Bloqueo</span>
          </div>
          <div
            className={calendario.ventana}
            style={parrilla}
            tabIndex={0}
            role="region"
            aria-label="Calendario de citas"
          >
            <div className={calendario.cabeceras}>
              <span>Hora</span>
              {columnas.map(({ id, nombre, activo }) => (
                <div key={id}>
                  <h2 className={calendario.veterinario}>{nombre}</h2>
                  {activo === false && <Pill label="Inactivo" variant="warning" />}
                </div>
              ))}
            </div>
            {dias.map((dia) => (
              <Dia
                key={dia}
                fecha={dia}
                agenda={agenda}
                columnas={columnas}
                zona={zona}
                abrir={abrir}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Dia({
  fecha,
  agenda,
  columnas,
  zona,
  abrir,
}: {
  fecha: string;
  agenda: AgendaConsultada;
  columnas: ReturnType<typeof columnasDe>;
  zona: string;
  abrir(id: string): void;
}) {
  const { desde, hasta, horas, celdas } = prepararDia(agenda, fecha, columnas);
  const posicion = (inicio: number, fin: number) => ({
    top: `${(100 * (inicio - desde)) / (hasta - desde)}%`,
    height: `${(100 * (fin - inicio)) / (hasta - desde)}%`,
  });
  const fechaLegible = formatearFecha(fecha + 'T00:00:00Z', 'UTC');
  return (
    <section className={calendario.dia} aria-label={fechaLegible}>
      <h3 className={calendario.fecha}>{fechaLegible}</h3>
      <div className={calendario.rejilla} style={{ '--horas': horas.length } as CSSProperties}>
        <div aria-hidden="true">
          {horas.map((hora) => (
            <div key={hora} className={calendario.hora}>
              {horaDeMarca(hora)}
            </div>
          ))}
        </div>
        {celdas.map(({ id, franjas, bloqueos, posiciones, carriles }, indice) => (
          <div
            key={id}
            className={calendario.columna}
            role="group"
            aria-label={columnas[indice].nombre}
          >
            {franjas.map(({ inicio, fin }) => (
              <span
                aria-hidden="true"
                key={inicio}
                className={calendario.franja}
                style={posicion(inicio, fin)}
              />
            ))}
            {bloqueos.map(({ inicio, fin, bloqueoId, motivo }) => (
              <span key={bloqueoId} className={calendario.bloqueo} style={posicion(inicio, fin)}>
                {MOTIVOS[motivo] ?? motivo}
              </span>
            ))}
            {posiciones.map(({ cita, inicio, fin, carril }) => {
              const etiqueta = ESTADOS[cita.estado] ?? cita.estado;
              const hora = formatearHora(cita.inicio, zona);
              return (
                <button
                  key={cita.citaId}
                  type="button"
                  className={calendario.cita}
                  data-estado={cita.estado}
                  style={{
                    ...posicion(inicio, fin),
                    left: `${(100 * carril) / carriles}%`,
                    width: `${100 / carriles}%`,
                  }}
                  aria-label={`${cita.mascota.nombre}, ${hora}, ${etiqueta}`}
                  onClick={() => abrir(cita.citaId)}
                >
                  <strong>
                    {hora} {cita.mascota.nombre}
                  </strong>
                  <small>
                    {cita.tipo === 'URGENCIA' ? 'Urgencia · ' : ''}
                    {etiqueta}
                  </small>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

function Detalle({
  citaId,
  zona,
  sede,
  veterinarios,
  puedeProgramar,
  cerrar,
  actualizarAgenda,
}: {
  citaId: string;
  zona: string;
  sede: string;
  veterinarios: VeterinarioCita[];
  puedeProgramar: boolean;
  cerrar(): void;
  actualizarAgenda(): void;
}) {
  const [carga, guardarCarga] = useState<Carga<DetalleCita>>();
  const [intento, reintentar] = useState(0);
  const [recargando, setRecargando] = useState(false);

  function recargar() {
    setRecargando(true);
    reintentar((n) => n + 1);
  }
  useEffect(() => {
    let vigente = true;
    void consultarDetalle(citaId).then(
      (datos) => {
        if (!vigente) return;
        guardarCarga({ datos });
        setRecargando(false);
      },
      (error: unknown) => {
        if (!vigente) return;
        guardarCarga({ error: mensajeDe(error) });
        setRecargando(false);
      },
    );
    return () => {
      vigente = false;
    };
  }, [citaId, intento]);
  const cita = carga?.datos;
  return (
    <Modal
      titulo="Detalle de la cita"
      onCerrar={cerrar}
      acciones={
        <Button variant="secondary" onClick={cerrar}>
          Cerrar
        </Button>
      }
    >
      {!carga && <Cargando texto="Cargando cita…" />}
      {carga?.error && (
        <ErrorDeCarga
          titulo="No se pudo consultar la cita"
          mensaje={carga.error}
          onReintentar={recargar}
        />
      )}
      {cita && (
        <dl className={styles.datos}>
          <dt>Mascota</dt>
          <dd>
            {cita.mascota.nombre} · {cita.mascota.especie}
          </dd>
          <dt>Alertas</dt>
          <dd>
            {cita.mascota.alertas.length ? (
              <ul>
                {cita.mascota.alertas.map(({ tipo, texto }, indice) => (
                  <li key={`${tipo}-${indice}`}>{texto}</li>
                ))}
              </ul>
            ) : (
              'Sin alertas'
            )}
          </dd>
          <dt>Tutor</dt>
          <dd>{cita.tutor.nombre}</dd>
          <dt>Correo</dt>
          <dd>{cita.tutor.email ?? '—'}</dd>
          <dt>Teléfono</dt>
          <dd>{cita.tutor.telefono ?? '—'}</dd>
          <dt>Servicio</dt>
          <dd>{cita.servicio?.nombre ?? '—'}</dd>
          <dt>Veterinario</dt>
          <dd>
            {cita.veterinario?.nombre ?? 'Sin veterinario'}{' '}
            {cita.veterinario?.activo === false && <Pill label="Inactivo" variant="warning" />}
          </dd>
          <dt>Inicio</dt>
          <dd>{formatearFechaHora(cita.inicio, zona)}</dd>
          <dt>Fin</dt>
          <dd>{formatearFechaHora(cita.fin, zona)}</dd>
          <dt>Tipo</dt>
          <dd>{cita.tipo === 'URGENCIA' ? 'Urgencia' : 'Programada'}</dd>
          <dt>Estado</dt>
          <dd>{ESTADOS[cita.estado] ?? cita.estado}</dd>
          <dt>Motivo</dt>
          <dd>{cita.motivo ?? '—'}</dd>
          <dt>Notas</dt>
          <dd>{cita.notas ?? '—'}</dd>
          <dt>Llegada</dt>
          <dd>{cita.llegadaEn ? formatearFechaHora(cita.llegadaEn, zona) : '—'}</dd>
        </dl>
      )}
      {cita && (
        <ReprogramarOCancelarCita
          cita={cita}
          zona={zona}
          sede={sede}
          veterinarios={veterinarios}
          puedeProgramar={puedeProgramar}
          recargando={recargando}
          onCambio={(datos) => {
            guardarCarga({ datos });
            actualizarAgenda();
          }}
          onConflicto={recargar}
        />
      )}
    </Modal>
  );
}
