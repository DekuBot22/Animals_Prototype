// Feature M4-002
// Ventana «Stock mínimo por sede»: una fila por cada sede activa del usuario (las de su sesión). Solo
// se envían las sedes con valor; las demás conservan lo que tengan. La alerta «Stock bajo» es de M4-011.
import { FormEvent, useEffect, useState } from 'react';
import { ErrorApi, mensajeDe } from '../../api/http';
import { consultarSedesActivas, type SedePlataforma } from '../../api/plataforma';
import { definirStockMinimo, type ProductoApi } from '../../api/productos';
import { sedesElegibles } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Cargando } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import { conDosDecimales, esDecimalValido } from '../../lib/importes';
import styles from './GestionarProductos.module.css';

interface Props {
  producto: ProductoApi;
  /** Las sedes de la sesión (claim `sedes`). */
  sedesDelUsuario: string[];
  onCerrar(): void;
  onGuardado(mensaje: string): Promise<void>;
  onConflicto(mensaje: string): Promise<void>;
}

export function StockMinimoModal({
  producto,
  sedesDelUsuario,
  onCerrar,
  onGuardado,
  onConflicto,
}: Props) {
  const [sedes, setSedes] = useState<SedePlataforma[] | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(producto.stockMinimo.map((m) => [m.sedeId, m.stockMinimo])),
  );
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let vivo = true;
    consultarSedesActivas()
      .then(({ items }) => vivo && setSedes(sedesElegibles(items, sedesDelUsuario)))
      .catch((causa) => vivo && setErrorCarga(mensajeDe(causa)));
    return () => {
      vivo = false;
    };
  }, [sedesDelUsuario]);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const locales: Record<string, string> = {};
    const items: Array<{ sedeId: string; stockMinimo: string }> = [];
    for (const sede of sedes ?? []) {
      const valor = (valores[sede.sedeId] ?? '').trim();
      if (valor === '') continue;
      if (!esDecimalValido(valor))
        locales[sede.sedeId] = 'De 0 en adelante, con punto y máximo 2 decimales.';
      else items.push({ sedeId: sede.sedeId, stockMinimo: conDosDecimales(valor) });
    }
    if (items.length === 0 && Object.keys(locales).length === 0) {
      setError('Escriba el stock mínimo de al menos una sede.');
      return;
    }
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;

    setEnviando(true);
    try {
      await definirStockMinimo(producto.productoId, items, producto.version);
      await onGuardado(`Stock mínimo de «${producto.nombre}» actualizado.`);
    } catch (causa) {
      setError(mensajeDe(causa));
      if (causa instanceof ErrorApi && (causa.esConflictoDeVersion || causa.status === 404)) {
        await onConflicto(causa.message);
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      titulo={`Stock mínimo de ${producto.nombre}`}
      descripcion="Cuando la existencia de una sede baje de su mínimo, el producto aparecerá en las alertas de stock bajo."
      onCerrar={onCerrar}
    >
      {errorCarga ? (
        <Notice variant="danger" title="No se pudieron cargar las sedes" description={errorCarga} />
      ) : !sedes ? (
        <Cargando texto="Cargando sedes…" />
      ) : sedes.length === 0 ? (
        <Notice variant="info" title="Su usuario no tiene sedes activas" />
      ) : (
        <form onSubmit={enviar} noValidate className={styles.sedes}>
          {sedes.map((sede) => (
            <Campo
              key={sede.sedeId}
              etiqueta={`Mínimo en ${sede.nombre}`}
              error={errores[sede.sedeId]}
              ayuda={`Unidad: ${producto.unidad.toLowerCase()}.`}
            >
              {(props) => (
                <input
                  {...props}
                  className="control"
                  inputMode="decimal"
                  value={valores[sede.sedeId] ?? ''}
                  onChange={(e) => setValores((v) => ({ ...v, [sede.sedeId]: e.target.value }))}
                />
              )}
            </Campo>
          ))}
          {error && (
            <Notice
              variant="danger"
              title="No se pudo guardar el stock mínimo"
              description={error}
            />
          )}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button variant="secondary" onClick={onCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={enviando}>
              {enviando ? 'Guardando…' : 'Guardar stock mínimo'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
