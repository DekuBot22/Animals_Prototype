// Feature M1-002
// Formulario en ventana de «Servicios y tarifas»: nuevo servicio o edición. El código solo se
// escribe al crear (no se edita). Los importes son texto decimal con hasta 2 decimales.
import { FormEvent, useState } from 'react';
import {
  CATEGORIAS,
  CATEGORIAS_DE_IMPUESTO,
  TAMANOS,
  crearServicio,
  editarServicio,
  type Categoria,
  type CategoriaDeImpuesto,
  type CuerpoDeServicio,
  type PreciosPorTamano,
  type ServicioApi,
} from '../../api/servicios';
import { ErrorApi, mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { esImporteValido } from '../../lib/importes';
import { ETIQUETA_CATEGORIA, ETIQUETA_IMPUESTO, ETIQUETA_TAMANO } from './etiquetasDeServicios';

const PATRON_CODIGO = /^[A-Z0-9-]{2,20}$/;
const MENSAJE_IMPORTE = 'Escriba un importe de 0 en adelante, con punto y máximo 2 decimales.';

interface Borrador {
  codigo: string;
  nombre: string;
  categoria: Categoria;
  duracionMin: string;
  agendable: boolean;
  requiereConsentimiento: boolean;
  precioBase: string;
  porTamano: Record<string, string>;
  categoriaImpuesto: CategoriaDeImpuesto;
}

function borradorDe(servicio: ServicioApi | null): Borrador {
  return {
    codigo: '',
    nombre: servicio?.nombre ?? '',
    categoria: servicio?.categoria ?? 'CONSULTA',
    duracionMin: String(servicio?.duracionMin ?? 30),
    agendable: servicio?.agendable ?? true,
    requiereConsentimiento: servicio?.requiereConsentimiento ?? false,
    precioBase: servicio?.precioBase ?? '',
    porTamano: { ...(servicio?.preciosPorTamano ?? {}) },
    categoriaImpuesto: servicio?.categoriaImpuesto ?? 'GENERAL',
  };
}

/** Reglas del backend (FR-002), para marcar el campo antes de enviar. */
export function validarServicio(b: Borrador, esNuevo: boolean): Record<string, string> {
  const errores: Record<string, string> = {};
  if (esNuevo && !PATRON_CODIGO.test(b.codigo.trim())) {
    errores.codigo = 'Use de 2 a 20 letras mayúsculas, dígitos o guiones (por ejemplo, CONS-GEN).';
  }
  if (!b.nombre.trim()) errores.nombre = 'Escriba el nombre del servicio.';
  else if (b.nombre.trim().length > 100) errores.nombre = 'Máximo 100 caracteres.';
  const duracion = b.duracionMin.trim();
  if (
    !/^\d+$/.test(duracion) ||
    Number(duracion) < 5 ||
    Number(duracion) > 480 ||
    Number(duracion) % 5 !== 0
  ) {
    errores.duracionMin = 'De 5 a 480 minutos, en múltiplos de 5.';
  }
  if (!esImporteValido(b.precioBase)) errores.precioBase = MENSAJE_IMPORTE;
  for (const tamano of TAMANOS) {
    const valor = (b.porTamano[tamano] ?? '').trim();
    if (valor !== '' && !esImporteValido(valor))
      errores[`preciosPorTamano.${tamano}`] = MENSAJE_IMPORTE;
  }
  return errores;
}

function cuerpoDe(b: Borrador): CuerpoDeServicio {
  const preciosPorTamano: PreciosPorTamano = {};
  for (const tamano of TAMANOS) {
    const valor = (b.porTamano[tamano] ?? '').trim();
    if (valor !== '') preciosPorTamano[tamano] = valor;
  }
  return {
    nombre: b.nombre.trim(),
    categoria: b.categoria,
    duracionMin: Number(b.duracionMin.trim()),
    agendable: b.agendable,
    requiereConsentimiento: b.requiereConsentimiento,
    precioBase: b.precioBase.trim(),
    preciosPorTamano,
    categoriaImpuesto: b.categoriaImpuesto,
  };
}

interface Props {
  /** Nulo = servicio nuevo. */
  servicio: ServicioApi | null;
  onCerrar(): void;
  /** Se guardó: la pantalla muestra el aviso y vuelve a cargar. */
  onGuardado(mensaje: string): Promise<void>;
  /** Otra persona cambió el dato: la pantalla muestra el aviso del servidor y vuelve a cargar. */
  onConflicto(mensaje: string): Promise<void>;
}

export function FormularioDeServicio({ servicio, onCerrar, onGuardado, onConflicto }: Props) {
  const esNuevo = servicio === null;
  const [b, setB] = useState<Borrador>(() => borradorDe(servicio));
  // Mientras no toque «requiere consentimiento», una cirugía lo marca sola (se puede cambiar).
  const [consentimientoTocado, setConsentimientoTocado] = useState(false);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const cambiar = (parcial: Partial<Borrador>) => setB((actual) => ({ ...actual, ...parcial }));

  function cambiarCategoria(categoria: Categoria) {
    cambiar({
      categoria,
      ...(esNuevo && !consentimientoTocado
        ? { requiereConsentimiento: categoria === 'CIRUGIA' }
        : {}),
    });
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const locales = validarServicio(b, esNuevo);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;

    setEnviando(true);
    try {
      if (servicio) {
        await editarServicio(servicio.servicioId, { ...cuerpoDe(b), version: servicio.version });
        await onGuardado('Servicio actualizado.');
      } else {
        await crearServicio({ ...cuerpoDe(b), codigo: b.codigo.trim() });
        await onGuardado('Servicio creado.');
      }
    } catch (causa) {
      const delServidor = erroresPorCampo(causa);
      // El importe malo llega como PRECIO_INVALIDO con el campo (`precioBase` o `preciosPorTamano.X`).
      setErrores(delServidor);
      setError(mensajeDe(causa));
      if (causa instanceof ErrorApi && causa.esConflictoDeVersion) await onConflicto(causa.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      titulo={servicio ? `Editar ${servicio.nombre}` : 'Nuevo servicio'}
      descripcion={
        servicio
          ? 'El código no se puede cambiar. Si cambia un precio, queda en el historial.'
          : undefined
      }
      ancho="ancho"
      onCerrar={onCerrar}
    >
      <form className={pantalla.formulario} onSubmit={enviar} noValidate>
        <div className={pantalla.rejilla}>
          {esNuevo && (
            <Campo
              etiqueta="Código"
              obligatorio
              error={errores.codigo}
              ayuda="Único entre los servicios no archivados. No cambia después."
            >
              {(props) => (
                <input
                  {...props}
                  className="control"
                  value={b.codigo}
                  onChange={(e) => cambiar({ codigo: e.target.value.toUpperCase() })}
                />
              )}
            </Campo>
          )}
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
          <Campo etiqueta="Categoría" obligatorio error={errores.categoria}>
            {(props) => (
              <select
                {...props}
                className="control"
                value={b.categoria}
                onChange={(e) => cambiarCategoria(e.target.value as Categoria)}
              >
                {CATEGORIAS.map((c) => (
                  <option key={c} value={c}>
                    {ETIQUETA_CATEGORIA[c]}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo
            etiqueta="Duración (minutos)"
            obligatorio
            error={errores.duracionMin}
            ayuda="Para la agenda: de 5 a 480, en múltiplos de 5."
          >
            {(props) => (
              <input
                {...props}
                className="control"
                inputMode="numeric"
                value={b.duracionMin}
                onChange={(e) => cambiar({ duracionMin: e.target.value })}
              />
            )}
          </Campo>
          <Campo etiqueta="Categoría de impuesto" obligatorio error={errores.categoriaImpuesto}>
            {(props) => (
              <select
                {...props}
                className="control"
                value={b.categoriaImpuesto}
                onChange={(e) =>
                  cambiar({ categoriaImpuesto: e.target.value as CategoriaDeImpuesto })
                }
              >
                {CATEGORIAS_DE_IMPUESTO.map((c) => (
                  <option key={c} value={c}>
                    {ETIQUETA_IMPUESTO[c]}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo
            etiqueta="Precio base (COP)"
            obligatorio
            error={errores.precioBase}
            ayuda="Por ejemplo 60000 o 60000.50. Un servicio gratuito va en 0."
          >
            {(props) => (
              <input
                {...props}
                className="control"
                inputMode="decimal"
                value={b.precioBase}
                onChange={(e) => cambiar({ precioBase: e.target.value })}
              />
            )}
          </Campo>
        </div>

        <fieldset className={pantalla.grupo}>
          <legend>Precio por tamaño de la mascota (opcional)</legend>
          <p className={pantalla.opcion} style={{ color: 'var(--color-text-secondary)' }}>
            El tamaño que se deje vacío usa el precio base.
          </p>
          <div className={pantalla.rejilla}>
            {TAMANOS.map((tamano) => (
              <Campo
                key={tamano}
                etiqueta={`Precio ${ETIQUETA_TAMANO[tamano].toLowerCase()}`}
                error={errores[`preciosPorTamano.${tamano}`]}
              >
                {(props) => (
                  <input
                    {...props}
                    className="control"
                    inputMode="decimal"
                    value={b.porTamano[tamano] ?? ''}
                    onChange={(e) =>
                      cambiar({ porTamano: { ...b.porTamano, [tamano]: e.target.value } })
                    }
                  />
                )}
              </Campo>
            ))}
          </div>
        </fieldset>

        <fieldset className={pantalla.grupo}>
          <legend>Opciones</legend>
          <label className={pantalla.opcion}>
            <input
              type="checkbox"
              checked={b.agendable}
              onChange={(e) => cambiar({ agendable: e.target.checked })}
            />
            Se puede agendar
          </label>
          <label className={pantalla.opcion}>
            <input
              type="checkbox"
              checked={b.requiereConsentimiento}
              onChange={(e) => {
                setConsentimientoTocado(true);
                cambiar({ requiereConsentimiento: e.target.checked });
              }}
            />
            Requiere consentimiento informado
          </label>
        </fieldset>

        {error && (
          <Notice variant="danger" title="No se pudo guardar el servicio" description={error} />
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar servicio'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
