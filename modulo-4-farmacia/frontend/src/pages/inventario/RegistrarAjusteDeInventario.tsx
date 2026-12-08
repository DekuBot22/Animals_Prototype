// Feature M4-005
// Feature M4-011 (la abre también «Alertas»: `producto` solo necesita id, código y nombre, y `darDeBaja` deja listo un descuento por vencimiento del lote vencido)
// «Existencias · Ajustar»: ventana para corregir la existencia de un lote de la sede activa. Tres
// formas: sumar, restar o contar lo que hay en el estante (el sistema calcula la diferencia). El
// motivo es obligatorio y «Otro» exige observación. Un ajuste no se edita ni se borra: se compensa con
// otro. Las cantidades se escriben con punto decimal y se envían como texto.
import { FormEvent, useEffect, useState } from 'react';
import {
  ETIQUETA_MOTIVO,
  MOTIVOS_DE_AJUSTE,
  lotesParaAjustar,
  registrarAjuste,
  type CuerpoDeAjuste,
  type LoteParaAjusteApi,
  type MotivoDeAjuste,
} from '../../api/ajustes';
import type { ExistenciaApi } from '../../api/existencias';
import { ErrorApi, mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { conDosDecimales, esDecimalValido } from '../../lib/importes';
import styles from './ConsultarExistenciasYKardex.module.css';
import { cantidadConSigno, nombreDeLote } from './existencias-etiquetas';

export type FormaDeAjuste = 'SUMAR' | 'RESTAR' | 'CONTAR';

export interface BorradorDeAjuste {
  forma: FormaDeAjuste;
  cantidad: string;
  motivo: MotivoDeAjuste | '';
  observacion: string;
}

/** Reglas del backend, para marcar el campo antes de enviar (las claves siguen a `detalles[].campo`). */
export function validarAjusteLocal(b: BorradorDeAjuste): Record<string, string> {
  const e: Record<string, string> = {};
  const cantidad = b.cantidad.trim();
  if (b.forma === 'CONTAR') {
    if (!esDecimalValido(cantidad))
      e.cantidadContada = 'De 0 en adelante, con punto y máximo 2 decimales.';
  } else if (!esDecimalValido(cantidad) || !/[1-9]/.test(cantidad)) {
    e.cantidad = 'Mayor que 0, con punto y máximo 2 decimales.';
  }
  if (b.forma !== 'CONTAR' && b.motivo === 'CONTEO_FISICO') {
    e.motivo = 'Para un conteo físico use «Contar en el estante».';
  }
  if (!b.motivo) e.motivo = 'Elija el motivo.';
  if (b.motivo === 'OTRO' && !b.observacion.trim())
    e.observacion = 'El motivo «Otro» exige una observación.';
  if (b.observacion.trim().length > 500) e.observacion = 'Máximo 500 caracteres.';
  return e;
}

export function cuerpoDeAjuste(
  productoId: string,
  loteId: string,
  b: BorradorDeAjuste,
): CuerpoDeAjuste {
  const comun = {
    productoId,
    loteId,
    motivo: (b.forma === 'CONTAR' ? 'CONTEO_FISICO' : b.motivo) as MotivoDeAjuste,
    ...(b.observacion.trim() ? { observacion: b.observacion.trim() } : {}),
  };
  if (b.forma === 'CONTAR') return { ...comun, cantidadContada: conDosDecimales(b.cantidad) };
  return {
    ...comun,
    tipo: b.forma === 'SUMAR' ? 'POSITIVO' : 'NEGATIVO',
    cantidad: conDosDecimales(b.cantidad),
  };
}

interface Props {
  producto: Pick<ExistenciaApi, 'productoId' | 'codigo' | 'nombre'>;
  /** El lote desde el que se abrió; sin él, se elige uno de la lista (también los que están en 0). */
  lote?: LoteParaAjusteApi;
  /** Feature M4-011: «Dar de baja» un lote vencido: resta todo lo que hay con motivo «Vencimiento». */
  darDeBaja?: boolean;
  onCerrar(): void;
  onRegistrado(mensaje: string): Promise<void>;
}

export function RegistrarAjusteDeInventario({
  producto,
  lote: inicial,
  darDeBaja,
  onCerrar,
  onRegistrado,
}: Props) {
  // Los lotes en 0 no salen en «Existencias y kardex»: se piden aparte para poder contar en ellos.
  const [lotes, setLotes] = useState<LoteParaAjusteApi[]>(inicial ? [inicial] : []);
  const [cargando, setCargando] = useState(true);
  const [errorLotes, setErrorLotes] = useState<string | null>(null);
  const [loteId, setLoteId] = useState(inicial?.loteId ?? '');
  const lote = lotes.find((l) => l.loteId === loteId);
  const [b, setB] = useState<BorradorDeAjuste>(
    // Feature M4-011: dar de baja un lote vencido deja lista la resta total por vencimiento.
    darDeBaja && inicial?.vencido
      ? {
          forma: 'RESTAR',
          cantidad: inicial.cantidadDisponible,
          motivo: 'VENCIMIENTO',
          observacion: '',
        }
      : {
          forma: inicial?.negativo ? 'SUMAR' : 'CONTAR',
          cantidad: '',
          motivo: inicial?.negativo ? 'CORRECCION' : 'CONTEO_FISICO',
          observacion: '',
        },
  );

  useEffect(() => {
    let vigente = true;
    lotesParaAjustar(producto.productoId)
      .then((r) => vigente && setLotes(r.items))
      .catch((causa) => vigente && !inicial && setErrorLotes(mensajeDe(causa)))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [producto.productoId, inicial]);

  function elegirLote(id: string) {
    setLoteId(id);
    const elegido = lotes.find((l) => l.loteId === id);
    setB((a) => ({
      ...a,
      forma: elegido?.negativo ? 'SUMAR' : 'CONTAR',
      motivo: elegido?.negativo ? 'CORRECCION' : 'CONTEO_FISICO',
    }));
    setErrores({});
  }
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  function cambiarForma(forma: FormaDeAjuste) {
    setB((a) => ({
      ...a,
      forma,
      motivo:
        forma === 'CONTAR'
          ? 'CONTEO_FISICO'
          : a.motivo === 'CONTEO_FISICO'
            ? lote?.vencido
              ? 'VENCIMIENTO'
              : ''
            : a.motivo,
    }));
    setErrores({});
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const locales = validarAjusteLocal(b);
    if (!lote) locales.loteId = 'Elija el lote.';
    setErrores(locales);
    if (Object.keys(locales).length > 0 || !lote) return;
    setEnviando(true);
    try {
      const r = await registrarAjuste(cuerpoDeAjuste(producto.productoId, lote.loteId, b));
      await onRegistrado(
        `Ajuste registrado: el lote ${nombreDeLote(lote.codigoLote)} de ${producto.nombre} quedó con ${cantidadConSigno(r.saldoLote)}.`,
      );
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(
        causa instanceof ErrorApi
          ? mensajeDe(causa)
          : 'No se pudo registrar el ajuste. Intente de nuevo.',
      );
    } finally {
      setEnviando(false);
    }
  }

  const campoCantidad = b.forma === 'CONTAR' ? 'cantidadContada' : 'cantidad';
  return (
    <Modal
      titulo={lote ? `Ajustar lote ${nombreDeLote(lote.codigoLote)}` : 'Ajustar un lote'}
      descripcion={`${producto.codigo} · ${producto.nombre}. ${lote ? `El sistema dice que hay ${cantidadConSigno(lote.cantidadDisponible)}. ` : ''}Un ajuste no se edita ni se borra: un error se corrige con otro ajuste.`}
      onCerrar={onCerrar}
    >
      <form className={pantalla.formulario} onSubmit={enviar} noValidate>
        {error && <Notice variant="danger" title="No se registró el ajuste" description={error} />}
        {errorLotes && (
          <Notice
            variant="danger"
            title="No se pudieron cargar los lotes"
            description={errorLotes}
          />
        )}
        <Campo
          etiqueta="Lote"
          obligatorio
          error={errores.loteId}
          ayuda="Incluye los lotes que el sistema tiene en 0: un conteo puede encontrar mercancía en ellos."
        >
          {(props) => (
            <select
              {...props}
              className="control"
              value={loteId}
              disabled={cargando && lotes.length === 0}
              onChange={(e) => elegirLote(e.target.value)}
            >
              <option value="">{cargando && lotes.length === 0 ? 'Cargando…' : 'Elija…'}</option>
              {lotes.map((l) => (
                <option key={l.loteId} value={l.loteId}>
                  {nombreDeLote(l.codigoLote)} · hay {cantidadConSigno(l.cantidadDisponible)}
                  {l.vencido ? ' · vencido' : ''}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Qué desea hacer" obligatorio>
          {(props) => (
            <select
              {...props}
              className="control"
              value={b.forma}
              onChange={(e) => cambiarForma(e.target.value as FormaDeAjuste)}
            >
              <option value="CONTAR">Contar en el estante</option>
              <option value="SUMAR">Sumar al lote</option>
              <option value="RESTAR">Restar del lote</option>
            </select>
          )}
        </Campo>
        <Campo
          etiqueta={b.forma === 'CONTAR' ? 'Cantidad contada' : 'Cantidad'}
          obligatorio
          error={errores[campoCantidad]}
          ayuda={
            b.forma === 'CONTAR'
              ? 'Lo que hay en el estante; el sistema calcula la diferencia.'
              : 'Con punto decimal, por ejemplo 2 o 2.5.'
          }
        >
          {(props) => (
            <input
              {...props}
              className="control"
              inputMode="decimal"
              value={b.cantidad}
              onChange={(e) => setB({ ...b, cantidad: e.target.value })}
            />
          )}
        </Campo>
        <Campo etiqueta="Motivo" obligatorio error={errores.motivo}>
          {(props) => (
            <select
              {...props}
              className="control"
              value={b.motivo}
              disabled={b.forma === 'CONTAR'}
              onChange={(e) => setB({ ...b, motivo: e.target.value as MotivoDeAjuste })}
            >
              <option value="">Elija…</option>
              {MOTIVOS_DE_AJUSTE.filter((m) => b.forma === 'CONTAR' || m !== 'CONTEO_FISICO').map(
                (m) => (
                  <option key={m} value={m}>
                    {ETIQUETA_MOTIVO[m]}
                  </option>
                ),
              )}
            </select>
          )}
        </Campo>
        <Campo
          etiqueta="Observación"
          obligatorio={b.motivo === 'OTRO'}
          error={errores.observacion}
          ayuda="Obligatoria si el motivo es «Otro»."
        >
          {(props) => (
            <textarea
              {...props}
              className="control"
              rows={3}
              value={b.observacion}
              onChange={(e) => setB({ ...b, observacion: e.target.value })}
            />
          )}
        </Campo>
        <div className={styles.acciones}>
          <Button type="button" variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Registrando…' : 'Registrar ajuste'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
