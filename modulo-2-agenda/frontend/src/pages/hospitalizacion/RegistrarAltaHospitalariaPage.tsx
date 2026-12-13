// Feature M2-015
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  consultarDetalleHospitalizacion,
  consultarLiquidacionPrevia,
  registrarAlta,
  type AltaRegistrada,
  type DetalleHospitalizacion,
  type LiquidacionPrevia,
  type MotivoAlta,
  type NocheCobrada,
} from '../../api/hospitalizacion';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import estilos from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFecha, formatearFechaHora } from '../../lib/fechas';
import { RUTA_TABLERO_HOSPITALIZACION } from '../../lib/roles';
import { AREAS } from './etiquetas-jaulas';

const MOTIVOS: Record<MotivoAlta, string> = {
  MEJORIA: 'Mejoría',
  REMISION: 'Remisión',
  VOLUNTARIA: 'Voluntaria',
  FALLECIMIENTO: 'Fallecimiento',
};

type Carga =
  | { estado: 'activa'; detalle: DetalleHospitalizacion; previa: LiquidacionPrevia }
  | { estado: 'cerrada' }
  | { estado: 'error'; mensaje: string };

export function puedeConsultarAlta(roles: readonly string[]): boolean {
  return roles.includes('VETERINARIO') || roles.includes('ADMIN_CLINICA');
}

export function RegistrarAltaHospitalariaPage({
  id,
  zona,
  esVeterinario,
}: {
  id: string;
  zona: string;
  esVeterinario: boolean;
}) {
  const sede = useSedeActiva();
  const [carga, setCarga] = useState<Carga>();
  const [recarga, setRecarga] = useState(0);
  const [motivo, setMotivo] = useState<MotivoAlta | ''>('');
  const [indicaciones, setIndicaciones] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string>();
  const [alta, setAlta] = useState<AltaRegistrada>();

  useEffect(() => {
    let vigente = true;
    void Promise.all([consultarDetalleHospitalizacion(id), consultarLiquidacionPrevia(id)]).then(
      ([detalle, previa]) => {
        if (!vigente) return;
        setCarga(
          detalle.estado === 'CERRADA'
            ? { estado: 'cerrada' }
            : { estado: 'activa', detalle, previa },
        );
      },
      (error: unknown) => {
        if (!vigente) return;
        setCarga(
          esEstanciaCerrada(error)
            ? { estado: 'cerrada' }
            : { estado: 'error', mensaje: mensajeDe(error) },
        );
      },
    );
    return () => {
      vigente = false;
    };
  }, [id, recarga]);

  function recargar() {
    setCarga(undefined);
    setRecarga((anterior) => anterior + 1);
  }

  const texto = indicaciones.trim();
  const indicacionesLargas = [...texto].length > 2000;
  const sedeCorrecta = carga?.estado === 'activa' && sede === carga.detalle.sedeId;

  async function confirmar(evento: FormEvent) {
    evento.preventDefault();
    if (carga?.estado !== 'activa' || !sede || !sedeCorrecta || !motivo || guardando) return;
    if (indicacionesLargas) return;
    setGuardando(true);
    setAviso(undefined);
    try {
      setAlta(
        await registrarAlta(sede, id, {
          motivoAlta: motivo,
          indicaciones: texto || undefined,
          version: carga.detalle.version,
        }),
      );
    } catch (error) {
      if (esEstanciaCerrada(error)) {
        setCarga({ estado: 'cerrada' });
      } else {
        setAviso(mensajeDe(error));
        if (error instanceof ErrorApi && error.esConflictoDeVersion) recargar();
      }
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className={estilos.pagina}>
      <div className={estilos.cabecera}>
        <h1 className={estilos.titulo}>Alta hospitalaria</h1>
        <Link to={RUTA_TABLERO_HOSPITALIZACION}>Volver al tablero</Link>
      </div>
      {aviso ? <Notice variant="danger" title={aviso} /> : null}
      {alta ? (
        <section className={estilos.bloque}>
          <Notice
            variant="success"
            title="Alta registrada."
            description={formatearFechaHora(alta.altaEn, zona)}
          />
          <TablaNoches noches={alta.noches} titulo="Noches cobradas" />
        </section>
      ) : (
        <>
          {!carga ? <Cargando texto="Cargando estancia y liquidación…" /> : null}
          {carga?.estado === 'error' ? (
            <ErrorDeCarga mensaje={carga.mensaje} onReintentar={recargar} />
          ) : null}
          {carga?.estado === 'cerrada' ? (
            <Vacio titulo="La hospitalización ya tiene alta." />
          ) : null}
          {carga?.estado === 'activa' ? (
            <>
              <section className={estilos.bloque}>
                <h2 className={estilos.subtitulo}>{carga.detalle.mascota.nombre}</h2>
                <dl className={estilos.datos}>
                  <dt>Especie</dt>
                  <dd>{carga.detalle.mascota.especieNombre}</dd>
                  <dt>Tutor</dt>
                  <dd>{carga.detalle.tutor.nombre}</dd>
                  <dt>Ingreso</dt>
                  <dd>{formatearFechaHora(carga.detalle.ingresoEn, zona)}</dd>
                  <dt>Motivo de ingreso</dt>
                  <dd>{carga.detalle.motivo}</dd>
                </dl>
              </section>
              <section className={estilos.bloque}>
                <TablaNoches noches={carga.previa.noches} titulo="Liquidación previa" />
                <p>
                  Total base <strong>{carga.previa.totalBase} COP</strong>
                </p>
                <p>Sin impuestos; los calcula caja</p>
              </section>
              {esVeterinario ? (
                <form className={estilos.formulario} onSubmit={confirmar}>
                  <Campo etiqueta="Motivo de alta" obligatorio>
                    {(props) => (
                      <select
                        {...props}
                        value={motivo}
                        onChange={(evento) => setMotivo(evento.target.value as MotivoAlta | '')}
                        disabled={guardando}
                        required
                      >
                        <option value="">Seleccione el motivo</option>
                        {Object.entries(MOTIVOS).map(([valor, etiqueta]) => (
                          <option key={valor} value={valor}>
                            {etiqueta}
                          </option>
                        ))}
                      </select>
                    )}
                  </Campo>
                  <Campo
                    etiqueta="Indicaciones"
                    error={indicacionesLargas ? 'Escriba hasta 2000 caracteres.' : undefined}
                  >
                    {(props) => (
                      <textarea
                        {...props}
                        value={indicaciones}
                        onChange={(evento) => setIndicaciones(evento.target.value)}
                        disabled={guardando}
                        rows={4}
                      />
                    )}
                  </Campo>
                  {!sedeCorrecta ? (
                    <p>Seleccione la sede de esta estancia para confirmar el alta.</p>
                  ) : null}
                  <div>
                    <Button
                      type="submit"
                      disabled={!sedeCorrecta || !motivo || indicacionesLargas || guardando}
                    >
                      {guardando ? 'Registrando…' : 'Confirmar alta'}
                    </Button>
                  </div>
                </form>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </div>
  );
}

function esEstanciaCerrada(error: unknown): boolean {
  return error instanceof ErrorApi && error.codigoError === 'HOSPITALIZACION_CERRADA';
}

function TablaNoches({ noches, titulo }: { noches: NocheCobrada[]; titulo: string }) {
  return (
    <>
      <h2 className={estilos.subtitulo}>{titulo}</h2>
      <div className={tabla.envoltura}>
        <table className={tabla.tabla} aria-label={titulo}>
          <thead>
            <tr>
              <th scope="col">Noche</th>
              <th scope="col">Jaula</th>
              <th scope="col">Área</th>
              <th scope="col">Tarifa</th>
            </tr>
          </thead>
          <tbody>
            {noches.map(({ fecha, jaulaCodigo, area, tarifaNoche }) => (
              <tr key={fecha}>
                <th scope="row">{formatearFecha(fecha + 'T00:00:00Z', 'UTC')}</th>
                <td>{jaulaCodigo}</td>
                <td>{AREAS[area]}</td>
                <td>{tarifaNoche} COP</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
