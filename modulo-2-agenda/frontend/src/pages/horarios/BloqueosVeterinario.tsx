// Feature M2-001
import { useState, type FormEvent } from 'react';
import {
  crearBloqueo,
  eliminarBloqueo,
  type Bloqueo,
  type DatosBloqueo,
  type Veterinario,
} from '../../api/horarios';
import { ErrorApi, mensajeDe, type CitaEnErrorApi } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { fechaBloqueo } from './fecha-bloqueo';

const MOTIVOS: Record<DatosBloqueo['motivo'], string> = {
  VACACIONES: 'Vacaciones',
  PERMISO: 'Permiso',
  CAPACITACION: 'Capacitación',
  OTRO: 'Otro',
};

export function ListaCitas({ citas, zona }: { citas: CitaEnErrorApi[]; zona: string }) {
  return (
    <ul>
      {citas.map((cita) => (
        <li key={cita.citaId}>
          {cita.mascotaNombre} · {formatearFechaHora(cita.inicio, zona)}
        </li>
      ))}
    </ul>
  );
}

export function BloqueosVeterinario({
  veterinario,
  bloqueos,
  zona,
  alCrear,
  alEliminar,
}: {
  veterinario: Veterinario;
  bloqueos: Bloqueo[];
  zona: string;
  alCrear(bloqueo: Bloqueo): void;
  alEliminar(id: string): void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<{ mensaje: string; citas?: CitaEnErrorApi[] } | null>(null);

  async function registrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const campos = new FormData(formulario);
    const inicio = fechaBloqueo(String(campos.get('inicio')), zona);
    const fin = fechaBloqueo(String(campos.get('fin')), zona);
    if (!inicio || !fin) {
      setError({
        mensaje: 'Revise la fecha y hora de inicio y fin en la zona horaria de la clínica.',
      });
      return;
    }
    const observacion = String(campos.get('observacion') ?? '').trim();
    const datos: DatosBloqueo = {
      inicio,
      fin,
      veterinarioId: veterinario.veterinarioId,
      motivo: campos.get('motivo') as DatosBloqueo['motivo'],
      ...(observacion ? { observacion } : {}),
    };
    setError(null);
    setOcupado(true);
    try {
      const { bloqueoId } = await crearBloqueo(datos);
      alCrear({ ...datos, bloqueoId });
      formulario.reset();
    } catch (causa) {
      setError({
        mensaje: mensajeDe(causa),
        citas: causa instanceof ErrorApi ? causa.citas : undefined,
      });
    } finally {
      setOcupado(false);
    }
  }

  async function quitar(id: string) {
    setError(null);
    setOcupado(true);
    try {
      await eliminarBloqueo(id);
      alEliminar(id);
    } catch (causa) {
      setError({ mensaje: mensajeDe(causa) });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className={styles.formulario}>
      {error && (
        <Notice variant="danger" title={error.mensaje}>
          {error.citas && error.citas.length > 0 && <ListaCitas citas={error.citas} zona={zona} />}
        </Notice>
      )}
      {bloqueos.length === 0 ? (
        <Vacio titulo="Sin bloqueos registrados" />
      ) : (
        <ul className={styles.formulario}>
          {bloqueos.map((bloqueo) => (
            <li key={bloqueo.bloqueoId}>
              <div className={styles.cabecera}>
                <div>
                  <strong>{MOTIVOS[bloqueo.motivo]}</strong>
                  <div>
                    {formatearFechaHora(bloqueo.inicio, zona)} –{' '}
                    {formatearFechaHora(bloqueo.fin, zona)}
                  </div>
                  {bloqueo.observacion && <p>{bloqueo.observacion}</p>}
                </div>
                <Button
                  variant="secondary"
                  aria-label={`Quitar bloqueo de ${MOTIVOS[bloqueo.motivo]} del ${formatearFechaHora(bloqueo.inicio, zona)}`}
                  disabled={ocupado}
                  onClick={() => void quitar(bloqueo.bloqueoId)}
                >
                  Quitar bloqueo
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {veterinario.activoEnM0 && veterinario.franjas.length > 0 && (
        <form className={styles.formulario} onSubmit={(evento) => void registrar(evento)}>
          <fieldset className={styles.grupo} disabled={ocupado}>
            <legend>Registrar bloqueo ({zona})</legend>
            <div className={styles.rejilla}>
              <Campo etiqueta="Inicio del bloqueo" obligatorio>
                {(props) => (
                  <input
                    {...props}
                    className="control"
                    name="inicio"
                    type="datetime-local"
                    required
                  />
                )}
              </Campo>
              <Campo etiqueta="Fin del bloqueo" obligatorio>
                {(props) => (
                  <input {...props} className="control" name="fin" type="datetime-local" required />
                )}
              </Campo>
              <Campo etiqueta="Motivo" obligatorio>
                {(props) => (
                  <select {...props} className="control" name="motivo" required>
                    {Object.entries(MOTIVOS).map(([motivo, etiqueta]) => (
                      <option key={motivo} value={motivo}>
                        {etiqueta}
                      </option>
                    ))}
                  </select>
                )}
              </Campo>
              <Campo etiqueta="Observación">
                {(props) => <input {...props} className="control" name="observacion" />}
              </Campo>
            </div>
            <div>
              <Button type="submit">Registrar bloqueo</Button>
            </div>
          </fieldset>
        </form>
      )}
    </div>
  );
}
