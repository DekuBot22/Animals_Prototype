// Feature M2-012
import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  listarJaulasDisponibles,
  obtenerFichaDeIngreso,
  registrarIngreso,
  type FichaDeIngreso,
  type JaulaDisponible,
} from '../../api/hospitalizacion';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import { formatearHora } from '../../lib/fechas';
import { BuscarMascota } from '../citas/BuscarMascota';
import { AREAS, TAMANOS } from './etiquetas-jaulas';

const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ETIQUETAS_ALERTA = {
  ALERGIA: 'Alergia',
  CONDICION_CRONICA: 'Condición crónica',
  COMPORTAMIENTO: 'Comportamiento',
};

export function RegistrarIngresoAHospitalizacionPage({ zona }: { zona: string }) {
  const [parametros] = useSearchParams();
  const mascotaId = parametros.get('mascotaId');
  const atencionDelEnlace = parametros.get('atencionId');
  const atencionInvalida = atencionDelEnlace !== null && !PATRON_UUID.test(atencionDelEnlace);
  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Ingreso a hospitalización</h1>
      {atencionInvalida ? (
        <Notice
          variant="warning"
          title="El enlace trae una atención no válida; el ingreso se registrará sin atención."
        />
      ) : null}
      <SeleccionPaciente
        key={JSON.stringify([mascotaId, atencionDelEnlace])}
        mascotaInicial={mascotaId}
        atencionId={atencionInvalida ? undefined : (atencionDelEnlace ?? undefined)}
        zona={zona}
      />
    </div>
  );
}

function SeleccionPaciente({
  mascotaInicial,
  atencionId,
  zona,
}: {
  mascotaInicial: string | null;
  atencionId?: string;
  zona: string;
}) {
  const sede = useSedeActiva();
  const [seleccion, elegir] = useState(() =>
    mascotaInicial === null ? null : { id: mascotaInicial, desdeAtencion: true },
  );
  const mascotaId = seleccion?.id ?? null;
  const [resultado, guardarResultado] = useState<{
    id: string;
    ficha?: FichaDeIngreso;
    error?: string;
  }>();

  useEffect(() => {
    const mascotaId = seleccion?.id;
    if (!mascotaId) return;
    let vigente = true;
    void obtenerFichaDeIngreso(mascotaId).then(
      (ficha) => {
        if (vigente) guardarResultado({ id: mascotaId, ficha });
      },
      (error: unknown) => {
        if (vigente) guardarResultado({ id: mascotaId, error: mensajeDe(error) });
      },
    );
    return () => {
      vigente = false;
    };
  }, [seleccion]);

  const actual = resultado?.id === mascotaId ? resultado : undefined;
  const ficha = actual?.ficha;
  const errorFicha =
    mascotaId === '' ? 'El enlace contiene un identificador de mascota inválido.' : actual?.error;
  const cargando = Boolean(mascotaId && !actual);

  return (
    <>
      <BuscarMascota
        mascota={ficha ? { ...ficha.mascota, tutor: ficha.tutor } : null}
        elegir={(mascota) => {
          guardarResultado(undefined);
          elegir(mascota ? { id: mascota.mascotaId, desdeAtencion: false } : null);
        }}
        puedeRegistrar={false}
        deshabilitado={false}
      />
      {cargando ? <Cargando texto="Cargando ficha de la mascota…" /> : null}
      {errorFicha ? (
        <ErrorDeCarga titulo="No se pudo consultar la ficha" mensaje={errorFicha} />
      ) : null}
      {ficha ? (
        <Card>
          <div className={styles.formulario}>
            <p>
              Documento del tutor {ficha.tutor.tipoDocumento} {ficha.tutor.numeroDocumento}
            </p>
            <h2 className={styles.subtitulo}>Alertas</h2>
            {ficha.mascota.alertas.length ? (
              <ul>
                {ficha.mascota.alertas.map(({ tipo, texto }, i) => (
                  <li key={i}>
                    {ETIQUETAS_ALERTA[tipo]} · {texto}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Sin alertas registradas.</p>
            )}
          </div>
        </Card>
      ) : null}
      {ficha?.mascota.estado === 'FALLECIDA' ? (
        <Notice variant="danger" title="La mascota está registrada como fallecida." />
      ) : null}
      {sede ? (
        <FormularioIngreso
          key={sede}
          sede={sede}
          zona={zona}
          ficha={ficha}
          atencionId={seleccion?.desdeAtencion ? atencionId : undefined}
        />
      ) : (
        <Vacio titulo="Seleccione una sede para consultar las jaulas disponibles." />
      )}
    </>
  );
}

function FormularioIngreso({
  sede,
  zona,
  ficha,
  atencionId,
}: {
  sede: string;
  zona: string;
  ficha?: FichaDeIngreso;
  atencionId?: string;
}) {
  const [infeccioso, marcarInfeccioso] = useState(false);
  const [jaulaId, elegirJaula] = useState('');
  const [motivo, escribirMotivo] = useState('');
  const [diagnostico, escribirDiagnostico] = useState('');
  const [guardando, guardar] = useState(false);
  const [aviso, mostrarAviso] = useState<{ variant: 'success' | 'danger'; title: string }>();
  const [refresco, cambiarRefresco] = useState(0);
  const [resultado, guardarResultado] = useState<{
    infeccioso: boolean;
    refresco: number;
    items?: JaulaDisponible[];
    error?: string;
  }>();

  useEffect(() => {
    let vigente = true;
    void listarJaulasDisponibles(sede, infeccioso ? 'AISLAMIENTO' : undefined).then(
      ({ items }) => {
        if (vigente) guardarResultado({ infeccioso, refresco, items });
      },
      (error: unknown) => {
        if (vigente) guardarResultado({ infeccioso, refresco, error: mensajeDe(error) });
      },
    );
    return () => {
      vigente = false;
    };
  }, [sede, infeccioso, refresco]);

  const actual =
    resultado?.infeccioso === infeccioso && resultado.refresco === refresco ? resultado : undefined;
  const jaula = actual?.items?.find((item) => item.jaulaId === jaulaId);
  const puedeGuardar = ficha?.mascota.estado === 'ACTIVA' && jaula && motivo.trim() && !guardando;

  function recargar() {
    elegirJaula('');
    cambiarRefresco((actual) => actual + 1);
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!ficha || !jaula || !puedeGuardar) return;
    guardar(true);
    mostrarAviso(undefined);
    try {
      const ingreso = await registrarIngreso(sede, {
        mascotaId: ficha.mascota.mascotaId,
        jaulaId: jaula.jaulaId,
        motivo: motivo.trim(),
        diagnosticoIngreso: diagnostico.trim() || undefined,
        infeccioso,
        atencionId,
      });
      mostrarAviso({
        variant: 'success',
        title: `${ficha.mascota.nombre} quedó hospitalizada en ${jaula.codigo} desde las ${formatearHora(ingreso.ingresoEn, zona)}`,
      });
      escribirMotivo('');
      escribirDiagnostico('');
      recargar();
    } catch (error) {
      mostrarAviso({ variant: 'danger', title: mensajeDe(error) });
      if (
        error instanceof ErrorApi &&
        ['JAULA_OCUPADA', 'JAULA_NO_ENCONTRADA', 'JAULA_FUERA_DE_SERVICIO'].includes(
          error.codigoError,
        )
      ) {
        recargar();
      }
    } finally {
      guardar(false);
    }
  }

  return (
    <Card>
      <form className={styles.formulario} onSubmit={enviar}>
        <Campo etiqueta="Caso infeccioso">
          {(props) => (
            <input
              {...props}
              type="checkbox"
              checked={infeccioso}
              disabled={guardando}
              onChange={(e) => {
                marcarInfeccioso(e.target.checked);
                recargar();
              }}
            />
          )}
        </Campo>
        {!actual ? <Cargando texto="Cargando jaulas disponibles…" /> : null}
        {actual?.error ? (
          <ErrorDeCarga
            titulo="No se pudieron consultar las jaulas"
            mensaje={actual.error}
            onReintentar={recargar}
          />
        ) : null}
        {actual?.items?.length === 0 ? (
          <Vacio titulo="No hay jaulas disponibles para este ingreso." />
        ) : null}
        <Campo etiqueta="Jaula" obligatorio>
          {(props) => (
            <select
              {...props}
              required
              value={jaula?.jaulaId ?? ''}
              disabled={guardando || !actual?.items?.length}
              onChange={(e) => elegirJaula(e.target.value)}
            >
              <option value="">Seleccione una jaula</option>
              {actual?.items?.map((item) => (
                <option key={item.jaulaId} value={item.jaulaId}>
                  {item.codigo} · {AREAS[item.area]} · Hasta {TAMANOS[item.tamanoMaximo]}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Motivo" obligatorio>
          {(props) => (
            <textarea
              {...props}
              required
              value={motivo}
              maxLength={1000}
              disabled={guardando}
              onChange={(e) => escribirMotivo(e.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Diagnóstico de ingreso">
          {(props) => (
            <textarea
              {...props}
              value={diagnostico}
              maxLength={1000}
              disabled={guardando}
              onChange={(e) => escribirDiagnostico(e.target.value)}
            />
          )}
        </Campo>
        <div>
          <Button type="submit" disabled={!puedeGuardar}>
            {guardando ? 'Registrando…' : 'Registrar ingreso'}
          </Button>
        </div>
        {aviso ? <Notice {...aviso} /> : null}
      </form>
    </Card>
  );
}
