// Feature M2-007
// Feature M2-008
import { useEffect, useState, type FormEvent } from 'react';
import type { DetalleCita } from '../../../api/agenda';
import {
  cancelarCita,
  consultarCambios,
  MOTIVOS_MANUALES,
  reprogramarCita,
  type CambioCita,
  type MotivoManual,
} from '../../../api/cambios-cita';
import {
  consultarDisponibilidad,
  type EspacioDisponible,
  type VeterinarioCita,
} from '../../../api/citas';
import { ErrorApi, mensajeDe } from '../../../api/http';
import { Button } from '../../../components/ui/Button';
import { Campo } from '../../../components/ui/Campo';
import { Cargando, ErrorDeCarga } from '../../../components/ui/Estados';
import styles from '../../../components/ui/Pantalla.module.css';
import { formatearFechaHora, formatearHora } from '../../../lib/fechas';

type Accion = 'reprogramar' | 'cancelar';
type Carga<T> = { datos: T; error?: never } | { datos?: never; error: string };
const TIPOS = {
  REPROGRAMACION: 'Reprogramación',
  CANCELACION: 'Cancelación',
  INASISTENCIA: 'Inasistencia',
};
const MOTIVOS = { ...MOTIVOS_MANUALES, MASCOTA_INACTIVADA: 'Mascota inactivada' };

interface Props {
  cita: DetalleCita;
  zona: string;
  sede: string;
  veterinarios: VeterinarioCita[];
  puedeProgramar: boolean;
  recargando: boolean;
  onCambio(cita: DetalleCita): void;
  onConflicto(): void;
}

export function ReprogramarOCancelarCita({
  cita,
  zona,
  sede,
  veterinarios,
  puedeProgramar,
  recargando,
  onCambio,
  onConflicto,
}: Props) {
  const [accion, elegirAccion] = useState<Accion>();
  const [guardando, guardar] = useState(false);
  const [error, mostrarError] = useState<string>();
  const puedeReprogramar = puedeProgramar && cita.estado === 'PROGRAMADA';
  const puedeCancelar =
    puedeProgramar && (cita.estado === 'PROGRAMADA' || cita.estado === 'EN_SALA');
  const ocupado = guardando || recargando;

  function elegir(siguiente?: Accion) {
    mostrarError(undefined);
    elegirAccion(siguiente);
  }

  async function enviar(peticion: () => Promise<DetalleCita>) {
    if (ocupado) return;
    guardar(true);
    mostrarError(undefined);
    try {
      const cambiada = await peticion();
      elegirAccion(undefined);
      onCambio(cambiada);
    } catch (fallo) {
      mostrarError(mensajeDe(fallo));
      if (fallo instanceof ErrorApi && fallo.esConflictoDeVersion) {
        elegirAccion(undefined);
        onConflicto();
      }
    } finally {
      guardar(false);
    }
  }

  return (
    <>
      {(puedeReprogramar || puedeCancelar) && (
        <div className={styles.bloque}>
          <div className={styles.cabecera}>
            {puedeReprogramar && (
              <Button
                variant="secondary"
                aria-expanded={accion === 'reprogramar'}
                disabled={ocupado}
                onClick={() => elegir(accion === 'reprogramar' ? undefined : 'reprogramar')}
              >
                Reprogramar cita
              </Button>
            )}
            {puedeCancelar && (
              <Button
                variant="secondary"
                aria-expanded={accion === 'cancelar'}
                disabled={ocupado}
                onClick={() => elegir(accion === 'cancelar' ? undefined : 'cancelar')}
              >
                Cancelar cita
              </Button>
            )}
          </div>
          {accion === 'reprogramar' && puedeReprogramar && cita.servicio && (
            <Reprogramacion
              cita={cita}
              servicioId={cita.servicio.servicioId}
              zona={zona}
              sede={sede}
              veterinarios={veterinarios}
              ocupado={ocupado}
              enviar={enviar}
            />
          )}
          {accion === 'cancelar' && puedeCancelar && (
            <Cancelacion cita={cita} ocupado={ocupado} enviar={enviar} />
          )}
        </div>
      )}
      {error && <ErrorDeCarga titulo="No se pudo guardar el cambio" mensaje={error} />}
      <Historial citaId={cita.citaId} version={cita.version} zona={zona} />
    </>
  );
}

interface PropsFormulario {
  cita: DetalleCita;
  ocupado: boolean;
  enviar(peticion: () => Promise<DetalleCita>): Promise<void>;
}

function Reprogramacion({
  cita,
  servicioId,
  zona,
  sede,
  veterinarios,
  ocupado,
  enviar,
}: PropsFormulario & {
  servicioId: string;
  zona: string;
  sede: string;
  veterinarios: VeterinarioCita[];
}) {
  const [fecha, elegirFecha] = useState(cita.inicio.slice(0, 10));
  const [vet, elegirVet] = useState('');
  const [seleccion, elegirEspacio] = useState('');
  const [observacion, escribirObservacion] = useState('');
  const [intento, reintentar] = useState(0);
  const [respuesta, guardarRespuesta] = useState<{
    clave: string;
    carga: Carga<EspacioDisponible[]>;
  }>();
  const actual = cita.veterinario;
  const veterinarioId = vet || actual?.veterinarioId;
  const clave = JSON.stringify([sede, fecha, servicioId, cita.citaId, veterinarioId, intento]);

  useEffect(() => {
    if (!fecha) return;
    let vigente = true;
    void consultarDisponibilidad(sede, {
      fecha,
      servicioId,
      veterinarioId,
      citaId: cita.citaId,
    }).then(
      ({ espacios }) => {
        if (vigente) guardarRespuesta({ clave, carga: { datos: espacios } });
      },
      (fallo: unknown) => {
        if (vigente) guardarRespuesta({ clave, carga: { error: mensajeDe(fallo) } });
      },
    );
    return () => {
      vigente = false;
    };
  }, [sede, fecha, servicioId, veterinarioId, cita.citaId, clave]);

  const carga = respuesta?.clave === clave ? respuesta.carga : undefined;
  const espacios = (carga?.datos ?? []).filter(
    (espacio) =>
      espacio.veterinarioId !== actual?.veterinarioId ||
      Date.parse(espacio.inicio) !== Date.parse(cita.inicio),
  );
  const espacio = espacios.find(({ inicio }) => inicio === seleccion);

  function confirmar(e: FormEvent) {
    e.preventDefault();
    if (!espacio) return;
    void enviar(() =>
      reprogramarCita(cita.citaId, {
        inicio: espacio.inicio,
        veterinarioId: vet || undefined,
        observacion: observacion.trim() || undefined,
        version: cita.version,
      }),
    );
  }

  return (
    <form className={styles.formulario} onSubmit={confirmar}>
      <div className={styles.rejilla}>
        <Campo etiqueta="Nueva fecha" obligatorio>
          {(props) => (
            <input
              {...props}
              type="date"
              required
              value={fecha}
              disabled={ocupado}
              onChange={(e) => {
                elegirFecha(e.target.value);
                elegirEspacio('');
              }}
            />
          )}
        </Campo>
        <Campo etiqueta="Veterinario para reprogramar">
          {(props) => (
            <select
              {...props}
              value={vet}
              disabled={ocupado}
              onChange={(e) => {
                elegirVet(e.target.value);
                elegirEspacio('');
              }}
            >
              <option value="">
                {actual ? 'Conservar a ' + actual.nombre : 'Conservar veterinario'}
              </option>
              {veterinarios
                .filter((opcion) => opcion.veterinarioId !== actual?.veterinarioId)
                .map((opcion) => (
                  <option key={opcion.veterinarioId} value={opcion.veterinarioId}>
                    {opcion.nombre}
                  </option>
                ))}
            </select>
          )}
        </Campo>
      </div>
      {fecha && !carga && <Cargando texto="Buscando espacios disponibles…" />}
      {carga?.error && (
        <ErrorDeCarga mensaje={carga.error} onReintentar={() => reintentar((n) => n + 1)} />
      )}
      {carga?.datos &&
        (espacios.length ? (
          <Campo etiqueta="Nuevo horario" obligatorio>
            {(props) => (
              <select
                {...props}
                required
                value={seleccion}
                disabled={ocupado}
                onChange={(e) => elegirEspacio(e.target.value)}
              >
                <option value="">Seleccione un espacio</option>
                {espacios.map(({ inicio, fin }) => (
                  <option key={inicio} value={inicio}>
                    {formatearHora(inicio, zona)} – {formatearHora(fin, zona)}
                  </option>
                ))}
              </select>
            )}
          </Campo>
        ) : (
          <p>No hay espacios disponibles para esta fecha y veterinario.</p>
        ))}
      <Campo etiqueta="Observación">
        {(props) => (
          <textarea
            {...props}
            value={observacion}
            maxLength={500}
            disabled={ocupado}
            onChange={(e) => escribirObservacion(e.target.value)}
          />
        )}
      </Campo>
      <Button type="submit" disabled={ocupado || !espacio}>
        Confirmar reprogramación
      </Button>
    </form>
  );
}

function Cancelacion({ cita, ocupado, enviar }: PropsFormulario) {
  const [motivo, elegirMotivo] = useState<MotivoManual>('SOLICITUD_TUTOR');
  const [observacion, escribirObservacion] = useState('');
  const [validado, validar] = useState(false);
  const requiereObservacion = motivo === 'OTRO';
  const error =
    validado && requiereObservacion && !observacion.trim()
      ? 'Escriba una observación para el motivo Otro.'
      : undefined;

  function confirmar(e: FormEvent) {
    e.preventDefault();
    validar(true);
    const nota = observacion.trim();
    if (requiereObservacion && !nota) return;
    void enviar(() =>
      cancelarCita(cita.citaId, { motivo, observacion: nota || undefined, version: cita.version }),
    );
  }

  return (
    <form className={styles.formulario} onSubmit={confirmar} noValidate>
      <Campo etiqueta="Motivo de cancelación" obligatorio>
        {(props) => (
          <select
            {...props}
            value={motivo}
            disabled={ocupado}
            onChange={(e) => elegirMotivo(e.target.value as MotivoManual)}
          >
            {Object.entries(MOTIVOS_MANUALES).map(([valor, nombre]) => (
              <option key={valor} value={valor}>
                {nombre}
              </option>
            ))}
          </select>
        )}
      </Campo>
      <Campo etiqueta="Observación" obligatorio={requiereObservacion} error={error}>
        {(props) => (
          <textarea
            {...props}
            value={observacion}
            maxLength={500}
            required={requiereObservacion}
            disabled={ocupado}
            onChange={(e) => escribirObservacion(e.target.value)}
          />
        )}
      </Campo>
      <Button type="submit" variant="danger" disabled={ocupado}>
        Confirmar cancelación
      </Button>
    </form>
  );
}

function Historial({ citaId, version, zona }: { citaId: string; version: number; zona: string }) {
  const [respuesta, guardar] = useState<{ version: number; carga: Carga<CambioCita[]> }>();
  const [intento, reintentar] = useState(0);
  useEffect(() => {
    let vigente = true;
    void consultarCambios(citaId).then(
      ({ items }) => {
        if (vigente) guardar({ version, carga: { datos: items } });
      },
      (fallo: unknown) => {
        if (vigente) guardar({ version, carga: { error: mensajeDe(fallo) } });
      },
    );
    return () => {
      vigente = false;
    };
  }, [citaId, version, intento]);

  const carga = respuesta?.version === version ? respuesta.carga : undefined;
  return (
    <section className={styles.bloque} aria-label="Historial de cambios">
      <h3 className={styles.subtitulo}>Historial de cambios</h3>
      {!carga && <Cargando texto="Cargando historial…" />}
      {carga?.error && (
        <ErrorDeCarga
          titulo="No se pudo consultar el historial"
          mensaje={carga.error}
          onReintentar={() => reintentar((n) => n + 1)}
        />
      )}
      {carga?.datos &&
        (carga.datos.length ? (
          <ol>
            {carga.datos.map((cambio) => (
              <li key={cambio.cambioId}>
                <strong>{TIPOS[cambio.tipo]}</strong>
                <div>
                  {cambio.registradoPor ? (cambio.registradoPor.nombre ?? 'Usuario') : 'Sistema'}
                  {' · '}
                  <time dateTime={cambio.registradoEn}>
                    {formatearFechaHora(cambio.registradoEn, zona)}
                  </time>
                </div>
                {cambio.inicioAnterior && (
                  <div>
                    {cambio.tipo === 'INASISTENCIA' ? 'Hora de la cita' : 'Hora anterior'}{' '}
                    {formatearFechaHora(cambio.inicioAnterior, zona)}
                  </div>
                )}
                {cambio.inicioNuevo && (
                  <div>Nueva hora {formatearFechaHora(cambio.inicioNuevo, zona)}</div>
                )}
                {cambio.veterinarioAnterior &&
                  cambio.veterinarioNuevo &&
                  cambio.veterinarioAnterior.veterinarioId !==
                    cambio.veterinarioNuevo.veterinarioId && (
                    <div>
                      {cambio.veterinarioAnterior.nombre} → {cambio.veterinarioNuevo.nombre}
                    </div>
                  )}
                {cambio.motivo && <div>{MOTIVOS[cambio.motivo]}</div>}
                {cambio.observacion && <div>{cambio.observacion}</div>}
              </li>
            ))}
          </ol>
        ) : (
          <p>La cita aún no tiene cambios.</p>
        ))}
    </section>
  );
}
