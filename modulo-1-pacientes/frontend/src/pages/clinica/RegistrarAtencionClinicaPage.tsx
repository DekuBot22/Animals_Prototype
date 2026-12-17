// Feature M1-009
// Feature M1-010
// Feature M1-011
// Feature M1-012
// Feature M1-013
// Feature M2-012
// Feature M2-009
// Pantalla «Atención clínica» (/atenciones): el veterinario ve «Mis borradores», abre una atención
// (desde la cita, con `?mascotaId=&citaId=&hospitalizacionId=`), la completa (motivo, anamnesis,
// examen físico, diagnósticos, plan y observaciones), la guarda como borrador, la finaliza o la
// descarta. Una atención finalizada solo se lee. Los servicios e insumos se agregan y quitan en la sección de M1-010
// (ServiciosEInsumosAplicados); sin al menos un servicio, finalizar lo dice. Fechas en la zona horaria de la clínica.
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  abrirAtencion,
  atencionPorId,
  descartarBorrador,
  finalizarAtencion,
  guardarBorrador,
  misBorradores,
  TIPOS_DE_ATENCION,
  type AtencionApi,
  type BorradorDeListaApi,
  type CuerpoDeBorrador,
  type TipoDeAtencion,
} from '../../api/atenciones';
import { fichaResumida, type FichaResumidaApi } from '../../api/historia';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { leerSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { Pill } from '../../components/ui/Pill';
import { erroresPorCampo } from '../../lib/errores';
import { formatearFechaHora } from '../../lib/fechas';
import { navegador } from '../../lib/sso';
import { ETIQUETA_ALERTA } from '../registro/etiquetasDeMascotas';
import {
  ETIQUETA_ESTADO_ATENCION,
  ETIQUETA_TIPO_ATENCION,
  LARGO_MAXIMO_TEXTO_CLINICO,
  validarApertura,
} from './etiquetasDeAtenciones';
import styles from './RegistrarAtencionClinica.module.css';
import { ServiciosEInsumosAplicados } from './ServiciosEInsumosAplicados';
// Feature M1-011
import { EmitirReceta } from './EmitirReceta';
import {
  consentimientoAplica,
  FirmarConsentimientoInformado,
} from './FirmarConsentimientoInformado';

/** Lista «Mis borradores» y apertura de una atención nueva. */
export function RegistrarAtencionClinicaPage() {
  const { sesion } = useAuth();
  const navegar = useNavigate();
  const [params] = useSearchParams();
  const [borradores, setBorradores] = useState<BorradorDeListaApi[] | null>(null);
  const [errorDeCarga, setErrorDeCarga] = useState<string | null>(null);
  const [form, setForm] = useState({
    mascotaId: params.get('mascotaId') ?? '',
    tipo: (params.get('hospitalizacionId') ? 'EVOLUCION' : 'CONSULTA') as TipoDeAtencion,
    citaId: params.get('citaId') ?? '',
    hospitalizacionId: params.get('hospitalizacionId') ?? '',
    motivo: '',
  });
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const cargar = useCallback(async () => {
    setErrorDeCarga(null);
    try {
      setBorradores((await misBorradores()).items);
    } catch (causa) {
      setErrorDeCarga(mensajeDe(causa));
    }
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function abrir(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const locales = validarApertura(form);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;
    setEnviando(true);
    try {
      const cuerpo = {
        mascotaId: form.mascotaId.trim(),
        tipo: form.tipo,
        citaId: form.citaId.trim() || undefined,
        hospitalizacionId: form.hospitalizacionId.trim() || undefined,
        motivo: form.motivo.trim() || undefined,
      };
      const creada = await abrirAtencion(cuerpo, leerSedeActiva());
      navegar(`/atenciones/${creada.atencionId}`);
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <h1 className={pantalla.titulo}>Atención clínica</h1>
      </div>

      <Card>
        <h2 className={pantalla.subtitulo}>Mis borradores</h2>
        {errorDeCarga ? (
          <ErrorDeCarga mensaje={errorDeCarga} onReintentar={cargar} />
        ) : borradores === null ? (
          <Cargando />
        ) : borradores.length === 0 ? (
          <Vacio titulo="No tiene borradores" descripcion="Abra una atención nueva para empezar." />
        ) : (
          <ul className={styles.lineas}>
            {borradores.map((b) => (
              <li key={b.atencionId}>
                <Button variant="secondary" onClick={() => navegar(`/atenciones/${b.atencionId}`)}>
                  {b.mascota.nombre} · {ETIQUETA_TIPO_ATENCION[b.tipo]}
                </Button>{' '}
                <span className={styles.meta}>
                  {formatearFechaHora(b.iniciadaEn, sesion?.zonaHoraria)}
                  {b.motivo ? ` · ${b.motivo}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className={pantalla.subtitulo}>Nueva atención</h2>
        <form className={pantalla.formulario} onSubmit={abrir} noValidate>
          <div className={styles.rejilla}>
            <Campo etiqueta="Mascota (identificador)" obligatorio error={errores.mascotaId}>
              {(props) => (
                <input
                  {...props}
                  className="control"
                  value={form.mascotaId}
                  onChange={(e) => setForm({ ...form, mascotaId: e.target.value })}
                />
              )}
            </Campo>
            <Campo etiqueta="Tipo de atención" obligatorio error={errores.tipo}>
              {(props) => (
                <select
                  {...props}
                  className="control"
                  value={form.tipo}
                  onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoDeAtencion })}
                >
                  {TIPOS_DE_ATENCION.map((t) => (
                    <option key={t} value={t}>
                      {ETIQUETA_TIPO_ATENCION[t]}
                    </option>
                  ))}
                </select>
              )}
            </Campo>
            <Campo etiqueta="Cita (opcional)" error={errores.citaId}>
              {(props) => (
                <input
                  {...props}
                  className="control"
                  value={form.citaId}
                  onChange={(e) => setForm({ ...form, citaId: e.target.value })}
                />
              )}
            </Campo>
            {form.tipo === 'EVOLUCION' && (
              <Campo etiqueta="Hospitalización" obligatorio error={errores.hospitalizacionId}>
                {(props) => (
                  <input
                    {...props}
                    className="control"
                    value={form.hospitalizacionId}
                    onChange={(e) => setForm({ ...form, hospitalizacionId: e.target.value })}
                  />
                )}
              </Campo>
            )}
          </div>
          <Campo etiqueta="Motivo de consulta (opcional)" error={errores.motivo}>
            {(props) => (
              <textarea
                {...props}
                className={`control ${styles.texto}`}
                value={form.motivo}
                onChange={(e) => setForm({ ...form, motivo: e.target.value })}
              />
            )}
          </Campo>
          {error && (
            <Notice variant="danger" title="No se pudo abrir la atención" description={error} />
          )}
          <div className={styles.acciones}>
            <Button type="submit" disabled={enviando}>
              {enviando ? 'Abriendo…' : 'Abrir atención'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

const TEXTOS = [
  ['motivo', 'Motivo de consulta'],
  ['anamnesis', 'Anamnesis'],
  ['diagnosticoPresuntivo', 'Diagnóstico presuntivo'],
  ['diagnosticoDefinitivo', 'Diagnóstico definitivo'],
  ['planTratamiento', 'Plan de tratamiento'],
  ['observaciones', 'Observaciones'],
] as const;
type ClaveTexto = (typeof TEXTOS)[number][0];

const EXAMEN_TEXTO = [
  ['pesoKg', 'Peso (kg)'],
  ['temperaturaC', 'Temperatura (°C)'],
  ['tllcSeg', 'TLLC (s)'],
  ['mucosas', 'Mucosas'],
  ['estadoMental', 'Estado mental'],
] as const;
const EXAMEN_ENTERO = [
  ['frecuenciaCardiaca', 'Frecuencia cardíaca'],
  ['frecuenciaRespiratoria', 'Frecuencia respiratoria'],
  ['condicionCorporal', 'Condición corporal (1 a 9)'],
  ['hidratacionPct', 'Hidratación (%)'],
] as const;

type Formulario = Record<ClaveTexto, string> & Record<string, string>;

function aFormulario(a: AtencionApi): Formulario {
  const f: Record<string, string> = {};
  for (const [k] of TEXTOS) f[k] = a[k] ?? '';
  for (const [k] of [...EXAMEN_TEXTO, ...EXAMEN_ENTERO]) {
    const v = a.examenFisico?.[k as keyof NonNullable<AtencionApi['examenFisico']>];
    f[`examen.${k}`] = v === null || v === undefined ? '' : String(v);
  }
  return f as Formulario;
}

function aCuerpo(f: Formulario, version: number): CuerpoDeBorrador {
  const cuerpo: Record<string, unknown> = { version };
  for (const [k] of TEXTOS) if (f[k].trim() !== '') cuerpo[k] = f[k].trim();
  const examen: Record<string, unknown> = {};
  for (const [k] of EXAMEN_TEXTO)
    if (f[`examen.${k}`].trim() !== '') examen[k] = f[`examen.${k}`].trim();
  for (const [k] of EXAMEN_ENTERO) {
    const t = f[`examen.${k}`].trim();
    if (t !== '') examen[k] = /^-?\d+$/.test(t) ? Number(t) : t;
  }
  if (Object.keys(examen).length > 0) cuerpo.examenFisico = examen;
  return cuerpo as unknown as CuerpoDeBorrador;
}

// Feature M2-009. La ficha vigente se consulta aparte para que un fallo no bloquee la atención.
function AlertasVigentes({ mascotaId }: { mascotaId: string }) {
  const [alertas, setAlertas] = useState<FichaResumidaApi['mascota']['alertas'] | 'error' | null>(
    null,
  );

  useEffect(() => {
    let vigente = true;
    void fichaResumida(mascotaId).then(
      ({ mascota }) => {
        if (vigente) setAlertas(mascota.alertas);
      },
      () => {
        if (vigente) setAlertas('error');
      },
    );
    return () => {
      vigente = false;
    };
  }, [mascotaId]);

  if (alertas === null) return <p role="status">Consultando las alertas de la mascota…</p>;
  if (alertas === 'error') {
    return (
      <Notice
        variant="warning"
        title="No se pudieron consultar las alertas de la mascota"
        description="Revise la ficha de la mascota antes de continuar."
      />
    );
  }
  if (!alertas.length) return null;
  return (
    <Notice variant="danger" title="Alertas vigentes de la mascota">
      <ul>
        {alertas.map(({ tipo, texto }) => (
          <li key={tipo}>
            <strong>{ETIQUETA_ALERTA[tipo]}</strong> · {texto}
          </li>
        ))}
      </ul>
    </Notice>
  );
}

/** Detalle y edición de una atención (`/atenciones/:atencionId`). */
export function AtencionClinicaEditor() {
  const { atencionId = '' } = useParams();
  const { sesion } = useAuth();
  const navegar = useNavigate();
  const [atencion, setAtencion] = useState<AtencionApi | null>(null);
  const [form, setForm] = useState<Formulario | null>(null);
  const [errorDeCarga, setErrorDeCarga] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    setErrorDeCarga(null);
    try {
      const a = await atencionPorId(atencionId);
      setAtencion(a);
      setForm(aFormulario(a));
    } catch (causa) {
      setErrorDeCarga(mensajeDe(causa));
    }
  }, [atencionId]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Feature M1-010: tras agregar o quitar una línea se relee la atención SIN tocar lo que el
  // veterinario escribió en el formulario (agregar líneas no cambia la versión del borrador).
  const recargarLineas = useCallback(async () => {
    setAtencion(await atencionPorId(atencionId));
  }, [atencionId]);

  /** Otra persona cambió la atención o ya está finalizada: se avisa y se recarga lo vigente. */
  async function alFallar(causa: unknown) {
    setErrores(erroresPorCampo(causa));
    setError(mensajeDe(causa));
    if (
      causa instanceof ErrorApi &&
      (causa.esConflictoDeVersion || causa.codigoError === 'ATENCION_NO_EDITABLE')
    ) {
      await cargar();
    }
  }

  async function accion(trabajo: () => Promise<string | null>) {
    setError(null);
    setAviso(null);
    setErrores({});
    setOcupado(true);
    try {
      const mensaje = await trabajo();
      if (mensaje) setAviso(mensaje);
    } catch (causa) {
      await alFallar(causa);
    } finally {
      setOcupado(false);
    }
  }

  if (errorDeCarga) return <ErrorDeCarga mensaje={errorDeCarga} onReintentar={cargar} />;
  if (!atencion || !form) return <Cargando />;

  const editable =
    atencion.estado === 'BORRADOR' && atencion.veterinario.usuarioId === sesion?.usuarioId;
  const zona = sesion?.zonaHoraria;
  const cambiar = (clave: string, valor: string) => setForm({ ...form, [clave]: valor });

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    void accion(async () => {
      await guardarBorrador(atencion.atencionId, aCuerpo(form, atencion.version));
      await cargar();
      return 'Borrador guardado.';
    });
  };
  const finalizar = () =>
    accion(async () => {
      // Se guarda lo escrito y se finaliza con la versión nueva.
      const guardado = await guardarBorrador(atencion.atencionId, aCuerpo(form, atencion.version));
      const fin = await finalizarAtencion(atencion.atencionId, guardado.version);
      await cargar();
      return `Atención finalizada el ${formatearFechaHora(fin.finalizadaEn, zona)}.`;
    });
  const descartar = () =>
    accion(async () => {
      await descartarBorrador(atencion.atencionId);
      navegar('/atenciones');
      return null;
    });

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <h1 className={pantalla.titulo}>
          Atención de {atencion.mascota.nombre} · {ETIQUETA_TIPO_ATENCION[atencion.tipo]}
        </h1>
        <Pill
          label={ETIQUETA_ESTADO_ATENCION[atencion.estado]}
          variant={atencion.estado === 'BORRADOR' ? 'warning' : 'success'}
        />
        {sesion?.roles.includes('VETERINARIO') && (
          <Button
            variant="secondary"
            disabled={ocupado}
            onClick={() => navegador.ir(atencion.urlIngresoHospitalizacion)}
          >
            Hospitalizar
          </Button>
        )}
      </div>
      <p className={styles.meta}>
        Inició {formatearFechaHora(atencion.iniciadaEn, zona)} · {atencion.veterinario.nombre}
        {atencion.finalizadaEn
          ? ` · Finalizó ${formatearFechaHora(atencion.finalizadaEn, zona)}`
          : ''}
        {/* Feature M1-013 */}
        {' · '}
        <Link to={`/mascotas/${atencion.mascota.mascotaId}/historia`}>Ver historia clínica</Link>
      </p>

      <AlertasVigentes key={atencion.mascota.mascotaId} mascotaId={atencion.mascota.mascotaId} />

      {atencion.estado === 'FINALIZADA' && (
        <Notice
          variant="info"
          title="Atención finalizada"
          description="Ya no se puede editar; para agregar algo use una adenda."
        />
      )}
      {atencion.estado === 'BORRADOR' && !editable && (
        <Notice
          variant="warning"
          title="Solo lectura"
          description="Solo el veterinario que inició la atención puede editarla o finalizarla."
        />
      )}
      {aviso && <Notice variant="success" title={aviso} />}
      {error && (
        <Notice variant="danger" title="No se pudo completar la acción" description={error} />
      )}

      <form id="form-atencion" className={pantalla.formulario} onSubmit={guardar} noValidate>
        <Card>
          <h2 className={pantalla.subtitulo}>Examen físico</h2>
          <div className={styles.rejilla}>
            {[...EXAMEN_TEXTO, ...EXAMEN_ENTERO].map(([k, etiqueta]) => (
              <Campo key={k} etiqueta={etiqueta} error={errores[`examenFisico.${k}`]}>
                {(props) => (
                  <input
                    {...props}
                    className="control"
                    disabled={!editable}
                    value={form[`examen.${k}`]}
                    onChange={(e) => cambiar(`examen.${k}`, e.target.value)}
                  />
                )}
              </Campo>
            ))}
          </div>
        </Card>
        <Card>
          <h2 className={pantalla.subtitulo}>Historia clínica</h2>
          {TEXTOS.map(([k, etiqueta]) => (
            <Campo
              key={k}
              etiqueta={etiqueta}
              error={errores[k]}
              ayuda={
                editable
                  ? `${form[k].length} de ${LARGO_MAXIMO_TEXTO_CLINICO} caracteres.`
                  : undefined
              }
            >
              {(props) => (
                <textarea
                  {...props}
                  className={`control ${styles.texto}`}
                  disabled={!editable}
                  value={form[k]}
                  onChange={(e) => cambiar(k, e.target.value)}
                />
              )}
            </Campo>
          ))}
        </Card>
      </form>
      {/* Feature M1-010: fuera del formulario (no se anidan formularios); «Guardar» lo envía con `form`. */}
      <Card>
        <ServiciosEInsumosAplicados
          atencion={atencion}
          editable={editable}
          alCambiar={recargarLineas}
        />
      </Card>
      {/* Feature M1-011: la receta se arma aquí y se emite al finalizar la atención. */}
      <Card>
        <EmitirReceta atencion={atencion} editable={editable} alCambiar={recargarLineas} />
      </Card>
      {/* Feature M1-012: el consentimiento, solo cuando aplica; sin él no se finaliza si un servicio lo exige. */}
      {consentimientoAplica(atencion) && (
        <Card>
          <FirmarConsentimientoInformado
            atencion={atencion}
            editable={editable}
            alCambiar={recargarLineas}
          />
        </Card>
      )}
      {editable && (
        <div className={styles.acciones}>
          <Button variant="danger" onClick={descartar} disabled={ocupado}>
            Descartar borrador
          </Button>
          <Button type="submit" form="form-atencion" variant="secondary" disabled={ocupado}>
            Guardar borrador
          </Button>
          <Button onClick={finalizar} disabled={ocupado}>
            Finalizar atención
          </Button>
        </div>
      )}
    </div>
  );
}
