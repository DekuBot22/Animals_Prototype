// Feature M1-003
// Formulario en ventana de «Tutores»: registrar o editar. Con NIT se pide la razón social en lugar
// de nombres y apellidos. La autorización de recordatorios es una casilla que solo cambia por una
// acción de la persona (nunca viene marcada).
import { FormEvent, useState } from 'react';
import {
  TIPOS_DE_DOCUMENTO,
  editarTutor,
  registrarTutor,
  type CuerpoDeTutor,
  type TipoDeDocumento,
  type TutorApi,
} from '../../api/tutores';
import { ErrorApi, mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { ETIQUETA_DOCUMENTO, REGLA_DOCUMENTO } from './etiquetasDeTutores';

const PATRON_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PATRON_TELEFONO = /^\d{7,15}$/;

export interface BorradorDeTutor {
  tipoDocumento: TipoDeDocumento;
  numeroDocumento: string;
  nombres: string;
  apellidos: string;
  email: string;
  telefono: string;
  direccion: string;
  ciudad: string;
  aceptaRecordatorios: boolean;
}

function borradorDe(tutor: TutorApi | null): BorradorDeTutor {
  return {
    tipoDocumento: tutor?.tipoDocumento ?? 'CC',
    numeroDocumento: tutor?.numeroDocumento ?? '',
    nombres: tutor?.nombres ?? '',
    apellidos: tutor?.apellidos ?? '',
    email: tutor?.email ?? '',
    telefono: tutor?.telefono ?? '',
    direccion: tutor?.direccion ?? '',
    ciudad: tutor?.ciudad ?? '',
    aceptaRecordatorios: tutor?.aceptaRecordatorios ?? false,
  };
}

/** Reglas del backend (FR-002, FR-003), para marcar el campo antes de enviar. */
export function validarTutor(b: BorradorDeTutor): Record<string, string> {
  const errores: Record<string, string> = {};
  const esNit = b.tipoDocumento === 'NIT';
  if (!REGLA_DOCUMENTO[b.tipoDocumento].patron.test(b.numeroDocumento.trim())) {
    errores.numeroDocumento = `El número no corresponde al tipo de documento. ${REGLA_DOCUMENTO[b.tipoDocumento].ayuda}`;
  }
  if (!b.nombres.trim()) {
    errores.nombres = esNit ? 'Escriba la razón social.' : 'Escriba los nombres.';
  } else if (b.nombres.trim().length > 150) errores.nombres = 'Máximo 150 caracteres.';
  if (!esNit) {
    if (!b.apellidos.trim()) errores.apellidos = 'Escriba los apellidos.';
    else if (b.apellidos.trim().length > 150) errores.apellidos = 'Máximo 150 caracteres.';
  }
  if (b.email.trim() && !PATRON_EMAIL.test(b.email.trim())) {
    errores.email = 'Escriba un correo válido, por ejemplo nombre@dominio.com.';
  }
  if (b.telefono.trim() && !PATRON_TELEFONO.test(b.telefono.trim())) {
    errores.telefono = 'De 7 a 15 dígitos, sin espacios ni signos.';
  }
  if (b.direccion.trim().length > 200) errores.direccion = 'Máximo 200 caracteres.';
  if (b.ciudad.trim().length > 100) errores.ciudad = 'Máximo 100 caracteres.';
  return errores;
}

export function cuerpoDe(b: BorradorDeTutor): CuerpoDeTutor {
  const texto = (v: string) => (v.trim() === '' ? undefined : v.trim());
  return {
    tipoDocumento: b.tipoDocumento,
    numeroDocumento: b.numeroDocumento.trim(),
    nombres: b.nombres.trim(),
    ...(b.tipoDocumento === 'NIT' ? {} : { apellidos: texto(b.apellidos) }),
    email: texto(b.email),
    telefono: texto(b.telefono),
    direccion: texto(b.direccion),
    ciudad: texto(b.ciudad),
    aceptaRecordatorios: b.aceptaRecordatorios,
  };
}

interface Props {
  /** Nulo = tutor nuevo. */
  tutor: TutorApi | null;
  onCerrar(): void;
  /** Se guardó: la pantalla muestra el aviso y vuelve a cargar. `numeroDocumento` para mostrarlo. */
  onGuardado(mensaje: string, numeroDocumento: string): Promise<void>;
  /** Otra persona cambió el dato: la pantalla muestra el aviso del servidor y vuelve a cargar. */
  onConflicto(mensaje: string): Promise<void>;
  /** «Abrir el existente» ante un documento repetido. */
  onAbrirExistente(tipo: TipoDeDocumento, numeroDocumento: string): Promise<void>;
}

export function FormularioDeTutor({
  tutor,
  onCerrar,
  onGuardado,
  onConflicto,
  onAbrirExistente,
}: Props) {
  const [b, setB] = useState<BorradorDeTutor>(() => borradorDe(tutor));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [duplicado, setDuplicado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const esNit = b.tipoDocumento === 'NIT';

  const cambiar = (parcial: Partial<BorradorDeTutor>) =>
    setB((actual) => ({ ...actual, ...parcial }));

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    setDuplicado(false);
    const locales = validarTutor(b);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;

    setEnviando(true);
    try {
      if (tutor) {
        await editarTutor(tutor.tutorId, { ...cuerpoDe(b), version: tutor.version });
        await onGuardado('Tutor actualizado.', b.numeroDocumento.trim());
      } else {
        await registrarTutor(cuerpoDe(b));
        await onGuardado('Tutor registrado.', b.numeroDocumento.trim());
      }
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa));
      if (causa instanceof ErrorApi) {
        if (causa.esConflictoDeVersion) await onConflicto(causa.message);
        else if (causa.codigoError === 'DOCUMENTO_DUPLICADO') setDuplicado(true);
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      titulo={tutor ? `Editar a ${tutor.nombre}` : 'Nuevo tutor'}
      descripcion={
        tutor
          ? 'Si corrige el documento queda registrado quién lo cambió. Si cambia el contacto o la autorización, Agenda recibe el aviso.'
          : 'El tutor recibe la factura y los recordatorios de sus mascotas.'
      }
      ancho="ancho"
      onCerrar={onCerrar}
    >
      <form className={pantalla.formulario} onSubmit={enviar} noValidate>
        <div className={pantalla.rejilla}>
          <Campo etiqueta="Tipo de documento" obligatorio error={errores.tipoDocumento}>
            {(props) => (
              <select
                {...props}
                className="control"
                value={b.tipoDocumento}
                onChange={(e) => cambiar({ tipoDocumento: e.target.value as TipoDeDocumento })}
              >
                {TIPOS_DE_DOCUMENTO.map((t) => (
                  <option key={t} value={t}>
                    {ETIQUETA_DOCUMENTO[t]}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo
            etiqueta="Número de documento"
            obligatorio
            error={errores.numeroDocumento}
            ayuda={REGLA_DOCUMENTO[b.tipoDocumento].ayuda}
          >
            {(props) => (
              <input
                {...props}
                className="control"
                value={b.numeroDocumento}
                onChange={(e) => cambiar({ numeroDocumento: e.target.value })}
              />
            )}
          </Campo>
          <Campo etiqueta={esNit ? 'Razón social' : 'Nombres'} obligatorio error={errores.nombres}>
            {(props) => (
              <input
                {...props}
                className="control"
                value={b.nombres}
                onChange={(e) => cambiar({ nombres: e.target.value })}
              />
            )}
          </Campo>
          {!esNit && (
            <Campo etiqueta="Apellidos" obligatorio error={errores.apellidos}>
              {(props) => (
                <input
                  {...props}
                  className="control"
                  value={b.apellidos}
                  onChange={(e) => cambiar({ apellidos: e.target.value })}
                />
              )}
            </Campo>
          )}
          <Campo etiqueta="Correo electrónico" error={errores.email}>
            {(props) => (
              <input
                {...props}
                className="control"
                type="email"
                inputMode="email"
                value={b.email}
                onChange={(e) => cambiar({ email: e.target.value })}
              />
            )}
          </Campo>
          <Campo
            etiqueta="Teléfono"
            error={errores.telefono}
            ayuda="De 7 a 15 dígitos, sin espacios."
          >
            {(props) => (
              <input
                {...props}
                className="control"
                inputMode="tel"
                value={b.telefono}
                onChange={(e) => cambiar({ telefono: e.target.value })}
              />
            )}
          </Campo>
          <Campo etiqueta="Dirección" error={errores.direccion}>
            {(props) => (
              <input
                {...props}
                className="control"
                value={b.direccion}
                onChange={(e) => cambiar({ direccion: e.target.value })}
              />
            )}
          </Campo>
          <Campo etiqueta="Ciudad" error={errores.ciudad}>
            {(props) => (
              <input
                {...props}
                className="control"
                value={b.ciudad}
                onChange={(e) => cambiar({ ciudad: e.target.value })}
              />
            )}
          </Campo>
        </div>

        <fieldset className={pantalla.grupo}>
          <legend>Recordatorios</legend>
          <label className={pantalla.opcion}>
            <input
              type="checkbox"
              checked={b.aceptaRecordatorios}
              onChange={(e) => cambiar({ aceptaRecordatorios: e.target.checked })}
            />
            El tutor autoriza expresamente recibir recordatorios y avisos
          </label>
          <p className={pantalla.opcion} style={{ color: 'var(--color-text-secondary)' }}>
            Marque la casilla solo si el tutor lo aceptó (Ley 1581 de 2012). Sin ella no se le
            envían recordatorios.
          </p>
        </fieldset>

        {error && (
          <Notice variant="danger" title="No se pudo guardar el tutor" description={error}>
            {duplicado && (
              <Button
                variant="secondary"
                onClick={() => void onAbrirExistente(b.tipoDocumento, b.numeroDocumento.trim())}
              >
                Abrir el tutor existente
              </Button>
            )}
          </Notice>
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar tutor'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
