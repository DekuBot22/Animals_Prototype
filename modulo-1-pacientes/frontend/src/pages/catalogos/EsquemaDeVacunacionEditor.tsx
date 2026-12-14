// Feature M1-001
// Editor del esquema de vacunación de una especie (US2): reemplaza el esquema completo con
// `PUT /admin/esquemas-vacunacion/{especieId}`. Una dosis sin intervalo es la última (no genera
// próxima dosis); la que se quita queda retirada (inactiva) y se puede reincorporar.
import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  guardarEsquema,
  obtenerEsquema,
  type DosisApi,
  type EsquemaApi,
  type EspecieApi,
} from '../../api/catalogos';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Cargando, ErrorDeCarga } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import { Pill } from '../../components/ui/Pill';
import pantalla from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import styles from './ConfigurarEspeciesYEsquemasDeVacunas.module.css';

const PATRON_CODIGO_DOSIS = /^[A-Z0-9_]{2,30}$/;

interface DosisBorrador {
  /** Identidad de la fila en pantalla (el código aún puede estar vacío o repetido). */
  clave: number;
  dosisCodigo: string;
  nombre: string;
  orden: string;
  edadMinimaSemanas: string;
  intervaloDias: string;
  /** Una dosis que ya existe en el esquema no cambia de código (BR-001). */
  existente: boolean;
}

let contadorDeClaves = 0;

function borradorDe(d: DosisApi): DosisBorrador {
  contadorDeClaves += 1;
  return {
    clave: contadorDeClaves,
    dosisCodigo: d.dosisCodigo,
    nombre: d.nombre,
    orden: String(d.orden),
    edadMinimaSemanas: String(d.edadMinimaSemanas),
    intervaloDias: d.intervaloDias === null ? '' : String(d.intervaloDias),
    existente: true,
  };
}

function dosisNueva(orden: number): DosisBorrador {
  contadorDeClaves += 1;
  return {
    clave: contadorDeClaves,
    dosisCodigo: '',
    nombre: '',
    orden: String(orden),
    edadMinimaSemanas: '0',
    intervaloDias: '',
    existente: false,
  };
}

const esEntero = (valor: string) => /^\d+$/.test(valor.trim());

/** Reglas del backend (`EsquemaVacunacion`), para marcar el campo antes de enviar. */
export function validarBorrador(nombre: string, dosis: DosisBorrador[]): Record<string, string> {
  const errores: Record<string, string> = {};
  if (!nombre.trim()) errores.nombre = 'Escriba el nombre del esquema.';
  const vistos = new Set<string>();
  dosis.forEach((d, i) => {
    const codigo = d.dosisCodigo.trim();
    if (!PATRON_CODIGO_DOSIS.test(codigo)) {
      errores[`${i}.dosisCodigo`] = 'De 2 a 30 letras mayúsculas, dígitos o guiones bajos.';
    } else if (vistos.has(codigo)) {
      errores[`${i}.dosisCodigo`] = 'Dos dosis del esquema tienen el mismo código.';
    }
    vistos.add(codigo);
    if (!d.nombre.trim()) errores[`${i}.nombre`] = 'Obligatorio.';
    if (!esEntero(d.orden) || Number(d.orden) < 1) errores[`${i}.orden`] = 'Entero desde 1.';
    if (!esEntero(d.edadMinimaSemanas)) errores[`${i}.edadMinimaSemanas`] = 'Entero desde 0.';
    if (
      d.intervaloDias.trim() !== '' &&
      (!esEntero(d.intervaloDias) || Number(d.intervaloDias) < 1)
    ) {
      errores[`${i}.intervaloDias`] = 'Entero desde 1, o vacío para la última dosis.';
    }
  });
  return errores;
}

export function EsquemaDeVacunacionEditor({ especie }: { especie: EspecieApi }) {
  const { sesion } = useAuth();
  const [esquema, setEsquema] = useState<EsquemaApi | null>(null);
  const [nombre, setNombre] = useState('');
  const [dosis, setDosis] = useState<DosisBorrador[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setErrorCarga(null);
    try {
      const recibido = await obtenerEsquema(especie.especieId);
      setEsquema(recibido);
      setNombre(recibido.nombre ?? `Esquema de ${especie.nombre}`);
      setDosis(recibido.dosis.filter((d) => d.activa).map(borradorDe));
      setErrores({});
    } catch (causa) {
      setErrorCarga(mensajeDe(causa));
    } finally {
      setCargando(false);
    }
  }, [especie.especieId, especie.nombre]);

  useEffect(() => {
    setAviso(null);
    setError(null);
    void cargar();
  }, [cargar]);

  const cambiar = (clave: number, cambios: Partial<DosisBorrador>) =>
    setDosis((actuales) => actuales.map((d) => (d.clave === clave ? { ...d, ...cambios } : d)));

  const codigosEnUso = new Set(dosis.map((d) => d.dosisCodigo));
  const retiradas = (esquema?.dosis ?? []).filter(
    (d) => !d.activa && !codigosEnUso.has(d.dosisCodigo),
  );

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    setAviso(null);
    const locales = validarBorrador(nombre, dosis);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;

    setEnviando(true);
    try {
      const guardado = await guardarEsquema(especie.especieId, {
        nombre: nombre.trim(),
        ...(esquema && esquema.version > 0 ? { version: esquema.version } : {}),
        dosis: dosis.map((d) => ({
          dosisCodigo: d.dosisCodigo.trim(),
          nombre: d.nombre.trim(),
          orden: Number(d.orden),
          edadMinimaSemanas: Number(d.edadMinimaSemanas),
          ...(d.intervaloDias.trim() === '' ? {} : { intervaloDias: Number(d.intervaloDias) }),
        })),
      });
      setEsquema(guardado);
      setNombre(guardado.nombre ?? nombre);
      setDosis(guardado.dosis.filter((d) => d.activa).map(borradorDe));
      setAviso('Esquema guardado. Las próximas dosis ya calculadas no cambian.');
    } catch (causa) {
      const detalles: Record<string, string> = {};
      if (causa instanceof ErrorApi) {
        for (const d of causa.detalles) {
          const campo = d.campo.replace(/^dosis\./, '');
          if (!(campo in detalles)) detalles[campo] = d.problema;
        }
      }
      setErrores(detalles);
      setError(mensajeDe(causa));
      // Otra persona cambió el esquema: se muestra su aviso y se vuelve a leer lo vigente.
      if (causa instanceof ErrorApi && causa.esConflictoDeVersion) {
        const mensaje = causa.message;
        await cargar();
        setError(mensaje);
      }
    } finally {
      setEnviando(false);
    }
  }

  if (cargando && !esquema) return <Cargando texto="Cargando esquema…" />;
  if (errorCarga) return <ErrorDeCarga mensaje={errorCarga} onReintentar={() => void cargar()} />;
  if (!esquema) return null;

  return (
    <form
      className={pantalla.formulario}
      onSubmit={enviar}
      noValidate
      aria-label="Esquema de vacunación"
    >
      {esquema.version > 0 && esquema.actualizadoEn ? (
        <p className={tabla.secundario}>
          Última modificación: {formatearFechaHora(esquema.actualizadoEn, sesion?.zonaHoraria)}
        </p>
      ) : (
        <p className={tabla.secundario}>
          Esta especie aún no tiene esquema de vacunación guardado.
        </p>
      )}

      <Campo etiqueta="Nombre del esquema" obligatorio error={errores.nombre}>
        {(props) => (
          <input
            {...props}
            className="control"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        )}
      </Campo>

      {dosis.length === 0 ? (
        <p className={tabla.secundario}>El esquema no tiene dosis. Agregue la primera.</p>
      ) : (
        <div className={tabla.envoltura}>
          <table className={styles.dosis}>
            <thead>
              <tr>
                <th scope="col">Código</th>
                <th scope="col">Nombre</th>
                <th scope="col">Orden</th>
                <th scope="col">Edad mínima (semanas)</th>
                <th scope="col">Intervalo (días)</th>
                <th scope="col">Acción</th>
              </tr>
            </thead>
            <tbody>
              {dosis.map((d, i) => {
                const celda = (
                  campo: keyof Pick<
                    DosisBorrador,
                    'dosisCodigo' | 'nombre' | 'orden' | 'edadMinimaSemanas' | 'intervaloDias'
                  >,
                  etiqueta: string,
                  extra: { tipo?: string; soloLectura?: boolean; ayuda?: string } = {},
                ) => (
                  <td>
                    <input
                      className="control"
                      aria-label={`${etiqueta} de la dosis ${i + 1}`}
                      aria-invalid={errores[`${i}.${campo}`] ? true : undefined}
                      type={extra.tipo ?? 'text'}
                      readOnly={extra.soloLectura}
                      placeholder={extra.ayuda}
                      value={d[campo]}
                      onChange={(e) =>
                        cambiar(d.clave, {
                          [campo]:
                            campo === 'dosisCodigo' ? e.target.value.toUpperCase() : e.target.value,
                        })
                      }
                    />
                    {errores[`${i}.${campo}`] && (
                      <p className={styles.errorCelda}>{errores[`${i}.${campo}`]}</p>
                    )}
                  </td>
                );
                return (
                  <tr key={d.clave}>
                    {celda('dosisCodigo', 'Código', { soloLectura: d.existente })}
                    {celda('nombre', 'Nombre')}
                    {celda('orden', 'Orden', { tipo: 'number' })}
                    {celda('edadMinimaSemanas', 'Edad mínima', { tipo: 'number' })}
                    {celda('intervaloDias', 'Intervalo', { tipo: 'number', ayuda: 'Última dosis' })}
                    <td>
                      <Button
                        variant="secondary"
                        aria-label={`Quitar la dosis ${i + 1}`}
                        onClick={() => setDosis((a) => a.filter((x) => x.clave !== d.clave))}
                      >
                        Quitar
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div>
        <Button
          variant="secondary"
          onClick={() =>
            setDosis((a) => [
              ...a,
              dosisNueva(Math.max(0, ...a.map((x) => Number(x.orden) || 0)) + 1),
            ])
          }
        >
          Agregar dosis
        </Button>
      </div>

      {retiradas.length > 0 && (
        <div className={pantalla.bloque}>
          <h3 className={pantalla.subtitulo}>Dosis retiradas</h3>
          <p className={tabla.secundario}>
            Quedan en el historial y conservan su código; no se ofrecen en dosis nuevas.
          </p>
          <ul className={styles.retiradas}>
            {retiradas.map((r) => (
              <li key={r.dosisCodigo} className={styles.retirada}>
                <span>
                  {r.nombre} <Pill label={r.dosisCodigo} variant="neutral" />
                </span>
                <Button
                  variant="secondary"
                  aria-label={`Reincorporar ${r.nombre}`}
                  onClick={() => setDosis((a) => [...a, borradorDe({ ...r, activa: true })])}
                >
                  Reincorporar
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {aviso && <Notice variant="success" title={aviso} />}
      {error && (
        <Notice variant="danger" title="No se pudo guardar el esquema" description={error} />
      )}
      <div>
        <Button type="submit" disabled={enviando}>
          {enviando ? 'Guardando…' : 'Guardar esquema'}
        </Button>
      </div>
    </form>
  );
}
