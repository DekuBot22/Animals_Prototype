// Feature M3-003
import { useEffect, useState, type FormEvent } from 'react';
import {
  agregarFestivo,
  cargarColombia,
  listarFestivos,
  quitarFestivo,
  type Festivo,
} from '../../api/festivos';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { formatearFecha, zonaUsable } from '../../lib/fechas';

const anios = Array.from({ length: 81 }, (_, i) => 2020 + i);

function ListaFestivos({
  items,
  ocupado,
  quitar,
}: {
  items: Festivo[];
  ocupado: boolean;
  quitar: (id: string) => void;
}) {
  const [confirmar, setConfirmar] = useState<string | null>(null);
  return (
    <div className={tabla.envoltura}>
      <table className={tabla.tabla} aria-label="Festivos del año">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Nombre</th>
            <th>Origen</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {items.map((f) => {
            // La API ya entrega el día local. Representarlo sin aplicar un segundo desplazamiento.
            const fecha = formatearFecha(f.fecha, 'UTC');
            return (
              <tr key={f.id}>
                <td>
                  <time dateTime={f.fecha}>{fecha}</time>
                </td>
                <td>{f.nombre}</td>
                <td>{f.origen === 'MANUAL' ? 'Manual' : 'Calculado'}</td>
                <td>
                  {confirmar === f.id ? (
                    <div className={styles.grupo}>
                      <p>
                        ¿Quitar {f.nombre} del {fecha}?
                      </p>
                      <div className={tabla.acciones}>
                        <Button
                          variant="danger"
                          disabled={ocupado}
                          onClick={() => {
                            setConfirmar(null);
                            quitar(f.id);
                          }}
                        >
                          Confirmar retiro
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={ocupado}
                          onClick={() => setConfirmar(null)}
                        >
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      variant="secondary"
                      disabled={ocupado}
                      aria-label={'Quitar ' + f.nombre + ' del ' + fecha}
                      onClick={() => setConfirmar(f.id)}
                    >
                      Quitar
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function GestionarCalendarioDeFestivosPage() {
  const { sesion } = useAuth();
  const [anio, setAnio] = useState(() =>
    Number(
      new Intl.DateTimeFormat('es-CO', {
        year: 'numeric',
        timeZone: zonaUsable(sesion?.zonaHoraria),
      }).format(Date.now()),
    ),
  );
  const [items, setItems] = useState<Festivo[] | null>(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [intento, setIntento] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [fallo, setFallo] = useState<unknown>(null);
  const campos =
    fallo instanceof ErrorApi && fallo.codigoError === 'DATOS_INVALIDOS'
      ? erroresPorCampo(fallo)
      : {};
  useEffect(() => {
    let vigente = true;
    listarFestivos(anio).then(
      (datos) => {
        if (vigente) setItems(datos);
      },
      (error) => {
        if (vigente) setErrorCarga(mensajeDe(error));
      },
    );
    return () => {
      vigente = false;
    };
  }, [anio, intento]);

  function recargar(destino = anio) {
    setItems(null);
    setErrorCarga('');
    setAnio(destino);
    setIntento((i) => i + 1);
  }
  function limpiar() {
    setFallo(null);
    setMensaje('');
  }
  async function ejecutar(accion: () => Promise<string>, destino = anio) {
    if (ocupado) return;
    limpiar();
    setOcupado(true);
    try {
      setMensaje(await accion());
      recargar(destino);
    } catch (error) {
      setFallo(error);
      if (
        error instanceof ErrorApi &&
        (error.codigoError === 'FESTIVO_DUPLICADO' || error.codigoError === 'FESTIVO_NO_ENCONTRADO')
      ) {
        recargar(destino);
      }
    } finally {
      setOcupado(false);
    }
  }
  function agregar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = evento.currentTarget;
    const datos = new FormData(form);
    const fecha = String(datos.get('fecha'));
    const nombre = String(datos.get('nombre')).trim();
    void ejecutar(
      async () => {
        await agregarFestivo(fecha, nombre);
        form.reset();
        return 'Festivo agregado.';
      },
      Number(fecha.slice(0, 4)),
    );
  }
  function cargar() {
    void ejecutar(async () => {
      const { creados, existentes } = await cargarColombia(anio);
      return 'Festivos creados: ' + creados + '. Existentes: ' + existentes + '.';
    });
  }
  function quitar(id: string) {
    void ejecutar(async () => {
      await quitarFestivo(id);
      return 'Festivo retirado.';
    });
  }
  const bloqueado = ocupado || items === null;
  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Calendario de festivos</h1>
      <div className={styles.filtros}>
        <Campo etiqueta="Año" error={campos.anio}>
          {(props) => (
            <select
              {...props}
              className="control"
              value={anio}
              disabled={ocupado}
              onChange={(e) => {
                limpiar();
                recargar(Number(e.target.value));
              }}
            >
              {anios.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Button disabled={bloqueado} onClick={cargar}>
          Cargar festivos de Colombia
        </Button>
      </div>
      <Card aria-labelledby="agregar-festivo" className={styles.formulario}>
        <h2 className={styles.subtitulo} id="agregar-festivo">
          Festivo propio
        </h2>
        <form onSubmit={agregar} onChange={limpiar} className={styles.filtros}>
          <Campo etiqueta="Fecha" obligatorio error={campos.fecha}>
            {(props) => (
              <input
                {...props}
                className="control"
                name="fecha"
                type="date"
                required
                min="2020-01-01"
                max="2100-12-31"
                disabled={bloqueado}
              />
            )}
          </Campo>
          <Campo etiqueta="Nombre" obligatorio error={campos.nombre}>
            {(props) => (
              <input {...props} className="control" name="nombre" required disabled={bloqueado} />
            )}
          </Campo>
          <Button type="submit" disabled={bloqueado}>
            Agregar festivo
          </Button>
        </form>
      </Card>
      {fallo ? (
        <Notice variant="danger" title={mensajeDe(fallo)} />
      ) : mensaje ? (
        <Notice variant="success" title={mensaje} />
      ) : null}
      {errorCarga ? (
        <ErrorDeCarga mensaje={errorCarga} onReintentar={() => recargar()} />
      ) : !items ? (
        <Cargando />
      ) : items.length === 0 ? (
        <Vacio titulo={'No hay festivos en ' + anio} />
      ) : (
        <ListaFestivos items={items} ocupado={ocupado} quitar={quitar} />
      )}
    </div>
  );
}
