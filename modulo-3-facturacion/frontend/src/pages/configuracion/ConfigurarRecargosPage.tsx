// Feature M3-002
// Feature M3-003
import { useEffect, useId, useState, type FormEvent } from 'react';
import campo from '../../components/ui/Campo.module.css';
import { ErrorApi, mensajeDe } from '../../api/http';
import {
  CATEGORIAS,
  guardarRegla,
  obtenerReglas,
  simularRecargo,
  type CategoriaServicio,
  type Regla,
  type TipoRecargo,
} from '../../api/recargos';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { zonaUsable } from '../../lib/fechas';
import { conOffsetLocal } from '../../lib/hora-recargo';

const nombres = { NOCTURNO: 'nocturno', FESTIVO: 'festivo' };
const categorias = Object.keys(CATEGORIAS) as CategoriaServicio[];

function useEnvio() {
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [fallo, setFallo] = useState<unknown>(null);
  function limpiar() {
    setMensaje('');
    setFallo(null);
  }
  async function enviar(accion: () => Promise<string>) {
    if (ocupado) return;
    limpiar();
    setOcupado(true);
    try {
      setMensaje(await accion());
    } catch (error) {
      setFallo(error);
    } finally {
      setOcupado(false);
    }
  }
  const campos =
    fallo instanceof ErrorApi && fallo.codigoError === 'DATOS_INVALIDOS'
      ? erroresPorCampo(fallo)
      : {};
  const aviso = fallo ? (
    <Notice variant="danger" title={mensajeDe(fallo)} />
  ) : mensaje ? (
    <Notice variant="success" title={mensaje} />
  ) : null;
  return { enviar, ocupado, aviso, campos, limpiar };
}

function FormularioRegla({
  tipo,
  regla,
  actualizar,
}: {
  tipo: TipoRecargo;
  regla?: Regla;
  actualizar(regla: Regla): void;
}) {
  const { enviar, ocupado, aviso, campos, limpiar } = useEnvio();
  const nombre = nombres[tipo];
  const ayudaCategorias = useId();
  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const cuerpo: Regla = {
      tipo,
      version: regla?.version,
      porcentaje: String(datos.get('porcentaje')).trim().replace(',', '.'),
      activa: datos.has('activa'),
      categoriasServicio: datos.getAll('categoriasServicio') as CategoriaServicio[],
      ...(tipo === 'NOCTURNO'
        ? { horaInicio: String(datos.get('horaInicio')), horaFin: String(datos.get('horaFin')) }
        : { incluyeDomingos: datos.has('incluyeDomingos') }),
    };
    void enviar(async () => {
      try {
        actualizar(await guardarRegla(cuerpo));
        return 'Recargo ' + nombre + ' guardado.';
      } catch (error) {
        if (error instanceof ErrorApi && error.esConflictoDeVersion) {
          const vigente = (await obtenerReglas()).find((r) => r.tipo === tipo);
          if (vigente) actualizar(vigente);
        }
        throw error;
      }
    });
  }

  return (
    <Card aria-labelledby={tipo} className={styles.formulario}>
      <h2 id={tipo} className={styles.subtitulo}>
        Recargo {nombre}
      </h2>
      {aviso}
      <form
        key={regla?.version ?? 'nueva'}
        className={styles.formulario}
        onSubmit={guardar}
        onChange={limpiar}
      >
        <fieldset className={styles.grupo} disabled={ocupado}>
          <div className={styles.rejilla}>
            <Campo
              etiqueta="Porcentaje (%)"
              obligatorio
              error={campos.porcentaje}
              ayuda="De 0 a 100, con hasta dos decimales."
            >
              {(props) => (
                <input
                  {...props}
                  className="control"
                  name="porcentaje"
                  inputMode="decimal"
                  defaultValue={regla?.porcentaje}
                  required
                />
              )}
            </Campo>
            {tipo === 'NOCTURNO' ? (
              <>
                <Campo etiqueta="Hora de inicio" obligatorio error={campos.horaInicio}>
                  {(props) => (
                    <input
                      {...props}
                      className="control"
                      name="horaInicio"
                      type="time"
                      defaultValue={regla?.horaInicio}
                      required
                    />
                  )}
                </Campo>
                <Campo
                  etiqueta="Hora de fin"
                  obligatorio
                  error={campos.horaFin}
                  ayuda="A esta hora deja de aplicar."
                >
                  {(props) => (
                    <input
                      {...props}
                      className="control"
                      name="horaFin"
                      type="time"
                      defaultValue={regla?.horaFin}
                      required
                    />
                  )}
                </Campo>
              </>
            ) : (
              <Campo etiqueta="Incluir domingos" error={campos.incluyeDomingos}>
                {(props) => (
                  <div className={styles.opcion}>
                    <input
                      {...props}
                      name="incluyeDomingos"
                      type="checkbox"
                      defaultChecked={regla?.incluyeDomingos}
                    />
                  </div>
                )}
              </Campo>
            )}
            <Campo etiqueta="Regla activa" error={campos.activa}>
              {(props) => (
                <div className={styles.opcion}>
                  <input {...props} name="activa" type="checkbox" defaultChecked={regla?.activa} />
                </div>
              )}
            </Campo>
          </div>
          <fieldset
            className={styles.grupo}
            aria-describedby={ayudaCategorias}
            aria-invalid={campos.categoriasServicio ? true : undefined}
          >
            <legend>
              Categorías de servicio
              <span className={campo.obligatorio} aria-hidden="true">
                {' '}
                *
              </span>
            </legend>
            <div className={styles.rejilla}>
              {categorias.map((c) => (
                <label className={styles.opcion} key={c}>
                  <input
                    name="categoriasServicio"
                    value={c}
                    type="checkbox"
                    defaultChecked={regla?.categoriasServicio.includes(c)}
                  />
                  {CATEGORIAS[c]}
                </label>
              ))}
            </div>
            <p
              id={ayudaCategorias}
              className={campos.categoriasServicio ? campo.error : campo.ayuda}
            >
              {campos.categoriasServicio || 'Seleccione al menos una categoría.'}
            </p>
          </fieldset>
        </fieldset>
        <div>
          <Button type="submit" disabled={ocupado}>
            {ocupado ? 'Guardando…' : 'Guardar recargo ' + nombre}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Simulacion({ zona }: { zona: string }) {
  const { enviar, ocupado, aviso, campos, limpiar } = useEnvio();
  function simular(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    void enviar(async () => {
      const fechaHora = conOffsetLocal(String(datos.get('fechaHora')), zona);
      if (!fechaHora)
        throw new ErrorApi(400, 'DATOS_INVALIDOS', 'Revise la hora de la consulta.', [
          { campo: 'fechaHora', problema: 'Esta hora no existe en la zona de la clínica.' },
        ]);
      const { tipo, porcentaje } = await simularRecargo(
        fechaHora,
        datos.get('categoriaServicio') as CategoriaServicio,
      );
      return tipo ? 'Recargo ' + nombres[tipo] + ' del ' + porcentaje + ' %' : 'Sin recargo';
    });
  }
  return (
    <Card aria-labelledby="simulacion" className={styles.formulario}>
      <h2 id="simulacion" className={styles.subtitulo}>
        Simulación
      </h2>
      <p>La simulación usa las reglas guardadas y la hora local de la clínica ({zona}).</p>
      <form onSubmit={simular} onChange={limpiar} className={styles.formulario}>
        <fieldset disabled={ocupado} className={styles.grupo}>
          <div className={styles.rejilla}>
            <Campo etiqueta="Fecha y hora de inicio" obligatorio error={campos.fechaHora}>
              {(props) => (
                <input
                  {...props}
                  className="control"
                  name="fechaHora"
                  type="datetime-local"
                  required
                />
              )}
            </Campo>
            <Campo etiqueta="Categoría de servicio" obligatorio error={campos.categoriaServicio}>
              {(props) => (
                <select {...props} className="control" name="categoriaServicio">
                  {categorias.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORIAS[c]}
                    </option>
                  ))}
                </select>
              )}
            </Campo>
          </div>
        </fieldset>
        <div>
          <Button type="submit" disabled={ocupado}>
            {ocupado ? 'Simulando…' : 'Simular'}
          </Button>
        </div>
        {aviso}
      </form>
    </Card>
  );
}

export function ConfigurarRecargosPage() {
  const { sesion } = useAuth();
  const [reglas, setReglas] = useState<Regla[] | null>(null);
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    let vigente = true;
    obtenerReglas().then(
      (datos) => {
        if (vigente) setReglas(datos);
      },
      (fallo) => {
        if (vigente) setError(mensajeDe(fallo));
      },
    );
    return () => {
      vigente = false;
    };
  }, [intento]);
  function actualizar(regla: Regla) {
    setReglas((previas) => [...(previas ?? []).filter((r) => r.tipo !== regla.tipo), regla]);
  }
  const noche = reglas?.find((r) => r.tipo === 'NOCTURNO');
  const festivo = reglas?.find((r) => r.tipo === 'FESTIVO');
  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Recargos nocturno y festivo</h1>
      <p>
        Si coinciden las dos reglas, se aplica el porcentaje mayor sobre el precio base del
        servicio.
      </p>
      {error ? (
        <ErrorDeCarga
          mensaje={error}
          onReintentar={() => {
            setError('');
            setIntento((i) => i + 1);
          }}
        />
      ) : !reglas ? (
        <Cargando />
      ) : (
        <>
          {reglas.length === 0 && <Vacio titulo="Aún no hay recargos configurados" />}
          <FormularioRegla tipo="NOCTURNO" regla={noche} actualizar={actualizar} />
          <FormularioRegla tipo="FESTIVO" regla={festivo} actualizar={actualizar} />
          <Simulacion
            key={[noche?.version, festivo?.version].join('-')}
            zona={zonaUsable(sesion?.zonaHoraria)}
          />
        </>
      )}
    </div>
  );
}
