// Feature M2-008
import { useEffect, useState } from 'react';
import { consultarAgenda, ESTADOS, type CitaAgenda } from '../../api/agenda';
import { ErrorApi, mensajeDe } from '../../api/http';
import { actualizarRecepcion, type AccionRecepcion } from '../../api/llegadas';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import { Pill } from '../../components/ui/Pill';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFecha, formatearHora } from '../../lib/fechas';
import { hoyEnZona } from './calendario-agenda';

const TOLERANCIA_MS = 15 * 60_000;

type Resultado = {
  fecha: string;
  refresco: number;
  items?: CitaAgenda[];
  error?: string;
};

export function RegistrarLlegadaDelPacientePage({ zona }: { zona: string }) {
  const sede = useSedeActiva();
  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Llegadas del día</h1>
      {sede ? (
        <LlegadasDeSede key={sede} sede={sede} zona={zona} />
      ) : (
        <Vacio titulo="Seleccione una sede para consultar las llegadas." />
      )}
    </div>
  );
}

function LlegadasDeSede({ sede, zona }: { sede: string; zona: string }) {
  const [ahora, fijarAhora] = useState(Date.now);
  const [refresco, cambiarRefresco] = useState(0);
  const [resultado, guardarResultado] = useState<Resultado>();
  const [guardando, guardar] = useState(false);
  const [aviso, mostrarAviso] = useState<{ variant: 'success' | 'danger'; title: string }>();
  const fecha = hoyEnZona(zona, new Date(ahora));

  useEffect(() => {
    const reloj = window.setInterval(() => fijarAhora(Date.now()), 1_000);
    return () => window.clearInterval(reloj);
  }, []);

  useEffect(() => {
    let vigente = true;
    void consultarAgenda(sede, { desde: fecha, hasta: fecha, veterinarioId: '', estado: '' }).then(
      ({ items }) => {
        if (vigente) guardarResultado({ fecha, refresco, items });
      },
      (error: unknown) => {
        if (vigente) {
          guardarResultado((anterior) => ({
            fecha,
            refresco,
            items: anterior?.fecha === fecha ? anterior.items : undefined,
            error: mensajeDe(error),
          }));
        }
      },
    );
    return () => {
      vigente = false;
    };
  }, [sede, fecha, refresco]);

  const puedeActuar =
    !guardando &&
    resultado?.fecha === fecha &&
    resultado.refresco === refresco &&
    resultado.error === undefined;
  const fechaVisible = resultado?.items ? resultado.fecha : fecha;

  function recargar() {
    cambiarRefresco((anterior) => anterior + 1);
  }

  async function registrar(cita: CitaAgenda, accion: AccionRecepcion) {
    if (!puedeActuar) return;
    guardar(true);
    mostrarAviso(undefined);
    try {
      await actualizarRecepcion(sede, cita.citaId, accion, cita.version);
      mostrarAviso({
        variant: 'success',
        title: accion === 'llegada' ? 'Llegada registrada.' : 'Inasistencia registrada.',
      });
      recargar();
    } catch (error) {
      mostrarAviso({ variant: 'danger', title: mensajeDe(error) });
      if (error instanceof ErrorApi && error.esConflictoDeVersion) recargar();
    } finally {
      guardar(false);
    }
  }

  return (
    <>
      <p>{formatearFecha(fechaVisible, 'UTC')}</p>
      {aviso ? <Notice {...aviso} /> : null}
      {resultado?.error !== undefined ? (
        <ErrorDeCarga
          titulo="No se pudieron consultar las citas del día"
          mensaje={resultado.error}
          onReintentar={recargar}
        />
      ) : null}
      {!resultado ? (
        <Cargando texto="Cargando citas del día…" />
      ) : !resultado.items ? null : resultado.items.length === 0 ? (
        <Vacio titulo="No hay citas para hoy en esta sede." />
      ) : (
        <div className={tabla.envoltura}>
          <table className={tabla.tabla} aria-label="Citas de hoy">
            <thead>
              <tr>
                <th scope="col">Hora</th>
                <th scope="col">Mascota</th>
                <th scope="col">Tutor</th>
                <th scope="col">Servicio</th>
                <th scope="col">Veterinario</th>
                <th scope="col">Estado</th>
                <th scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {resultado.items.map((cita) => {
                const hora = formatearHora(cita.inicio, zona);
                return (
                  <tr key={cita.citaId}>
                    <td>{hora}</td>
                    <td>{cita.mascota.nombre}</td>
                    <td>{cita.tutorNombre}</td>
                    <td>{cita.servicio?.nombre ?? '—'}</td>
                    <td>{cita.veterinario?.nombre ?? '—'}</td>
                    <td>
                      <Pill label={ESTADOS[cita.estado] ?? cita.estado} />
                    </td>
                    <td>
                      {cita.estado === 'PROGRAMADA' ? (
                        <div className={tabla.acciones}>
                          <Button
                            aria-label={`Registrar llegada de ${cita.mascota.nombre}, ${hora}`}
                            disabled={!puedeActuar}
                            onClick={() => void registrar(cita, 'llegada')}
                          >
                            Registrar llegada
                          </Button>
                          {ahora >= Date.parse(cita.inicio) + TOLERANCIA_MS ? (
                            <Button
                              variant="secondary"
                              aria-label={`No asistió · ${cita.mascota.nombre}, ${hora}`}
                              disabled={!puedeActuar}
                              onClick={() => void registrar(cita, 'inasistencia')}
                            >
                              No asistió
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
