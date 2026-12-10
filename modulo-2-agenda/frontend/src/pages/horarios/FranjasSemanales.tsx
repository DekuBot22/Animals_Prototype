// Feature M2-001
import { useRef, useState, type FormEvent } from 'react';
import type { Franja, SedeHorarios, Veterinario } from '../../api/horarios';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Vacio } from '../../components/ui/Estados';
import styles from '../../components/ui/Pantalla.module.css';

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const HORAS = Array.from(
  { length: 97 },
  (_, indice) =>
    `${String(Math.floor(indice / 4)).padStart(2, '0')}:${String((indice % 4) * 15).padStart(2, '0')}`,
);
interface FilaFranja {
  clave: number;
  franja: Franja;
}

interface Props {
  veterinario: Veterinario;
  sedes: SedeHorarios[];
  soloLectura: boolean;
  guardando: boolean;
  alGuardar(franjas: Franja[]): void;
}

export function FranjasSemanales({ veterinario, sedes, soloLectura, guardando, alGuardar }: Props) {
  const [filas, setFilas] = useState<FilaFranja[]>(() =>
    veterinario.franjas.map((franja, clave) => ({ franja, clave })),
  );
  const siguienteClave = useRef(veterinario.franjas.length);
  const disponibles = sedes.filter(
    (sede) => sede.activa && veterinario.sedes.includes(sede.sedeId),
  );
  const nombreSede = (id: string) =>
    sedes.find((sede) => sede.sedeId === id)?.nombre ?? `Sede ${id}`;

  function cambiar(clave: number, cambio: Partial<Franja>) {
    setFilas((actuales) =>
      actuales.map((fila) =>
        fila.clave === clave ? { ...fila, franja: { ...fila.franja, ...cambio } } : fila,
      ),
    );
  }

  function agregar() {
    const sede = disponibles[0];
    if (!sede) return;
    const clave = siguienteClave.current++;
    const franja = { sedeId: sede.sedeId, diaSemana: 1, horaInicio: '08:00', horaFin: '12:00' };
    setFilas((actuales) => [...actuales, { clave, franja }]);
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    alGuardar(filas.map(({ franja }) => franja));
  }

  if (soloLectura) {
    return veterinario.franjas.length === 0 ? (
      <Vacio titulo="Sin franjas semanales" />
    ) : (
      <ul>
        {veterinario.franjas.map((franja) => (
          <li key={`${franja.diaSemana}-${franja.horaInicio}`}>
            {DIAS[franja.diaSemana - 1]}, {franja.horaInicio}–{franja.horaFin},{' '}
            {nombreSede(franja.sedeId)}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <form className={styles.formulario} onSubmit={enviar}>
      {filas.length === 0 && <Vacio titulo="Sin franjas semanales" />}
      {filas.map(({ clave, franja }, indice) => (
        <fieldset className={styles.grupo} key={clave} disabled={guardando}>
          <legend>Franja {indice + 1}</legend>
          <div className={styles.rejilla}>
            <Campo etiqueta="Sede">
              {(props) => (
                <select
                  {...props}
                  className="control"
                  value={franja.sedeId}
                  onChange={(evento) => cambiar(clave, { sedeId: evento.target.value })}
                >
                  {!disponibles.some((s) => s.sedeId === franja.sedeId) && (
                    <option value={franja.sedeId}>
                      {nombreSede(franja.sedeId)} (no disponible)
                    </option>
                  )}
                  {disponibles.map((sede) => (
                    <option key={sede.sedeId} value={sede.sedeId}>
                      {sede.nombre}
                    </option>
                  ))}
                </select>
              )}
            </Campo>
            <Campo etiqueta="Día">
              {(props) => (
                <select
                  {...props}
                  className="control"
                  value={franja.diaSemana}
                  onChange={(evento) => cambiar(clave, { diaSemana: Number(evento.target.value) })}
                >
                  {DIAS.map((dia, posicion) => (
                    <option key={dia} value={posicion + 1}>
                      {dia}
                    </option>
                  ))}
                </select>
              )}
            </Campo>
            <Campo etiqueta="Hora de inicio">
              {(props) => (
                <select
                  {...props}
                  className="control"
                  value={franja.horaInicio}
                  onChange={(evento) => cambiar(clave, { horaInicio: evento.target.value })}
                >
                  {HORAS.slice(0, -1).map((hora) => (
                    <option key={hora}>{hora}</option>
                  ))}
                </select>
              )}
            </Campo>
            <Campo etiqueta="Hora de fin">
              {(props) => (
                <select
                  {...props}
                  className="control"
                  value={franja.horaFin}
                  onChange={(evento) => cambiar(clave, { horaFin: evento.target.value })}
                >
                  {HORAS.slice(1).map((hora) => (
                    <option key={hora}>{hora}</option>
                  ))}
                </select>
              )}
            </Campo>
          </div>
          <div>
            <Button
              variant="secondary"
              onClick={() => setFilas((actuales) => actuales.filter((f) => f.clave !== clave))}
            >
              Quitar franja {indice + 1}
            </Button>
          </div>
        </fieldset>
      ))}
      <div className={styles.cabecera}>
        <Button
          variant="secondary"
          onClick={agregar}
          disabled={guardando || disponibles.length === 0}
        >
          Agregar franja
        </Button>
        <Button type="submit" disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar franjas'}
        </Button>
      </div>
    </form>
  );
}
