// Feature M1-004
// Formulario en ventana de «Ficha de la mascota»: registrar o editar. La raza depende de la especie
// (solo se ofrecen las de esa especie). Las alertas (alergias, condiciones crónicas y
// comportamiento) se escriben aquí y se ven en la ficha. El peso va como texto decimal.
import { FormEvent, useState } from 'react';
import {
  SEXOS,
  TAMANOS,
  editarMascota,
  registrarMascota,
  type CuerpoDeMascota,
  type MascotaApi,
  type Sexo,
  type Tamano,
} from '../../api/mascotas';
import type { EspecieApi } from '../../api/catalogos';
import { ErrorApi, mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { ETIQUETA_SEXO, ETIQUETA_TAMANO } from './etiquetasDeMascotas';
import styles from './GestionarMascotas.module.css';

const PATRON_MICROCHIP = /^\d{15}$/;
const PATRON_PESO = /^\d{1,3}([.,]\d{1,2})?$/;

export interface BorradorDeMascota {
  nombre: string;
  especieId: string;
  razaId: string;
  sexo: Sexo;
  fechaNacimiento: string;
  fechaNacimientoEstimada: boolean;
  color: string;
  microchip: string;
  esterilizado: boolean;
  tamano: Tamano;
  pesoKg: string;
  alergias: string;
  condicionesCronicas: string;
  alertaComportamiento: string;
}

function borradorDe(m: MascotaApi | null): BorradorDeMascota {
  return {
    nombre: m?.nombre ?? '',
    especieId: m?.especieId ?? '',
    razaId: m?.razaId ?? '',
    sexo: m?.sexo ?? 'HEMBRA',
    fechaNacimiento: m?.fechaNacimiento ?? '',
    fechaNacimientoEstimada: m?.fechaNacimientoEstimada ?? false,
    color: m?.color ?? '',
    microchip: m?.microchip ?? '',
    esterilizado: m?.esterilizado ?? false,
    tamano: m?.tamano ?? 'MEDIANO',
    pesoKg: m?.pesoKg ?? '',
    alergias: m?.alergias ?? '',
    condicionesCronicas: m?.condicionesCronicas ?? '',
    alertaComportamiento: m?.alertaComportamiento ?? '',
  };
}

/** Reglas del backend (FR-003), para marcar el campo antes de enviar. `hoy` es `YYYY-MM-DD`. */
export function validarMascota(b: BorradorDeMascota, hoy: string): Record<string, string> {
  const errores: Record<string, string> = {};
  if (!b.nombre.trim()) errores.nombre = 'Escriba el nombre de la mascota.';
  else if (b.nombre.trim().length > 100) errores.nombre = 'Máximo 100 caracteres.';
  if (!b.especieId) errores.especieId = 'Elija la especie.';
  if (b.fechaNacimiento && b.fechaNacimiento > hoy) {
    errores.fechaNacimiento = 'La fecha de nacimiento no puede ser futura.';
  }
  if (b.microchip.trim() && !PATRON_MICROCHIP.test(b.microchip.trim())) {
    errores.microchip = 'El microchip debe tener exactamente 15 dígitos.';
  }
  const peso = b.pesoKg.trim();
  if (peso) {
    const numero = Number(peso.replace(',', '.'));
    if (!PATRON_PESO.test(peso) || numero < 0.01 || numero > 999.99) {
      errores.pesoKg = 'Escriba un peso entre 0,01 y 999,99 kg, con hasta 2 decimales.';
    }
  }
  if (b.color.trim().length > 50) errores.color = 'Máximo 50 caracteres.';
  if (b.alergias.trim().length > 500) errores.alergias = 'Máximo 500 caracteres.';
  if (b.condicionesCronicas.trim().length > 500)
    errores.condicionesCronicas = 'Máximo 500 caracteres.';
  if (b.alertaComportamiento.trim().length > 500)
    errores.alertaComportamiento = 'Máximo 500 caracteres.';
  return errores;
}

export function cuerpoDe(b: BorradorDeMascota): CuerpoDeMascota {
  const texto = (v: string) => (v.trim() === '' ? undefined : v.trim());
  return {
    nombre: b.nombre.trim(),
    especieId: b.especieId,
    razaId: texto(b.razaId),
    sexo: b.sexo,
    fechaNacimiento: texto(b.fechaNacimiento),
    fechaNacimientoEstimada: b.fechaNacimiento ? b.fechaNacimientoEstimada : false,
    color: texto(b.color),
    microchip: texto(b.microchip),
    esterilizado: b.esterilizado,
    tamano: b.tamano,
    // El peso viaja como texto con punto decimal.
    pesoKg: texto(b.pesoKg)?.replace(',', '.'),
    alergias: texto(b.alergias),
    condicionesCronicas: texto(b.condicionesCronicas),
    alertaComportamiento: texto(b.alertaComportamiento),
  };
}

interface Props {
  tutorId: string;
  /** Nulo = mascota nueva. */
  mascota: MascotaApi | null;
  especies: EspecieApi[];
  /** Hoy en la zona de la clínica (`YYYY-MM-DD`). */
  hoy: string;
  onCerrar(): void;
  /** Se guardó: la pantalla muestra el aviso y vuelve a cargar. */
  onGuardado(mensaje: string): Promise<void>;
  /** Otra persona cambió la ficha o ya está fallecida: la pantalla muestra el aviso y recarga. */
  onConflicto(mensaje: string): Promise<void>;
}

export function FormularioDeMascota({
  tutorId,
  mascota,
  especies,
  hoy,
  onCerrar,
  onGuardado,
  onConflicto,
}: Props) {
  const [b, setB] = useState<BorradorDeMascota>(() => borradorDe(mascota));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const cambiar = (parcial: Partial<BorradorDeMascota>) =>
    setB((actual) => ({ ...actual, ...parcial }));
  // Se ofrecen las especies activas y la que la mascota ya tiene (aunque se haya desactivado).
  const ofrecidas = especies.filter((e) => e.activa || e.especieId === mascota?.especieId);
  const especie = especies.find((e) => e.especieId === b.especieId);
  const razas = (especie?.razas ?? []).filter((r) => r.activa || r.razaId === mascota?.razaId);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const locales = validarMascota(b, hoy);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;

    setEnviando(true);
    try {
      if (mascota) {
        await editarMascota(mascota.mascotaId, { ...cuerpoDe(b), version: mascota.version });
        await onGuardado('Ficha actualizada.');
      } else {
        const registrada = await registrarMascota({ ...cuerpoDe(b), tutorId });
        await onGuardado(
          `Mascota registrada con el número de historia ${registrada.numeroHistoria}.`,
        );
      }
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa));
      if (
        causa instanceof ErrorApi &&
        (causa.esConflictoDeVersion || causa.codigoError === 'MASCOTA_FALLECIDA')
      ) {
        await onConflicto(causa.message);
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      titulo={mascota ? `Editar a ${mascota.nombre}` : 'Nueva mascota'}
      descripcion={
        mascota
          ? `Historia ${mascota.numeroHistoria}. El número de historia y el tutor no se cambian aquí.`
          : 'Se le asigna el siguiente número de historia de la clínica.'
      }
      ancho="ancho"
      onCerrar={onCerrar}
    >
      <form className={pantalla.formulario} onSubmit={enviar} noValidate>
        <div className={pantalla.rejilla}>
          <Campo etiqueta="Nombre" obligatorio error={errores.nombre}>
            {(props) => (
              <input
                {...props}
                className="control"
                value={b.nombre}
                onChange={(e) => cambiar({ nombre: e.target.value })}
              />
            )}
          </Campo>
          <Campo etiqueta="Especie" obligatorio error={errores.especieId}>
            {(props) => (
              <select
                {...props}
                className="control"
                value={b.especieId}
                // Al cambiar de especie la raza anterior ya no corresponde.
                onChange={(e) => cambiar({ especieId: e.target.value, razaId: '' })}
              >
                <option value="">Elija una especie</option>
                {ofrecidas.map((e) => (
                  <option key={e.especieId} value={e.especieId}>
                    {e.nombre}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Raza" error={errores.razaId}>
            {(props) => (
              <select
                {...props}
                className="control"
                value={b.razaId}
                disabled={!b.especieId}
                onChange={(e) => cambiar({ razaId: e.target.value })}
              >
                <option value="">Sin raza</option>
                {razas.map((r) => (
                  <option key={r.razaId} value={r.razaId}>
                    {r.nombre}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Sexo" obligatorio error={errores.sexo}>
            {(props) => (
              <select
                {...props}
                className="control"
                value={b.sexo}
                onChange={(e) => cambiar({ sexo: e.target.value as Sexo })}
              >
                {SEXOS.map((s) => (
                  <option key={s} value={s}>
                    {ETIQUETA_SEXO[s]}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Fecha de nacimiento" error={errores.fechaNacimiento}>
            {(props) => (
              <input
                {...props}
                className="control"
                type="date"
                max={hoy}
                value={b.fechaNacimiento}
                onChange={(e) => cambiar({ fechaNacimiento: e.target.value })}
              />
            )}
          </Campo>
          <Campo etiqueta="Color" error={errores.color}>
            {(props) => (
              <input
                {...props}
                className="control"
                value={b.color}
                onChange={(e) => cambiar({ color: e.target.value })}
              />
            )}
          </Campo>
          <Campo
            etiqueta="Microchip"
            error={errores.microchip}
            ayuda="15 dígitos. Es único en la clínica."
          >
            {(props) => (
              <input
                {...props}
                className="control"
                inputMode="numeric"
                value={b.microchip}
                onChange={(e) => cambiar({ microchip: e.target.value })}
              />
            )}
          </Campo>
          <Campo
            etiqueta="Tamaño"
            obligatorio
            error={errores.tamano}
            ayuda="Decide el precio de los servicios que tienen precio por tamaño."
          >
            {(props) => (
              <select
                {...props}
                className="control"
                value={b.tamano}
                onChange={(e) => cambiar({ tamano: e.target.value as Tamano })}
              >
                {TAMANOS.map((t) => (
                  <option key={t} value={t}>
                    {ETIQUETA_TAMANO[t]}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Peso (kg)" error={errores.pesoKg} ayuda="Entre 0,01 y 999,99 kg.">
            {(props) => (
              <input
                {...props}
                className="control"
                inputMode="decimal"
                value={b.pesoKg}
                onChange={(e) => cambiar({ pesoKg: e.target.value })}
              />
            )}
          </Campo>
        </div>

        <div className={pantalla.grupo}>
          <label className={pantalla.opcion}>
            <input
              type="checkbox"
              checked={b.fechaNacimientoEstimada}
              disabled={!b.fechaNacimiento}
              onChange={(e) => cambiar({ fechaNacimientoEstimada: e.target.checked })}
            />
            La fecha de nacimiento es una estimación (la edad se muestra «aprox.»)
          </label>
          <label className={pantalla.opcion}>
            <input
              type="checkbox"
              checked={b.esterilizado}
              onChange={(e) => cambiar({ esterilizado: e.target.checked })}
            />
            Esterilizado o esterilizada
          </label>
        </div>

        <fieldset className={pantalla.grupo}>
          <legend>Alertas (se ven en todas las pantallas que muestran a la mascota)</legend>
          <Campo etiqueta="Alergias" error={errores.alergias}>
            {(props) => (
              <textarea
                {...props}
                className={`control ${styles.texto}`}
                value={b.alergias}
                onChange={(e) => cambiar({ alergias: e.target.value })}
              />
            )}
          </Campo>
          <Campo etiqueta="Condiciones crónicas" error={errores.condicionesCronicas}>
            {(props) => (
              <textarea
                {...props}
                className={`control ${styles.texto}`}
                value={b.condicionesCronicas}
                onChange={(e) => cambiar({ condicionesCronicas: e.target.value })}
              />
            )}
          </Campo>
          <Campo etiqueta="Alerta de comportamiento" error={errores.alertaComportamiento}>
            {(props) => (
              <textarea
                {...props}
                className={`control ${styles.texto}`}
                value={b.alertaComportamiento}
                onChange={(e) => cambiar({ alertaComportamiento: e.target.value })}
              />
            )}
          </Campo>
        </fieldset>

        {error && (
          <Notice variant="danger" title="No se pudo guardar la mascota" description={error} />
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar mascota'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
