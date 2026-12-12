// Feature M2-009
import { useEffect, useRef, useState } from 'react';
import { ESTADOS } from '../../api/agenda';
import { ErrorApi, mensajeDe } from '../../api/http';
import {
  actualizarSala,
  consultarSala,
  type AccionSala,
  type CitaSalaEspera,
} from '../../api/sala-espera';
import { leerSedeActiva, useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import { Pill } from '../../components/ui/Pill';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora, formatearHora } from '../../lib/fechas';
import { navegador } from '../../lib/sso';

interface SalaProps {
  zona: string;
  veterinarioId?: string;
}

interface Resultado {
  refresco: number;
  items?: CitaSalaEspera[];
  error?: string;
}

export function ConsultarSalaDeEsperaPage(props: SalaProps) {
  const sede = useSedeActiva();
  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Sala de espera</h1>
      {sede ? (
        <SalaDeSede key={sede} sede={sede} {...props} />
      ) : (
        <Vacio titulo="Seleccione una sede para consultar la sala de espera." />
      )}
    </div>
  );
}

function SalaDeSede({ sede, zona, veterinarioId }: SalaProps & { sede: string }) {
  const [refresco, cambiarRefresco] = useState(0);
  const [resultado, guardarResultado] = useState<Resultado>();
  const [guardando, guardar] = useState(false);
  const [aviso, mostrarAviso] = useState<{ variant: 'success' | 'danger'; title: string }>();
  const montada = useRef(false);

  useEffect(() => {
    montada.current = true;
    const intervalo = window.setInterval(() => cambiarRefresco((actual) => actual + 1), 25_000);
    return () => {
      montada.current = false;
      window.clearInterval(intervalo);
    };
  }, []);

  useEffect(() => {
    let vigente = true;
    void consultarSala(sede).then(
      ({ items }) => {
        if (vigente) guardarResultado({ refresco, items });
      },
      (error: unknown) => {
        if (vigente)
          guardarResultado((anterior) => ({
            refresco,
            items: anterior?.items,
            error: mensajeDe(error),
          }));
      },
    );
    return () => {
      vigente = false;
    };
  }, [sede, refresco]);

  const puedeActuar =
    !guardando && resultado?.refresco === refresco && resultado.error === undefined;

  function recargar() {
    cambiarRefresco((actual) => actual + 1);
  }

  async function cambiar(cita: CitaSalaEspera, accion: AccionSala) {
    if (!puedeActuar) return;
    guardar(true);
    mostrarAviso(undefined);
    try {
      const cambio = await actualizarSala(sede, cita.citaId, accion, cita.version);
      if (!montada.current || leerSedeActiva() !== sede) return;
      if (cambio.estado === 'EN_ATENCION') {
        navegador.ir(cambio.urlAtencion);
      } else {
        mostrarAviso({ variant: 'success', title: 'Cita devuelta a la sala.' });
        recargar();
      }
    } catch (error) {
      if (!montada.current) return;
      mostrarAviso({ variant: 'danger', title: mensajeDe(error) });
      if (
        error instanceof ErrorApi &&
        (error.esConflictoDeVersion ||
          error.codigoError === 'TRANSICION_NO_PERMITIDA' ||
          error.codigoError === 'NO_ES_QUIEN_ATIENDE')
      )
        recargar();
    } finally {
      if (montada.current) guardar(false);
    }
  }

  return (
    <>
      {aviso ? <Notice {...aviso} /> : null}
      {resultado?.error !== undefined ? (
        <ErrorDeCarga
          titulo="No se pudo consultar la sala de espera"
          mensaje={resultado.error}
          onReintentar={recargar}
        />
      ) : null}
      {!resultado ? (
        <Cargando texto="Cargando sala de espera…" />
      ) : !resultado.items ? null : resultado.items.length === 0 ? (
        <Vacio titulo="No hay pacientes en la sala de espera de esta sede." />
      ) : (
        <div className={tabla.envoltura}>
          <table className={tabla.tabla} aria-label="Pacientes en sala de espera">
            <thead>
              <tr>
                <th scope="col">Mascota</th>
                <th scope="col">Alertas</th>
                <th scope="col">Llegada</th>
                <th scope="col">Espera</th>
                <th scope="col">Veterinario asignado</th>
                <th scope="col">Atiende</th>
                <th scope="col">Estado</th>
                {veterinarioId ? <th scope="col">Acciones</th> : null}
              </tr>
            </thead>
            <tbody>
              {resultado.items.map((cita) => (
                <tr key={cita.citaId}>
                  <td>
                    <strong>{cita.mascota.nombre}</strong>
                    <div>{cita.mascota.especie}</div>
                    {cita.tipo === 'URGENCIA' ? <Pill label="Urgencia" variant="warning" /> : null}
                  </td>
                  <td>
                    {cita.alertas.length ? (
                      <ul>
                        {cita.alertas.map(({ tipo, texto }, indice) => (
                          <li key={`${tipo}-${indice}`}>{texto}</li>
                        ))}
                      </ul>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>{cita.llegadaEn ? formatearFechaHora(cita.llegadaEn, zona) : '—'}</td>
                  <td>{cita.minutosEspera} min</td>
                  <td>{cita.veterinarioAsignado?.nombre ?? '—'}</td>
                  <td>{cita.atiende?.nombre ?? '—'}</td>
                  <td>
                    <Pill label={ESTADOS[cita.estado]} />
                  </td>
                  {veterinarioId ? (
                    <td>
                      {cita.estado === 'EN_SALA' ? (
                        <Button
                          disabled={!puedeActuar}
                          aria-label={`Atender a ${pacienteConLlegada(cita, zona)}`}
                          onClick={() => void cambiar(cita, 'atender')}
                        >
                          Atender
                        </Button>
                      ) : cita.atiende?.veterinarioId === veterinarioId ? (
                        <Button
                          variant="secondary"
                          disabled={!puedeActuar}
                          aria-label={`Devolver a la sala a ${pacienteConLlegada(cita, zona)}`}
                          onClick={() => void cambiar(cita, 'devolver-a-sala')}
                        >
                          Devolver a la sala
                        </Button>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function pacienteConLlegada(cita: CitaSalaEspera, zona: string): string {
  const llegada = cita.llegadaEn
    ? `llegó ${formatearHora(cita.llegadaEn, zona)}`
    : 'sin hora de llegada';
  return `${cita.mascota.nombre}, ${llegada}`;
}
