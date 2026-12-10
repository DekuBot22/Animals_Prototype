// Feature M2-001
import { useEffect, useState } from 'react';
import {
  guardarFranjas,
  listarBloqueos,
  listarVeterinarios,
  sincronizarPlataforma,
  type Bloqueo,
  type Franja,
  type ListaVeterinarios,
  type Veterinario,
} from '../../api/horarios';
import { ErrorApi, mensajeDe, type CitaEnErrorApi } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import { formatearFechaHora, zonaUsable } from '../../lib/fechas';
import { BloqueosVeterinario, ListaCitas } from './BloqueosVeterinario';
import { FranjasSemanales } from './FranjasSemanales';

export function GestionarHorariosDeVeterinariosPage() {
  const { sesion } = useAuth();
  const [datos, setDatos] = useState<ListaVeterinarios | null>(null);
  const [bloqueos, setBloqueos] = useState<Bloqueo[]>([]);
  const [zonaClinica, setZonaClinica] = useState<string>();
  const [seleccion, setSeleccion] = useState('');
  const [revision, setRevision] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [errorSincronizacion, setErrorSincronizacion] = useState('');
  const [errorFranjas, setErrorFranjas] = useState('');
  const [resultado, setResultado] = useState<CitaEnErrorApi[] | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    setErrorCarga('');
    setErrorSincronizacion('');
    const agenda = Promise.all([listarVeterinarios(), listarBloqueos()]);
    void Promise.allSettled([agenda, sincronizarPlataforma()]).then(([horarios, plataforma]) => {
      if (!vigente) return;
      if (horarios.status === 'fulfilled') {
        const [veterinarios, bloqueosActuales] = horarios.value;
        setDatos(veterinarios);
        setBloqueos(bloqueosActuales.items);
      } else {
        setErrorCarga(mensajeDe(horarios.reason));
      }
      if (plataforma.status === 'fulfilled') {
        setZonaClinica(plataforma.value.clinica.zonaHoraria);
      } else {
        setErrorSincronizacion(mensajeDe(plataforma.reason));
      }
      setCargando(false);
    });
    return () => {
      vigente = false;
    };
  }, [revision]);

  const zona = zonaUsable(zonaClinica ?? sesion?.zonaHoraria);
  const veterinario =
    datos?.items.find((item) => item.veterinarioId === seleccion) ?? datos?.items[0];
  const copiaLocal = datos?.origen === 'COPIA_LOCAL';

  async function guardar(vet: Veterinario, franjas: Franja[]) {
    setGuardando(true);
    setErrorFranjas('');
    setResultado(null);
    try {
      const respuesta = await guardarFranjas(vet.veterinarioId, franjas, vet.version);
      setDatos(
        (actuales) =>
          actuales && {
            ...actuales,
            items: actuales.items.map((item) =>
              item.veterinarioId === vet.veterinarioId
                ? { ...item, franjas, version: respuesta.version }
                : item,
            ),
          },
      );
      setResultado(respuesta.citasFueraDeHorario);
    } catch (causa) {
      setErrorFranjas(mensajeDe(causa));
      if (
        causa instanceof ErrorApi &&
        (causa.esConflictoDeVersion || causa.codigoError === 'PLATAFORMA_NO_DISPONIBLE')
      ) {
        setRevision((actual) => actual + 1);
      }
    } finally {
      setGuardando(false);
    }
  }

  function recargar() {
    setErrorFranjas('');
    setResultado(null);
    setRevision((actual) => actual + 1);
  }

  return (
    <div className={styles.pagina}>
      <header className={styles.cabecera}>
        <h1 className={styles.titulo}>Horarios de veterinarios</h1>
        <Button variant="secondary" onClick={recargar} disabled={cargando || guardando}>
          Actualizar datos
        </Button>
      </header>
      {errorFranjas && <Notice variant="danger" title={errorFranjas} />}
      {cargando ? (
        <Cargando texto="Cargando horarios…" />
      ) : errorCarga ? (
        <ErrorDeCarga mensaje={errorCarga} onReintentar={recargar} />
      ) : (
        <>
          {copiaLocal && (
            <Notice
              variant="warning"
              title="Está viendo datos guardados"
              description={[
                datos.sincronizadoEn
                  ? `Última sincronización: ${formatearFechaHora(datos.sincronizadoEn, zona)}.`
                  : '',
                'Podrá guardar cambios en las franjas cuando Plataforma vuelva a estar disponible.',
              ]
                .filter(Boolean)
                .join(' ')}
            />
          )}
          {errorSincronizacion && !copiaLocal && (
            <Notice
              variant="warning"
              title="No se pudo actualizar la copia de Plataforma"
              description={errorSincronizacion}
            />
          )}
          {veterinario ? (
            <>
              <div className={styles.filtros}>
                <Campo etiqueta="Veterinario">
                  {(props) => (
                    <select
                      {...props}
                      className="control"
                      disabled={guardando}
                      value={veterinario.veterinarioId}
                      onChange={(evento) => {
                        setSeleccion(evento.target.value);
                        setErrorFranjas('');
                        setResultado(null);
                      }}
                    >
                      {datos?.items.map((item) => (
                        <option key={item.veterinarioId} value={item.veterinarioId}>
                          {item.nombre}
                          {item.activoEnM0 ? '' : ' (inactivo en M0)'}
                        </option>
                      ))}
                    </select>
                  )}
                </Campo>
              </div>
              <Card className={styles.formulario}>
                <h2 className={styles.subtitulo}>Franjas semanales</h2>
                {!veterinario.activoEnM0 && (
                  <Notice variant="warning" title="Veterinario inactivo en M0" />
                )}
                {resultado &&
                  (resultado.length > 0 ? (
                    <Notice
                      variant="warning"
                      title="Franjas guardadas"
                      description="Reprograme las citas que quedaron fuera de horario."
                    >
                      <ListaCitas citas={resultado} zona={zona} />
                    </Notice>
                  ) : (
                    <Notice variant="success" title="Franjas guardadas" />
                  ))}
                <FranjasSemanales
                  key={`${veterinario.veterinarioId}-${veterinario.version}-${revision}`}
                  veterinario={veterinario}
                  sedes={datos?.sedes ?? []}
                  soloLectura={copiaLocal || !veterinario.activoEnM0}
                  guardando={guardando}
                  alGuardar={(franjas) => void guardar(veterinario, franjas)}
                />
                {!copiaLocal && !veterinario.activoEnM0 && veterinario.franjas.length > 0 && (
                  <div>
                    <Button
                      variant="secondary"
                      disabled={guardando}
                      onClick={() => void guardar(veterinario, [])}
                    >
                      Quitar todas las franjas
                    </Button>
                  </div>
                )}
              </Card>
              <Card className={styles.formulario}>
                <h2 className={styles.subtitulo}>Bloqueos de agenda</h2>
                <BloqueosVeterinario
                  key={veterinario.veterinarioId}
                  veterinario={veterinario}
                  zona={zona}
                  bloqueos={bloqueos.filter(
                    (bloqueo) => bloqueo.veterinarioId === veterinario.veterinarioId,
                  )}
                  alCrear={(bloqueo) =>
                    setBloqueos((actuales) =>
                      [...actuales, bloqueo].sort(
                        (a, b) => Date.parse(a.inicio) - Date.parse(b.inicio),
                      ),
                    )
                  }
                  alEliminar={(id) =>
                    setBloqueos((actuales) =>
                      actuales.filter((bloqueo) => bloqueo.bloqueoId !== id),
                    )
                  }
                />
              </Card>
            </>
          ) : (
            <Vacio titulo="Sin veterinarios con horarios para configurar" />
          )}
        </>
      )}
    </div>
  );
}
