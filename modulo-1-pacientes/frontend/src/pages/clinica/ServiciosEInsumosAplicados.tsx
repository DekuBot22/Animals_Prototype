// Feature M1-010
// Sección «Servicios e insumos aplicados» dentro de la pantalla «Atención clínica» (M1-009): lista
// las líneas de la atención y, mientras es un borrador propio, permite agregar y quitar servicios
// del catálogo e insumos de Farmacia (con lote y, si es vacuna, dosis y próxima dosis). El catálogo
// y la búsqueda de productos se piden solo cuando se abre el panel. Cantidades como texto.
import { FormEvent, useState } from 'react';
import {
  agregarInsumo,
  agregarServicio,
  buscarProductosDeFarmacia,
  catalogoDeServicios,
  quitarInsumo,
  quitarServicio,
  type AtencionApi,
  type ProductoDeFarmaciaApi,
  type ServicioDelCatalogoApi,
} from '../../api/atenciones';
import { mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Notice } from '../../components/ui/Notice';
import { Vacio } from '../../components/ui/Estados';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import styles from './RegistrarAtencionClinica.module.css';

const AVISOS: Record<string, string> = {
  EXISTENCIA_INSUFICIENTE:
    'El lote no tiene existencia suficiente; el insumo se registró igual y Farmacia lo revisará.',
};

interface Props {
  atencion: AtencionApi;
  editable: boolean;
  /** Vuelve a leer la atención (sin tocar lo que el veterinario escribió en el formulario). */
  alCambiar: () => Promise<void>;
}

export function ServiciosEInsumosAplicados({ atencion, editable, alCambiar }: Props) {
  const [panel, setPanel] = useState<'servicio' | 'insumo' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);

  const [catalogo, setCatalogo] = useState<ServicioDelCatalogoApi[] | null>(null);
  const [servicioId, setServicioId] = useState('');
  const [cantidadServicio, setCantidadServicio] = useState('1');

  const [busqueda, setBusqueda] = useState('');
  const [productos, setProductos] = useState<ProductoDeFarmaciaApi[] | null>(null);
  const [producto, setProducto] = useState<ProductoDeFarmaciaApi | null>(null);
  const [loteId, setLoteId] = useState('');
  const [cantidad, setCantidad] = useState('1');
  const [dosisCodigo, setDosisCodigo] = useState('');
  const [proximaDosis, setProximaDosis] = useState('');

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

  const abrir = (cual: 'servicio' | 'insumo') =>
    ejecutar(async () => {
      setPanel(cual);
      if (cual === 'servicio' && catalogo === null) {
        setCatalogo((await catalogoDeServicios()).items);
      }
      return null;
    });

  const buscar = (e: FormEvent) => {
    e.preventDefault();
    void ejecutar(async () => {
      setProducto(null);
      setProductos((await buscarProductosDeFarmacia(busqueda.trim(), atencion.sedeId)).items);
      return null;
    });
  };

  const agregarElServicio = (e: FormEvent) => {
    e.preventDefault();
    void ejecutar(async () => {
      await agregarServicio(atencion.atencionId, {
        servicioId,
        cantidad: Number(cantidadServicio),
      });
      await alCambiar();
      setServicioId('');
      setCantidadServicio('1');
      return 'Servicio agregado.';
    });
  };

  const agregarElInsumo = (e: FormEvent) => {
    e.preventDefault();
    if (!producto) return;
    void ejecutar(async () => {
      const respuesta = await agregarInsumo(
        atencion.atencionId,
        {
          productoId: producto.productoId,
          ...(pideLote ? { loteId } : {}),
          cantidad: cantidad.trim(),
          ...(dosisCodigo.trim() ? { dosisCodigo: dosisCodigo.trim() } : {}),
          ...(proximaDosis ? { proximaDosisFecha: proximaDosis } : {}),
        },
        atencion.sedeId,
      );
      await alCambiar();
      setProducto(null);
      setProductos(null);
      setLoteId('');
      setCantidad('1');
      setDosisCodigo('');
      setProximaDosis('');
      const avisos = (respuesta.advertencias ?? []).map((a) => AVISOS[a] ?? a);
      return ['Insumo agregado.', ...avisos].join(' ');
    });
  };

  const quitar = (tipo: 'servicio' | 'insumo', lineaId: string) =>
    ejecutar(async () => {
      await (tipo === 'servicio'
        ? quitarServicio(atencion.atencionId, lineaId)
        : quitarInsumo(atencion.atencionId, lineaId));
      await alCambiar();
      return tipo === 'servicio' ? 'Servicio quitado.' : 'Insumo quitado.';
    });

  const sinLineas = atencion.servicios.length === 0 && atencion.insumos.length === 0;
  const esVacuna = producto?.categoria === 'VACUNA';
  // Un producto sin manejo de lote no tiene lotes que elegir (las vacunas siempre piden lote).
  const pideLote = producto !== null && (producto.manejaLote || esVacuna);

  return (
    <>
      <h2 className={pantalla.subtitulo}>Servicios e insumos aplicados</h2>
      {error && <Notice variant="danger" title="No se pudo completar" description={error} />}
      {aviso && <Notice variant="success" title={aviso} />}
      {sinLineas ? (
        <Vacio
          titulo="Sin servicios"
          descripcion="Para finalizar, la atención necesita al menos un servicio."
        />
      ) : (
        <ul className={styles.lineas}>
          {atencion.servicios.map((s) => (
            <li key={s.lineaId}>
              {s.nombre} × {s.cantidad}
              {s.precioBase ? ` · ${s.precioBase}` : ''}
              {editable && (
                <Button
                  variant="secondary"
                  disabled={ocupado}
                  aria-label={`Quitar servicio ${s.nombre}`}
                  onClick={() => void quitar('servicio', s.lineaId)}
                >
                  Quitar
                </Button>
              )}
            </li>
          ))}
          {atencion.insumos.map((i) => (
            <li key={i.lineaId}>
              {i.nombre} × {i.cantidad} {i.unidad}
              {editable && (
                <Button
                  variant="secondary"
                  disabled={ocupado}
                  aria-label={`Quitar insumo ${i.nombre}`}
                  onClick={() => void quitar('insumo', i.lineaId)}
                >
                  Quitar
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <div className={styles.acciones}>
          <Button variant="secondary" disabled={ocupado} onClick={() => void abrir('servicio')}>
            Agregar servicio
          </Button>
          <Button variant="secondary" disabled={ocupado} onClick={() => void abrir('insumo')}>
            Agregar insumo
          </Button>
        </div>
      )}
      {editable && panel === 'servicio' && catalogo && (
        <form onSubmit={agregarElServicio} aria-label="Agregar servicio" className={styles.rejilla}>
          <Campo etiqueta="Servicio" error={errores.servicioId} obligatorio>
            {(p) => (
              <select {...p} value={servicioId} onChange={(e) => setServicioId(e.target.value)}>
                <option value="">Elige un servicio</option>
                {catalogo.map((s) => (
                  <option key={s.servicioId} value={s.servicioId}>
                    {s.nombre} ({s.precioBase})
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Cantidad del servicio" error={errores.cantidad} obligatorio>
            {(p) => (
              <input
                {...p}
                type="number"
                min={1}
                step={1}
                value={cantidadServicio}
                onChange={(e) => setCantidadServicio(e.target.value)}
              />
            )}
          </Campo>
          <Button type="submit" disabled={ocupado || servicioId === ''}>
            Agregar
          </Button>
        </form>
      )}
      {editable && panel === 'insumo' && (
        <>
          <form onSubmit={buscar} aria-label="Buscar insumo" className={styles.rejilla}>
            <Campo etiqueta="Buscar insumo en Farmacia" ayuda="Al menos 2 letras.">
              {(p) => (
                <input {...p} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
              )}
            </Campo>
            <Button type="submit" disabled={ocupado || busqueda.trim().length < 2}>
              Buscar
            </Button>
          </form>
          {productos && productos.length === 0 && (
            <Vacio
              titulo="Sin resultados"
              descripcion="Farmacia no tiene productos con ese nombre."
            />
          )}
          {productos && !producto && (
            <ul className={styles.lineas}>
              {productos.map((p) => (
                <li key={p.productoId}>
                  {p.nombre} · {p.presentacion}
                  <Button
                    variant="secondary"
                    aria-label={`Elegir ${p.nombre}`}
                    onClick={() => {
                      setProducto(p);
                      setLoteId(p.lotes[0]?.loteId ?? '');
                    }}
                  >
                    Elegir
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {producto && (
            <form onSubmit={agregarElInsumo} aria-label="Agregar insumo" className={styles.rejilla}>
              <p className={styles.meta}>
                {producto.nombre} · existencia en la sede {producto.existenciaSede}{' '}
                {producto.unidad}
              </p>
              {pideLote && (
                <Campo etiqueta="Lote" error={errores.loteId} obligatorio>
                  {(p) => (
                    <select {...p} value={loteId} onChange={(e) => setLoteId(e.target.value)}>
                      {producto.lotes.map((l) => (
                        <option key={l.loteId} value={l.loteId}>
                          {l.codigoLote} · vence {l.fechaVencimiento} · {l.cantidadDisponible}
                        </option>
                      ))}
                    </select>
                  )}
                </Campo>
              )}
              <Campo etiqueta="Cantidad del insumo" error={errores.cantidad} obligatorio>
                {(p) => (
                  <input
                    {...p}
                    inputMode="decimal"
                    value={cantidad}
                    onChange={(e) => setCantidad(e.target.value)}
                  />
                )}
              </Campo>
              {esVacuna && (
                <>
                  <Campo
                    etiqueta="Dosis"
                    error={errores.dosisCodigo}
                    ayuda="Código de la dosis del esquema de la especie."
                    obligatorio
                  >
                    {(p) => (
                      <input
                        {...p}
                        value={dosisCodigo}
                        onChange={(e) => setDosisCodigo(e.target.value)}
                      />
                    )}
                  </Campo>
                  <Campo
                    etiqueta="Próxima dosis"
                    error={errores.proximaDosisFecha}
                    ayuda="Opcional: si queda vacía se calcula con el esquema."
                  >
                    {(p) => (
                      <input
                        {...p}
                        type="date"
                        value={proximaDosis}
                        onChange={(e) => setProximaDosis(e.target.value)}
                      />
                    )}
                  </Campo>
                </>
              )}
              <Button
                type="submit"
                disabled={
                  ocupado || (pideLote && loteId === '') || (esVacuna && dosisCodigo.trim() === '')
                }
              >
                Agregar insumo
              </Button>
            </form>
          )}
        </>
      )}
    </>
  );
}
