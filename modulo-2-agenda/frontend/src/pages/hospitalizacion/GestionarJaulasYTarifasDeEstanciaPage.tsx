// Feature M2-002
import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ErrorApi } from '../../api/http';
import {
  cambiarEstadoJaula,
  crearJaula,
  editarJaula,
  listarJaulas,
  type EstadoJaula,
  type JaulaAdministrativa,
} from '../../api/jaulas';
import type { SedePlataforma } from '../../api/plataforma';
import { useAuth } from '../../auth/AuthContext';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { Pill } from '../../components/ui/Pill';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearImporte } from '../../lib/importes';
import { EditarJaulaModal } from './EditarJaulaModal';
import { AREAS, CATEGORIAS, ESTADOS, TAMANOS } from './etiquetas-jaulas';
import { HistorialTarifasModal } from './HistorialTarifasModal';

type Dialogo =
  | { tipo: 'crear' }
  | { tipo: 'editar' | 'historial'; jaula: JaulaAdministrativa }
  | { tipo: 'estado'; jaula: JaulaAdministrativa; destino: EstadoJaula };

const ACCIONES_ESTADO: Record<EstadoJaula, string> = {
  ACTIVA: 'Reactivar',
  FUERA_DE_SERVICIO: 'Poner fuera de servicio',
  ARCHIVADA: 'Archivar',
};

export function GestionarJaulasYTarifasDeEstanciaPage() {
  const { sesion } = useAuth();
  const sedeId = useSedeActiva();
  const sedes = useOutletContext<SedePlataforma[]>();
  const sede = sedes.find((actual) => actual.sedeId === sedeId);

  return (
    <section className={pantalla.pagina} aria-labelledby="titulo-jaulas">
      <h1 id="titulo-jaulas" className={pantalla.titulo}>
        Jaulas y tarifas
      </h1>
      {sede && sesion ? (
        <JaulasDeSede key={sede.sedeId} sede={sede} zonaHoraria={sesion.zonaHoraria} />
      ) : (
        <Card>
          <Vacio titulo="Seleccione una sede activa para ver sus jaulas" />
        </Card>
      )}
    </section>
  );
}

function JaulasDeSede({ sede, zonaHoraria }: { sede: SedePlataforma; zonaHoraria: string }) {
  const { sedeId, nombre } = sede;
  const [items, setItems] = useState<JaulaAdministrativa[] | null>(null);
  const [incluirArchivadas, setIncluirArchivadas] = useState(false);
  const [revision, setRevision] = useState(0);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'warning'; mensaje: string } | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [errorDialogo, setErrorDialogo] = useState<Error | null>(null);

  useEffect(() => {
    let vigente = true;
    listarJaulas(sedeId, incluirArchivadas)
      .then(({ items }) => {
        if (vigente) setItems(items);
      })
      .catch((fallo: unknown) => {
        if (vigente) setErrorCarga(fallo instanceof Error ? fallo.message : 'Inténtelo de nuevo.');
      });
    return () => {
      vigente = false;
    };
  }, [sedeId, incluirArchivadas, revision]);

  function comenzarCarga() {
    setItems(null);
    setErrorCarga(null);
  }

  function recargar() {
    comenzarCarga();
    setRevision((actual) => actual + 1);
  }

  function abrir(siguiente: Dialogo) {
    setAviso(null);
    setErrorDialogo(null);
    setDialogo(siguiente);
  }

  function cerrar() {
    setDialogo(null);
  }

  async function guardar(operacion: () => Promise<unknown>, confirmacion: string) {
    setGuardando(true);
    setErrorDialogo(null);
    try {
      await operacion();
      setAviso({ tipo: 'success', mensaje: confirmacion });
      cerrar();
      recargar();
    } catch (fallo) {
      if (
        fallo instanceof ErrorApi &&
        (fallo.esConflictoDeVersion || fallo.codigoError === 'JAULA_NO_ENCONTRADA')
      ) {
        setAviso({ tipo: 'warning', mensaje: fallo.message });
        cerrar();
        recargar();
      } else {
        setErrorDialogo(fallo instanceof Error ? fallo : new Error('No se pudo guardar la jaula.'));
      }
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <div className={pantalla.cabecera}>
        <label className={pantalla.opcion}>
          <input
            type="checkbox"
            checked={incluirArchivadas}
            onChange={(e) => {
              comenzarCarga();
              setIncluirArchivadas(e.target.checked);
            }}
          />
          Mostrar archivadas
        </label>
        <Button onClick={() => abrir({ tipo: 'crear' })}>Nueva jaula</Button>
      </div>
      {aviso ? <Notice variant={aviso.tipo} title={aviso.mensaje} /> : null}
      {errorCarga !== null ? (
        <ErrorDeCarga mensaje={errorCarga} onReintentar={recargar} />
      ) : items === null ? (
        <Cargando texto="Cargando jaulas…" />
      ) : items.length === 0 ? (
        <Card>
          <Vacio titulo="Todavía no hay jaulas en esta sede" />
        </Card>
      ) : (
        <div className={tabla.envoltura}>
          <table className={tabla.tabla} aria-label="Jaulas">
            <thead>
              <tr>
                <th>Código</th>
                <th>Área</th>
                <th>Tamaño máximo</th>
                <th>Tarifa por noche</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {items.map((jaula) => (
                <tr
                  key={jaula.jaulaId}
                  className={jaula.estado === 'ARCHIVADA' ? tabla.inactiva : undefined}
                >
                  <td>{jaula.codigo}</td>
                  <td>{AREAS[jaula.area]}</td>
                  <td>{TAMANOS[jaula.tamanoMaximo]}</td>
                  <td>
                    {formatearImporte(jaula.tarifaNoche)}
                    <div className={tabla.secundario}>{CATEGORIAS[jaula.categoriaImpuesto]}</div>
                  </td>
                  <td>
                    <div className={tabla.etiquetas}>
                      <Pill
                        label={ESTADOS[jaula.estado]}
                        variant={jaula.estado === 'ACTIVA' ? 'success' : 'neutral'}
                      />
                      {jaula.ocupada ? <Pill label="Ocupada" variant="warning" /> : null}
                    </div>
                  </td>
                  <td>
                    <AccionesJaula jaula={jaula} abrir={abrir} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dialogo?.tipo === 'crear' ? (
        <EditarJaulaModal
          sede={nombre}
          ocupado={guardando}
          error={errorDialogo}
          alCerrar={cerrar}
          alGuardar={(datos) => void guardar(() => crearJaula(sedeId, datos), 'Jaula creada.')}
        />
      ) : dialogo?.tipo === 'editar' ? (
        <EditarJaulaModal
          sede={nombre}
          jaula={dialogo.jaula}
          ocupado={guardando}
          error={errorDialogo}
          alCerrar={cerrar}
          alGuardar={(datos) =>
            void guardar(
              () => editarJaula(dialogo.jaula.jaulaId, datos, dialogo.jaula.version),
              'Jaula actualizada.',
            )
          }
        />
      ) : dialogo?.tipo === 'historial' ? (
        <HistorialTarifasModal jaula={dialogo.jaula} zonaHoraria={zonaHoraria} alCerrar={cerrar} />
      ) : dialogo?.tipo === 'estado' ? (
        <Modal
          titulo={`${ACCIONES_ESTADO[dialogo.destino]} ${dialogo.jaula.codigo}`}
          descripcion={dialogo.destino === 'ARCHIVADA' ? 'El archivado es definitivo.' : undefined}
          onCerrar={guardando ? undefined : cerrar}
          acciones={
            <>
              <Button variant="secondary" disabled={guardando} onClick={cerrar}>
                Cancelar
              </Button>
              <Button
                disabled={guardando}
                variant={dialogo.destino === 'ARCHIVADA' ? 'danger' : 'primary'}
                onClick={() =>
                  void guardar(
                    () =>
                      cambiarEstadoJaula(
                        dialogo.jaula.jaulaId,
                        dialogo.destino,
                        dialogo.jaula.version,
                      ),
                    'Estado de la jaula actualizado.',
                  )
                }
              >
                {guardando ? 'Guardando…' : ACCIONES_ESTADO[dialogo.destino]}
              </Button>
            </>
          }
        >
          {errorDialogo ? <Notice variant="danger" title={errorDialogo.message} /> : null}
        </Modal>
      ) : null}
    </>
  );
}

function AccionesJaula({
  jaula,
  abrir,
}: {
  jaula: JaulaAdministrativa;
  abrir(dialogo: Dialogo): void;
}) {
  const archivada = jaula.estado === 'ARCHIVADA';
  return (
    <div className={tabla.acciones}>
      {archivada ? null : (
        <Button
          variant="secondary"
          aria-label={`Editar ${jaula.codigo}`}
          onClick={() => abrir({ tipo: 'editar', jaula })}
        >
          Editar
        </Button>
      )}
      <Button
        variant="secondary"
        aria-label={`Historial de tarifas de ${jaula.codigo}`}
        onClick={() => abrir({ tipo: 'historial', jaula })}
      >
        Historial
      </Button>
      {archivada ? null : (
        <>
          {jaula.estado === 'ACTIVA' ? (
            <Button
              variant="secondary"
              disabled={jaula.ocupada}
              onClick={() => abrir({ tipo: 'estado', jaula, destino: 'FUERA_DE_SERVICIO' })}
            >
              Poner fuera de servicio
            </Button>
          ) : (
            <Button
              variant="secondary"
              onClick={() => abrir({ tipo: 'estado', jaula, destino: 'ACTIVA' })}
            >
              Reactivar
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={jaula.ocupada}
            onClick={() => abrir({ tipo: 'estado', jaula, destino: 'ARCHIVADA' })}
          >
            Archivar
          </Button>
        </>
      )}
    </div>
  );
}
