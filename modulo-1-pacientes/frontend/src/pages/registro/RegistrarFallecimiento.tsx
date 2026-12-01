// Feature M1-005
// Ventana «Registrar fallecimiento» dentro de la «Ficha de la mascota»: fecha (entre el nacimiento y
// hoy), causa opcional y confirmación. Es irreversible en la versión 1 (BR-001): la ventana lo dice
// antes de enviar. El aviso a Agenda (cancelar citas y recordatorios) sale con el cambio. Solo
// recepción y veterinaria; solo para una mascota activa.
import { FormEvent, useState } from 'react';
import { registrarFallecimiento, type MascotaApi } from '../../api/mascotas';
import { ErrorApi, mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { formatearFechaDeCalendario } from './etiquetasDeMascotas';
import styles from './GestionarMascotas.module.css';

export const LARGO_MAXIMO_CAUSA = 500;
export const MENSAJE_FECHA_IMPOSIBLE = 'La fecha debe estar entre el nacimiento y hoy.';

export interface BorradorDeFallecimiento {
  fecha: string;
  causa: string;
}

/** Reglas del backend (FR-001), para marcar el campo antes de enviar. `hoy` es `YYYY-MM-DD`. */
export function validarFallecimiento(
  b: BorradorDeFallecimiento,
  nacimiento: string | null,
  hoy: string,
): Record<string, string> {
  const errores: Record<string, string> = {};
  if (!b.fecha) errores.fecha = 'Elija la fecha del fallecimiento.';
  else if (b.fecha > hoy || (nacimiento !== null && b.fecha < nacimiento)) {
    errores.fecha = MENSAJE_FECHA_IMPOSIBLE;
  }
  if (b.causa.trim().length > LARGO_MAXIMO_CAUSA) {
    errores.causa = `Máximo ${LARGO_MAXIMO_CAUSA} caracteres.`;
  }
  return errores;
}

interface Props {
  mascota: MascotaApi;
  /** Hoy como `YYYY-MM-DD` en la zona de la clínica. */
  hoy: string;
  onCerrar(): void;
  /** Se registró: la pantalla muestra el aviso y vuelve a cargar. */
  onRegistrado(mensaje: string): Promise<void>;
  /** Otra persona cambió la ficha, ya está fallecida o no existe: la pantalla avisa y recarga. */
  onConflicto(mensaje: string): Promise<void>;
}

export function RegistrarFallecimiento({
  mascota,
  hoy,
  onCerrar,
  onRegistrado,
  onConflicto,
}: Props) {
  const [b, setB] = useState<BorradorDeFallecimiento>({ fecha: '', causa: '' });
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const locales = validarFallecimiento(b, mascota.fechaNacimiento, hoy);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;

    setEnviando(true);
    try {
      const causa = b.causa.trim();
      await registrarFallecimiento(mascota.mascotaId, {
        fecha: b.fecha,
        causa: causa === '' ? undefined : causa,
        version: mascota.version,
      });
      await onRegistrado(
        `Se registró el fallecimiento de ${mascota.nombre} (${formatearFechaDeCalendario(b.fecha)}). Ya no recibirá citas ni recordatorios.`,
      );
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      if (causa instanceof ErrorApi && causa.codigoError === 'FECHA_FALLECIMIENTO_INVALIDA') {
        setErrores({ fecha: causa.message });
      }
      setError(mensajeDe(causa));
      if (
        causa instanceof ErrorApi &&
        (causa.esConflictoDeVersion ||
          causa.codigoError === 'MASCOTA_FALLECIDA' ||
          causa.codigoError === 'MASCOTA_NO_ENCONTRADA')
      ) {
        await onConflicto(causa.message);
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      titulo={`Registrar el fallecimiento de ${mascota.nombre}`}
      descripcion={`Historia ${mascota.numeroHistoria}. Se conserva toda su historia clínica, que seguirá consultable.`}
      onCerrar={onCerrar}
    >
      <form className={pantalla.formulario} onSubmit={enviar} noValidate>
        <Notice
          variant="warning"
          title="Este registro no se puede deshacer"
          description="La mascota queda como «Fallecida», se cancelan sus citas y recordatorios y no se le agendan nuevos. Un error se corrige con soporte."
        />
        <Campo
          etiqueta="Fecha del fallecimiento"
          obligatorio
          error={errores.fecha}
          ayuda={
            mascota.fechaNacimiento
              ? `Entre el nacimiento (${formatearFechaDeCalendario(mascota.fechaNacimiento)}) y hoy.`
              : 'Hasta hoy.'
          }
        >
          {(props) => (
            <input
              {...props}
              className="control"
              type="date"
              min={mascota.fechaNacimiento ?? undefined}
              max={hoy}
              value={b.fecha}
              onChange={(e) => setB({ ...b, fecha: e.target.value })}
            />
          )}
        </Campo>
        <Campo
          etiqueta="Causa (opcional)"
          error={errores.causa}
          ayuda={`${b.causa.length} de ${LARGO_MAXIMO_CAUSA} caracteres.`}
        >
          {(props) => (
            <textarea
              {...props}
              className={`control ${styles.texto}`}
              value={b.causa}
              onChange={(e) => setB({ ...b, causa: e.target.value })}
            />
          )}
        </Campo>
        {error && (
          <Notice
            variant="danger"
            title="No se pudo registrar el fallecimiento"
            description={error}
          />
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Registrando…' : 'Registrar fallecimiento'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
