// Feature M2-005
import { useEffect, useState, type FormEvent } from 'react';
import {
  agendarCita,
  consultarDisponibilidad,
  registrarUrgencia,
  serviciosAgendables,
  veterinariosDeSede,
  type EspacioDisponible,
  type MascotaEncontrada,
  type VeterinarioCita,
} from '../../api/citas';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import { formatearFechaHora, formatearHora } from '../../lib/fechas';
import { BuscarMascota } from './BuscarMascota';

export function AgendarCitaPage({
  puedeProgramar,
  zona,
}: {
  puedeProgramar: boolean;
  zona: string;
}) {
  const sedeId = useSedeActiva();
  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>{puedeProgramar ? 'Agendar cita' : 'Registrar urgencia'}</h1>
      {sedeId ? (
        <FormularioSede key={sedeId} sedeId={sedeId} puedeProgramar={puedeProgramar} zona={zona} />
      ) : (
        <Notice variant="info" title="Seleccione una sede para continuar." />
      )}
    </div>
  );
}

interface DatosForm {
  sedeId: string;
  zona: string;
  mascota: MascotaEncontrada | null;
  veterinarios: VeterinarioCita[];
  setGuardando(guardando: boolean): void;
  guardando: boolean;
}

function FormularioSede({
  sedeId,
  puedeProgramar,
  zona,
}: {
  sedeId: string;
  puedeProgramar: boolean;
  zona: string;
}) {
  const [urgencia, setUrgencia] = useState(!puedeProgramar);
  const [guardando, setGuardando] = useState(false);
  const [mascota, setMascota] = useState<MascotaEncontrada | null>(null);
  const [veterinarios, setVeterinarios] = useState<VeterinarioCita[]>([]);
  const [estadoVeterinarios, setEstadoVeterinarios] = useState('cargando');
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    veterinariosDeSede(sedeId).then(
      ({ items }) => {
        if (!vigente) return;
        setVeterinarios(items);
        setEstadoVeterinarios('');
      },
      (error: unknown) => {
        if (vigente) setEstadoVeterinarios(mensajeDe(error));
      },
    );
    return () => {
      vigente = false;
    };
  }, [sedeId, intento]);

  const datos = { sedeId, zona, mascota, veterinarios, guardando, setGuardando };
  return (
    <>
      {puedeProgramar ? (
        <div className={styles.cabecera}>
          <div className={styles.filtros}>
            <Button
              variant={urgencia ? 'secondary' : 'primary'}
              aria-pressed={!urgencia}
              disabled={guardando}
              onClick={() => setUrgencia(false)}
            >
              Cita programada
            </Button>
            <Button
              variant={urgencia ? 'primary' : 'secondary'}
              aria-pressed={urgencia}
              disabled={guardando}
              onClick={() => setUrgencia(true)}
            >
              Urgencia
            </Button>
          </div>
        </div>
      ) : null}
      <BuscarMascota
        mascota={mascota}
        elegir={setMascota}
        puedeRegistrar={puedeProgramar}
        deshabilitado={guardando}
      />
      {estadoVeterinarios === 'cargando' ? (
        <Cargando texto="Cargando veterinarios…" />
      ) : estadoVeterinarios ? (
        <ErrorDeCarga
          titulo="No se pudieron cargar los veterinarios"
          mensaje={estadoVeterinarios}
          onReintentar={() => {
            setEstadoVeterinarios('cargando');
            setIntento((anterior) => anterior + 1);
          }}
        />
      ) : null}
      {urgencia ? <Urgencia {...datos} /> : <Programada {...datos} />}
    </>
  );
}

function Veterinario({
  veterinarios,
  valor,
  cambiar,
  sinSeleccion = 'Cualquier veterinario',
}: {
  veterinarios: VeterinarioCita[];
  valor: string;
  cambiar(valor: string): void;
  sinSeleccion?: string;
}) {
  return (
    <Campo etiqueta="Veterinario">
      {(props) => (
        <select {...props} value={valor} onChange={(e) => cambiar(e.target.value)}>
          <option value="">{sinSeleccion}</option>
          {veterinarios.map(({ veterinarioId, nombre }) => (
            <option value={veterinarioId} key={veterinarioId}>
              {nombre}
            </option>
          ))}
        </select>
      )}
    </Campo>
  );
}

function Programada({ sedeId, mascota, veterinarios, zona, guardando, setGuardando }: DatosForm) {
  const [servicios, setServicios] = useState<
    Awaited<ReturnType<typeof serviciosAgendables>>['items'] | null
  >(null);
  const [errorServicios, setErrorServicios] = useState('');
  const [intento, setIntento] = useState(0);
  const [servicioId, setServicio] = useState('');
  const [fecha, setFecha] = useState('');
  const [veterinarioId, setVeterinario] = useState('');
  const [espacios, setEspacios] = useState<EspacioDisponible[] | null>(null);
  const [consultando, setConsultando] = useState(false);
  const [seleccion, setSeleccion] = useState<EspacioDisponible | null>(null);
  const [motivo, setMotivo] = useState('');
  const [notas, setNotas] = useState('');
  const [error, setError] = useState('');
  const [confirmada, setConfirmada] = useState('');

  useEffect(() => {
    let vigente = true;
    serviciosAgendables().then(
      ({ items }) => {
        if (vigente) setServicios(items);
      },
      (error: unknown) => {
        if (vigente) setErrorServicios(mensajeDe(error));
      },
    );
    return () => {
      vigente = false;
    };
  }, [intento]);

  function limpiarEspacios() {
    setEspacios(null);
    setSeleccion(null);
    setConfirmada('');
    setError('');
  }

  async function consultar() {
    setConsultando(true);
    setEspacios(null);
    setSeleccion(null);
    try {
      const respuesta = await consultarDisponibilidad(sedeId, {
        fecha,
        servicioId,
        veterinarioId: veterinarioId || undefined,
      });
      setEspacios(respuesta.espacios);
    } catch (error) {
      setError(mensajeDe(error));
    } finally {
      setConsultando(false);
    }
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    if (!mascota || !seleccion || guardando) return;
    setGuardando(true);
    setError('');
    try {
      const cita = await agendarCita(sedeId, {
        mascotaId: mascota.mascotaId,
        servicioId,
        veterinarioId: seleccion.veterinarioId,
        inicio: seleccion.inicio,
        motivo: motivo.trim() || undefined,
        notas: notas.trim() || undefined,
      });
      setConfirmada(`${mascota.nombre} · ${formatearFechaHora(cita.inicio, zona)}`);
      setMotivo('');
      setNotas('');
      await consultar();
    } catch (error) {
      setError(mensajeDe(error));
      if (
        error instanceof ErrorApi &&
        (error.esConflictoDeVersion || error.codigoError === 'HORARIO_OCUPADO')
      ) {
        await consultar();
      }
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Card>
      <div className={styles.formulario}>
        <h2 className={styles.subtitulo}>Disponibilidad</h2>
        {errorServicios ? (
          <ErrorDeCarga
            titulo="No se pudieron cargar los servicios"
            mensaje={errorServicios}
            onReintentar={() => {
              setErrorServicios('');
              setIntento((anterior) => anterior + 1);
            }}
          />
        ) : servicios === null ? (
          <Cargando texto="Cargando servicios…" />
        ) : !servicios.length ? (
          <Vacio titulo="No hay servicios agendables." />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              limpiarEspacios();
              void consultar();
            }}
          >
            <fieldset className={styles.grupo} disabled={consultando || guardando}>
              <div className={styles.filtros}>
                <Campo etiqueta="Servicio" obligatorio>
                  {(props) => (
                    <select
                      {...props}
                      required
                      value={servicioId}
                      onChange={(e) => {
                        limpiarEspacios();
                        setServicio(e.target.value);
                      }}
                    >
                      <option value="">Seleccione un servicio</option>
                      {servicios.map((servicio) => (
                        <option key={servicio.servicioId} value={servicio.servicioId}>
                          {servicio.nombre} · {servicio.duracionMin} min
                        </option>
                      ))}
                    </select>
                  )}
                </Campo>
                <Campo etiqueta="Fecha" obligatorio>
                  {(props) => (
                    <input
                      {...props}
                      required
                      type="date"
                      value={fecha}
                      onChange={(e) => {
                        limpiarEspacios();
                        setFecha(e.target.value);
                      }}
                    />
                  )}
                </Campo>
                <Veterinario
                  veterinarios={veterinarios}
                  valor={veterinarioId}
                  cambiar={(id) => {
                    limpiarEspacios();
                    setVeterinario(id);
                  }}
                />
                <Button type="submit" disabled={!servicioId || !fecha}>
                  Consultar espacios
                </Button>
              </div>
            </fieldset>
          </form>
        )}
        {consultando ? <Cargando texto="Consultando espacios…" /> : null}
        {confirmada ? (
          <Notice variant="success" title="Cita programada" description={confirmada} />
        ) : null}
        {error ? <Notice variant="danger" title={error} /> : null}
        {espacios?.length === 0 ? (
          <Vacio titulo="No hay espacios disponibles para esa fecha." />
        ) : null}
        {espacios?.length ? (
          <form className={styles.formulario} onSubmit={guardar}>
            <fieldset className={styles.grupo} disabled={guardando}>
              <legend>Espacios disponibles</legend>
              <div className={styles.rejilla}>
                {espacios.map((espacio) => (
                  <label className={styles.opcion} key={espacio.veterinarioId + espacio.inicio}>
                    <input
                      type="radio"
                      name="espacio"
                      checked={seleccion === espacio}
                      onChange={() => {
                        setSeleccion(espacio);
                        setConfirmada('');
                      }}
                    />
                    {formatearHora(espacio.inicio, zona)}–{formatearHora(espacio.fin, zona)} ·{' '}
                    {espacio.veterinarioNombre}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className={styles.grupo} disabled={guardando}>
              <div className={styles.rejilla}>
                <Campo etiqueta="Motivo">
                  {(props) => (
                    <input
                      {...props}
                      maxLength={500}
                      value={motivo}
                      onChange={(e) => setMotivo(e.target.value)}
                    />
                  )}
                </Campo>
                <Campo etiqueta="Notas">
                  {(props) => (
                    <textarea
                      {...props}
                      maxLength={500}
                      value={notas}
                      onChange={(e) => setNotas(e.target.value)}
                    />
                  )}
                </Campo>
              </div>
              <div>
                <Button type="submit" disabled={!mascota || !seleccion}>
                  {guardando ? 'Agendando…' : 'Confirmar cita'}
                </Button>
              </div>
            </fieldset>
          </form>
        ) : null}
      </div>
    </Card>
  );
}

function Urgencia({ sedeId, mascota, veterinarios, guardando, setGuardando }: DatosForm) {
  const [veterinarioId, setVeterinario] = useState('');
  const [motivo, setMotivo] = useState('');
  const [confirmada, setConfirmada] = useState('');
  const [error, setError] = useState('');

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    if (!mascota || !motivo.trim() || guardando) return;
    setGuardando(true);
    setError('');
    setConfirmada('');
    try {
      await registrarUrgencia(sedeId, {
        mascotaId: mascota.mascotaId,
        motivo: motivo.trim(),
        veterinarioId: veterinarioId || undefined,
      });
      setConfirmada(`${mascota.nombre} quedó en sala.`);
      setMotivo('');
    } catch (error) {
      setError(mensajeDe(error));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Card>
      <form className={styles.formulario} onSubmit={guardar}>
        <h2 className={styles.subtitulo}>Datos de la urgencia</h2>
        {confirmada ? (
          <Notice variant="success" title="Urgencia registrada" description={confirmada} />
        ) : null}
        {error ? <Notice variant="danger" title={error} /> : null}
        <fieldset className={styles.grupo} disabled={guardando}>
          <div className={styles.rejilla}>
            <Campo etiqueta="Motivo de la urgencia" obligatorio>
              {(props) => (
                <textarea
                  {...props}
                  required
                  maxLength={500}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                />
              )}
            </Campo>
            <Veterinario
              veterinarios={veterinarios}
              valor={veterinarioId}
              cambiar={setVeterinario}
              sinSeleccion="Sin asignar"
            />
          </div>
          <div>
            <Button type="submit" disabled={!mascota || !motivo.trim()}>
              {guardando ? 'Registrando…' : 'Registrar urgencia'}
            </Button>
          </div>
        </fieldset>
      </form>
    </Card>
  );
}
