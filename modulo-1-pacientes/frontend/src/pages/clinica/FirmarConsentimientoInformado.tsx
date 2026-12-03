// Feature M1-012
// Sección «Consentimiento» dentro de «Atención clínica» (M1-009): visible solo cuando aplica (algún
// servicio de la atención requiere consentimiento o ya hay alguno firmado). El veterinario elige el
// tipo (el texto fijo se carga y puede completarlo), indica quién firma (el tutor o una persona
// autorizada, con su nombre, documento y relación con el tutor), el tutor firma en el lienzo y se
// registra. Un consentimiento firmado no se edita ni se borra: aquí solo se lista y se abre su hoja
// para imprimir; si hubo un error se firma otro. Sin consentimiento no se puede finalizar si un servicio
// lo requiere (el servidor lo rechaza al finalizar).
import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  firmarConsentimiento,
  TIPOS_DE_CONSENTIMIENTO,
  type AtencionApi,
  type TipoDeConsentimiento,
  type TipoDeFirmante,
} from '../../api/atenciones';
import { mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { erroresPorCampo } from '../../lib/errores';
import { FirmaEnCanvas } from './FirmaEnCanvas';
import {
  ETIQUETA_DE_CONSENTIMIENTO,
  PLANTILLA_DE_CONSENTIMIENTO,
} from './plantillasDeConsentimiento';
import styles from './RegistrarAtencionClinica.module.css';

/** 200 KB de imagen: lo que pesa el PNG ya decodificado (el servidor lo vuelve a comprobar). */
const MAXIMO_FIRMA_BYTES = 200 * 1024;
const TIPOS_DE_DOCUMENTO = ['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'];

export const consentimientoAplica = (atencion: AtencionApi): boolean =>
  atencion.servicios.some((s) => s.requiereConsentimiento) ||
  (atencion.consentimientos ?? []).length > 0;

const bytesDeBase64 = (b64: string) =>
  Math.floor((b64.length * 3) / 4) - (b64.match(/=+$/)?.[0].length ?? 0);

interface Props {
  atencion: AtencionApi;
  editable: boolean;
  /** Vuelve a leer la atención (sin tocar lo que el veterinario escribió en el formulario). */
  alCambiar: () => Promise<void>;
}

export function FirmarConsentimientoInformado({ atencion, editable, alCambiar }: Props) {
  const { sesion } = useAuth();
  const firmados = atencion.consentimientos ?? [];
  const exige = atencion.servicios.some((s) => s.requiereConsentimiento);
  const lineas = atencion.servicios.filter((s) => s.requiereConsentimiento);
  const [tipo, setTipo] = useState<TipoDeConsentimiento>('CIRUGIA');
  const [texto, setTexto] = useState(PLANTILLA_DE_CONSENTIMIENTO.CIRUGIA);
  const [lineaId, setLineaId] = useState('');
  const [firmante, setFirmante] = useState<TipoDeFirmante>('TUTOR');
  const [nombre, setNombre] = useState('');
  const [tipoDocumento, setTipoDocumento] = useState('CC');
  const [numeroDocumento, setNumeroDocumento] = useState('');
  const [relacion, setRelacion] = useState('');
  const [firma, setFirma] = useState<string | null>(null);
  const [reinicio, setReinicio] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);

  const elegirTipo = (nuevo: TipoDeConsentimiento) => {
    setTipo(nuevo);
    setTexto(PLANTILLA_DE_CONSENTIMIENTO[nuevo]);
  };

  async function registrar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setAviso(null);
    setErrores({});
    if (!firma) {
      setError('Pida al tutor que firme en el recuadro.');
      return;
    }
    if (bytesDeBase64(firma) > MAXIMO_FIRMA_BYTES) {
      setError('La firma debe ser un PNG de hasta 200 KB.');
      return;
    }
    setOcupado(true);
    try {
      await firmarConsentimiento(atencion.atencionId, {
        tipo,
        ...(lineaId ? { servicioLineaId: lineaId } : {}),
        texto,
        firmante: {
          tipo: firmante,
          nombre: nombre.trim(),
          tipoDocumento,
          numeroDocumento: numeroDocumento.trim(),
          ...(firmante === 'AUTORIZADO' && relacion.trim()
            ? { relacionConTutor: relacion.trim() }
            : {}),
        },
        firmaPng: firma,
      });
      setAviso('Consentimiento registrado.');
      setFirma(null);
      setReinicio((n) => n + 1);
      await alCambiar();
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa));
      await alCambiar().catch(() => undefined);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <h2 className={pantalla.subtitulo}>Consentimiento informado</h2>
      {exige && firmados.length === 0 && (
        <Notice
          variant="warning"
          title="Falta el consentimiento"
          description="Un servicio de la atención requiere consentimiento firmado: sin él no se puede finalizar."
        />
      )}
      {error && <Notice variant="danger" title="No se pudo completar" description={error} />}
      {aviso && <Notice variant="success" title={aviso} />}
      {firmados.length > 0 && (
        <ul className={styles.lineas} aria-label="Consentimientos firmados">
          {firmados.map((c) => (
            <li key={c.consentimientoId}>
              {ETIQUETA_DE_CONSENTIMIENTO[c.tipo]} · firmó {c.firmante.nombre} (
              {c.firmante.tipo === 'TUTOR'
                ? 'tutor'
                : `autorizado${c.firmante.relacionConTutor ? `: ${c.firmante.relacionConTutor}` : ''}`}
              ) · {formatearFechaHora(c.firmadoEn, sesion?.zonaHoraria)} ·{' '}
              <Link to={`/consentimientos/${c.consentimientoId}/imprimir`}>Ver para imprimir</Link>
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <form onSubmit={registrar} aria-label="Registrar consentimiento">
          <div className={styles.rejilla}>
            <Campo etiqueta="Tipo de consentimiento" obligatorio error={errores.tipo}>
              {(p) => (
                <select
                  {...p}
                  value={tipo}
                  onChange={(e) => elegirTipo(e.target.value as TipoDeConsentimiento)}
                >
                  {TIPOS_DE_CONSENTIMIENTO.map((t) => (
                    <option key={t} value={t}>
                      {ETIQUETA_DE_CONSENTIMIENTO[t]}
                    </option>
                  ))}
                </select>
              )}
            </Campo>
            {lineas.length > 0 && (
              <Campo etiqueta="Servicio que lo exige" ayuda="Opcional.">
                {(p) => (
                  <select {...p} value={lineaId} onChange={(e) => setLineaId(e.target.value)}>
                    <option value="">Toda la atención</option>
                    {lineas.map((l) => (
                      <option key={l.lineaId} value={l.lineaId}>
                        {l.nombre}
                      </option>
                    ))}
                  </select>
                )}
              </Campo>
            )}
          </div>
          <Campo
            etiqueta="Texto del consentimiento"
            obligatorio
            ayuda="Texto fijo por tipo; puede completarlo antes de la firma. Queda copiado tal como se firma."
            error={errores.texto}
          >
            {(p) => (
              <textarea
                {...p}
                className={`control ${styles.texto}`}
                maxLength={10000}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
              />
            )}
          </Campo>
          <div className={styles.rejilla}>
            <Campo etiqueta="Quién firma" obligatorio error={errores['firmante.tipo']}>
              {(p) => (
                <select
                  {...p}
                  value={firmante}
                  onChange={(e) => setFirmante(e.target.value as TipoDeFirmante)}
                >
                  <option value="TUTOR">El tutor</option>
                  <option value="AUTORIZADO">Una persona autorizada por el tutor</option>
                </select>
              )}
            </Campo>
            <Campo etiqueta="Nombre del firmante" obligatorio error={errores['firmante.nombre']}>
              {(p) => (
                <input
                  {...p}
                  required
                  maxLength={200}
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                />
              )}
            </Campo>
            <Campo
              etiqueta="Tipo de documento"
              obligatorio
              error={errores['firmante.tipoDocumento']}
            >
              {(p) => (
                <select
                  {...p}
                  value={tipoDocumento}
                  onChange={(e) => setTipoDocumento(e.target.value)}
                >
                  {TIPOS_DE_DOCUMENTO.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              )}
            </Campo>
            <Campo
              etiqueta="Número de documento del firmante"
              obligatorio
              error={errores['firmante.numeroDocumento'] ?? errores.numeroDocumento}
            >
              {(p) => (
                <input
                  {...p}
                  required
                  value={numeroDocumento}
                  onChange={(e) => setNumeroDocumento(e.target.value)}
                />
              )}
            </Campo>
            {firmante === 'AUTORIZADO' && (
              <Campo
                etiqueta="Relación con el tutor"
                ayuda="Opcional; parentesco o relación, escrito libremente."
                error={errores['firmante.relacionConTutor']}
              >
                {(p) => (
                  <input
                    {...p}
                    maxLength={100}
                    value={relacion}
                    onChange={(e) => setRelacion(e.target.value)}
                  />
                )}
              </Campo>
            )}
          </div>
          <FirmaEnCanvas alCambiar={setFirma} reinicio={reinicio} />
          <div className={styles.acciones}>
            <Button type="submit" disabled={ocupado}>
              Registrar consentimiento
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
