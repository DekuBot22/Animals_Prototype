// Feature M1-011
// Sección «Receta» dentro de «Atención clínica» (M1-009): el veterinario arma la receta del borrador
// (medicamentos con cantidad, unidad e indicaciones, y los días de vigencia) y la guarda o la quita.
// Al finalizar la atención la receta recibe su código y queda emitida: entonces solo se lee y se
// puede abrir su hoja para imprimir. Un medicamento puede elegirse de Farmacia o escribirse (externo).
// La cantidad viaja como texto. Guardar manda la versión de la atención que se tiene en pantalla.
import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  buscarProductosDeFarmacia,
  quitarReceta,
  reemplazarReceta,
  type AtencionApi,
  type CuerpoDeItemDeReceta,
  type ProductoDeFarmaciaApi,
} from '../../api/atenciones';
import { mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { fechaDeCalendario } from './fechaDeReceta';
import styles from './RegistrarAtencionClinica.module.css';

interface Props {
  atencion: AtencionApi;
  editable: boolean;
  /** Vuelve a leer la atención (sin tocar lo que el veterinario escribió en el formulario). */
  alCambiar: () => Promise<void>;
}

const VACIO: CuerpoDeItemDeReceta = {
  descripcion: '',
  cantidad: '1',
  unidad: '',
  indicaciones: '',
};

export function EmitirReceta({ atencion, editable, alCambiar }: Props) {
  const receta = atencion.receta;
  const emitida = receta?.estado === 'EMITIDA';
  const [items, setItems] = useState<CuerpoDeItemDeReceta[]>([]);
  const [venceEnDias, setVenceEnDias] = useState('30');
  const [observaciones, setObservaciones] = useState('');
  const [nuevo, setNuevo] = useState<CuerpoDeItemDeReceta>(VACIO);
  const [busqueda, setBusqueda] = useState('');
  const [productos, setProductos] = useState<ProductoDeFarmaciaApi[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);

  // La receta guardada manda: al cambiar (guardar, quitar o finalizar) se vuelve a tomar de ella.
  const marca = receta ? `${receta.recetaId}:${receta.version}:${receta.estado}` : 'sin-receta';
  useEffect(() => {
    setItems(
      (receta?.items ?? []).map((i) => ({
        productoId: i.productoId,
        descripcion: i.descripcion,
        cantidad: i.cantidad,
        unidad: i.unidad,
        indicaciones: i.indicaciones,
      })),
    );
    setVenceEnDias(String(receta?.venceEnDias ?? 30));
    setObservaciones(receta?.observaciones ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `marca` resume lo que importa de la receta
  }, [marca]);

  async function ejecutar(trabajo: () => Promise<string | null>) {
    setError(null);
    setAviso(null);
    setErrores({});
    setOcupado(true);
    try {
      const mensaje = await trabajo();
      if (mensaje) setAviso(mensaje);
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa));
      // La atención pudo cambiar (otra pestaña, ya finalizada): se muestra lo vigente.
      await alCambiar().catch(() => undefined);
    } finally {
      setOcupado(false);
    }
  }

  const buscar = (e: FormEvent) => {
    e.preventDefault();
    void ejecutar(async () => {
      setProductos((await buscarProductosDeFarmacia(busqueda.trim(), atencion.sedeId)).items);
      return null;
    });
  };

  const elegir = (p: ProductoDeFarmaciaApi) => {
    setNuevo({
      ...nuevo,
      productoId: p.productoId,
      descripcion: `${p.nombre} ${p.presentacion}`.trim(),
      unidad: p.unidad,
    });
    setProductos(null);
  };

  const agregar = (e: FormEvent) => {
    e.preventDefault();
    setItems([
      ...items,
      {
        ...(nuevo.productoId ? { productoId: nuevo.productoId } : {}),
        descripcion: nuevo.descripcion.trim(),
        cantidad: nuevo.cantidad.trim(),
        unidad: nuevo.unidad.trim(),
        indicaciones: nuevo.indicaciones.trim(),
      },
    ]);
    setNuevo(VACIO);
    setAviso(null);
  };

  const guardar = () =>
    ejecutar(async () => {
      await reemplazarReceta(atencion.atencionId, {
        venceEnDias: Number(venceEnDias),
        ...(observaciones.trim() ? { observaciones: observaciones.trim() } : {}),
        items,
        version: atencion.version,
      });
      await alCambiar();
      return 'Receta guardada. Se emite al finalizar la atención.';
    });

  const quitar = () =>
    ejecutar(async () => {
      await quitarReceta(atencion.atencionId);
      await alCambiar();
      return 'Receta quitada.';
    });

  return (
    <>
      <h2 className={pantalla.subtitulo}>Receta</h2>
      {error && <Notice variant="danger" title="No se pudo completar" description={error} />}
      {aviso && <Notice variant="success" title={aviso} />}
      {emitida && receta ? (
        <>
          <p>
            Receta <strong>{receta.codigo}</strong> · vence el {fechaDeCalendario(receta.venceEn)}
          </p>
          <ul className={styles.lineas}>
            {receta.items.map((i) => (
              <li key={i.itemId}>
                {i.descripcion} × {i.cantidad} {i.unidad} · {i.indicaciones}
              </li>
            ))}
          </ul>
          <div className={styles.acciones}>
            <Link to={`/recetas/${receta.recetaId}/imprimir`}>Ver hoja para imprimir</Link>
          </div>
        </>
      ) : (
        <>
          {items.length === 0 ? (
            <Vacio
              titulo="Sin receta"
              descripcion={
                editable
                  ? 'Agrega los medicamentos y guarda; la receta se emite al finalizar la atención.'
                  : 'Esta atención no tiene receta.'
              }
            />
          ) : (
            <ul className={styles.lineas}>
              {items.map((i, n) => (
                <li key={`${n}-${i.descripcion}`}>
                  {i.descripcion} × {i.cantidad} {i.unidad} · {i.indicaciones}
                  {!i.productoId && <span className={styles.meta}> (externo)</span>}
                  {errores[`items[${n}].cantidad`] && (
                    <span role="alert"> {errores[`items[${n}].cantidad`]}</span>
                  )}
                  {editable && (
                    <Button
                      variant="secondary"
                      disabled={ocupado}
                      aria-label={`Quitar medicamento ${i.descripcion}`}
                      onClick={() => setItems(items.filter((_, k) => k !== n))}
                    >
                      Quitar
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {editable && (
            <>
              <form onSubmit={buscar} aria-label="Buscar medicamento" className={styles.rejilla}>
                <Campo
                  etiqueta="Buscar medicamento en Farmacia"
                  ayuda="Opcional; al menos 2 letras."
                >
                  {(p) => (
                    <input {...p} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
                  )}
                </Campo>
                <Button
                  type="submit"
                  variant="secondary"
                  disabled={ocupado || busqueda.trim().length < 2}
                >
                  Buscar medicamento
                </Button>
              </form>
              {productos && productos.length === 0 && (
                <Vacio
                  titulo="Sin resultados"
                  descripcion="Escríbelo a mano como medicamento externo."
                />
              )}
              {productos && productos.length > 0 && (
                <ul className={styles.lineas}>
                  {productos.map((p) => (
                    <li key={p.productoId}>
                      {p.nombre} · {p.presentacion}
                      <Button
                        variant="secondary"
                        aria-label={`Usar ${p.nombre}`}
                        onClick={() => elegir(p)}
                      >
                        Usar
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <form onSubmit={agregar} aria-label="Agregar medicamento" className={styles.rejilla}>
                <Campo etiqueta="Medicamento" obligatorio>
                  {(p) => (
                    <input
                      {...p}
                      required
                      maxLength={200}
                      value={nuevo.descripcion}
                      onChange={(e) => setNuevo({ ...nuevo, descripcion: e.target.value })}
                    />
                  )}
                </Campo>
                <Campo etiqueta="Cantidad del medicamento" obligatorio>
                  {(p) => (
                    <input
                      {...p}
                      required
                      inputMode="decimal"
                      value={nuevo.cantidad}
                      onChange={(e) => setNuevo({ ...nuevo, cantidad: e.target.value })}
                    />
                  )}
                </Campo>
                <Campo etiqueta="Unidad" obligatorio>
                  {(p) => (
                    <input
                      {...p}
                      required
                      maxLength={40}
                      value={nuevo.unidad}
                      onChange={(e) => setNuevo({ ...nuevo, unidad: e.target.value })}
                    />
                  )}
                </Campo>
                <Campo etiqueta="Indicaciones" obligatorio>
                  {(p) => (
                    <input
                      {...p}
                      required
                      maxLength={500}
                      value={nuevo.indicaciones}
                      onChange={(e) => setNuevo({ ...nuevo, indicaciones: e.target.value })}
                    />
                  )}
                </Campo>
                <Button type="submit" variant="secondary" disabled={ocupado}>
                  Agregar medicamento
                </Button>
              </form>
              <div className={styles.rejilla}>
                <Campo
                  etiqueta="Vigencia de la receta (días)"
                  ayuda="De 1 a 90 días después de emitirla."
                  error={errores.venceEnDias}
                >
                  {(p) => (
                    <input
                      {...p}
                      type="number"
                      min={1}
                      max={90}
                      step={1}
                      value={venceEnDias}
                      onChange={(e) => setVenceEnDias(e.target.value)}
                    />
                  )}
                </Campo>
                <Campo etiqueta="Observaciones de la receta" error={errores.observaciones}>
                  {(p) => (
                    <input
                      {...p}
                      maxLength={2000}
                      value={observaciones}
                      onChange={(e) => setObservaciones(e.target.value)}
                    />
                  )}
                </Campo>
              </div>
              <div className={styles.acciones}>
                {receta && (
                  <Button variant="danger" disabled={ocupado} onClick={() => void quitar()}>
                    Quitar receta
                  </Button>
                )}
                <Button disabled={ocupado || items.length === 0} onClick={() => void guardar()}>
                  Guardar receta
                </Button>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
