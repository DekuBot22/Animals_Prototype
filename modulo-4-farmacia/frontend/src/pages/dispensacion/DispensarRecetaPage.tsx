// Feature M4-009
// Pantalla «Recetas por dispensar» (/farmacia/recetas): el auxiliar de farmacia ve las recetas «Pendiente»
// y «Parcial» que no han vencido, abre una, ve lo pendiente de cada ítem con los lotes que se sugieren
// (vence primero, sale primero) y registra la entrega. Los ítems «se compra afuera» no se entregan. Si el
// lote no alcanza se entrega igual, con una advertencia. Se vuelve a cargar sola al cambiar la sede activa;
// ante un conflicto (otra entrega se adelantó) recarga la receta y muestra el mensaje del servidor. Las
// fechas se muestran en la zona horaria de la clínica de la sesión.
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  detalleDeReceta,
  dispensarReceta,
  listarRecetasPorDispensar,
  type EntregaRegistradaApi,
  type ItemDeRecetaApi,
  type LineaDeEntrega,
  type Pagina,
  type RecetaDetalleApi,
  type RecetaPendienteApi,
} from '../../api/dispensacion';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import { Paginacion } from '../../components/ui/Paginacion';
import pantalla from '../../components/ui/Pantalla.module.css';
import { Pill } from '../../components/ui/Pill';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFecha, formatearFechaHora } from '../../lib/fechas';
import styles from './DispensarReceta.module.css';

const TAMANO_PAGINA = 20;
/** Códigos de conflicto: otra entrega o un cambio de lotes se adelantó; se vuelve a leer la receta. */
const CODIGOS_DE_RECARGA = [
  'VERSION_EN_CONFLICTO',
  'CANTIDAD_EXCEDE_PENDIENTE',
  'RECETA_COMPLETA',
  'LOTE_NO_VALIDO',
];

const ETIQUETA_ESTADO: Record<string, string> = {
  PENDIENTE: 'Pendiente',
  PARCIAL: 'Parcial',
  DISPENSADA: 'Dispensada',
};

const fechaCorta = (ymd: string) => formatearFecha(`${ymd}T12:00:00Z`, 'UTC');
const PATRON_CANTIDAD = /^\d+(\.\d{1,2})?$/;
/** Centésimas de un texto decimal ya validado (sin pasar por números de coma flotante). */
function centesimas(texto: string): number {
  const [entero, decimales = ''] = texto.split('.');
  return Number(entero) * 100 + Number(decimales.padEnd(2, '0'));
}
const clave = (itemId: string, loteId: string | null) => `${itemId}|${loteId ?? ''}`;

const textoDeAdvertencia = (codigo: string) =>
  codigo === 'EXISTENCIA_INSUFICIENTE'
    ? 'El sistema tenía menos de lo que se entregó: el lote quedó con existencia negativa. Ajuste el inventario cuando pueda.'
    : codigo;

export function DispensarRecetaPage() {
  const { sesion } = useAuth();
  const sedeId = useSedeActiva();
  const zona = sesion?.zonaHoraria;
  const [datos, setDatos] = useState<Pagina<RecetaPendienteApi> | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [filtroTexto, setFiltroTexto] = useState('');
  const [estado, setEstado] = useState<'' | 'PENDIENTE' | 'PARCIAL'>('');
  const [pagina, setPagina] = useState(1);
  const [abierta, setAbierta] = useState<{ recetaId: string; sedeId: string | null } | null>(null);
  const [aviso, setAviso] = useState<{ entrega: EntregaRegistradaApi; codigo: string } | null>(
    null,
  );
  const ultima = useRef(0);

  // Al cambiar la sede: primera página, sin datos de la anterior y sin receta abierta.
  useEffect(() => {
    setPagina(1);
    setDatos(null);
    setErrorCarga(null);
    setAviso(null);
    setAbierta(null);
  }, [sedeId]);

  const cargar = useCallback(async () => {
    if (!sedeId) return;
    const numero = ++ultima.current;
    setErrorCarga(null);
    try {
      const respuesta = await listarRecetasPorDispensar({
        q: filtroTexto,
        estado,
        pagina,
        tamanoPagina: TAMANO_PAGINA,
      });
      if (numero === ultima.current) setDatos(respuesta);
    } catch (causa) {
      if (numero === ultima.current) setErrorCarga(mensajeDe(causa));
    }
  }, [sedeId, filtroTexto, estado, pagina]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  function buscar(evento: FormEvent) {
    evento.preventDefault();
    setPagina(1);
    setFiltroTexto(texto.trim());
  }

  const abiertaAhora = abierta && abierta.sedeId === sedeId ? abierta.recetaId : null;
  const hayFiltros = filtroTexto !== '' || estado !== '';

  async function entregada(entrega: EntregaRegistradaApi, codigo: string) {
    setAviso({ entrega, codigo });
    if (entrega.estadoReceta === 'DISPENSADA') setAbierta(null);
    await cargar();
  }

  if (!sedeId) {
    return (
      <div className={pantalla.pagina}>
        <h1 className={pantalla.titulo}>Recetas por dispensar</h1>
        <Notice
          variant="warning"
          title="Elija una sede"
          description="Seleccione la sede activa en la barra para ver y dispensar recetas."
        />
      </div>
    );
  }

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <div>
          <h1 className={pantalla.titulo}>Recetas por dispensar</h1>
          <p className={tabla.secundario}>
            Recetas pendientes o parciales que no han vencido. Se entrega de los lotes que vencen
            primero y nunca de un lote vencido.
          </p>
        </div>
      </div>

      <form
        className={pantalla.filtros}
        onSubmit={buscar}
        role="search"
        aria-label="Filtros de recetas"
      >
        <Campo etiqueta="Buscar" ayuda="Código de la receta, mascota o documento del tutor">
          {(props) => (
            <input
              {...props}
              className="control"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Estado">
          {(props) => (
            <select
              {...props}
              className="control"
              value={estado}
              onChange={(e) => {
                setPagina(1);
                setEstado(e.target.value as '' | 'PENDIENTE' | 'PARCIAL');
              }}
            >
              <option value="">Todos</option>
              <option value="PENDIENTE">Pendiente</option>
              <option value="PARCIAL">Parcial</option>
            </select>
          )}
        </Campo>
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>

      {aviso && (
        <Notice
          variant={aviso.entrega.advertencias.length > 0 ? 'warning' : 'success'}
          title={`Entrega registrada en la receta ${aviso.codigo}: ${ETIQUETA_ESTADO[aviso.entrega.estadoReceta]}`}
        >
          {aviso.entrega.advertencias.length > 0 && (
            <ul>
              {[...new Set(aviso.entrega.advertencias.map((a) => a.codigo))].map((codigo) => (
                <li key={codigo}>{textoDeAdvertencia(codigo)}</li>
              ))}
            </ul>
          )}
        </Notice>
      )}

      {errorCarga ? (
        <ErrorDeCarga mensaje={errorCarga} onReintentar={() => void cargar()} />
      ) : !datos ? (
        <Cargando texto="Cargando recetas…" />
      ) : datos.total === 0 ? (
        hayFiltros ? (
          <Vacio titulo="Ninguna receta coincide" descripcion="Pruebe con otros filtros." />
        ) : (
          <Vacio
            titulo="No hay recetas por dispensar"
            descripcion="Cuando un veterinario emita una receta, aparecerá aquí."
          />
        )
      ) : (
        <Card>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Recetas por dispensar">
              <thead>
                <tr>
                  <th scope="col">Receta</th>
                  <th scope="col">Mascota y tutor</th>
                  <th scope="col">Emitida</th>
                  <th scope="col">Vence</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Ítems</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((r) => (
                  <tr key={r.recetaId}>
                    <td>{r.codigo}</td>
                    <td>
                      {r.mascotaNombre}
                      <div className={tabla.secundario}>
                        {r.tutorNombre} · {r.tutorTipoDocumento} {r.tutorNumeroDocumento}
                      </div>
                    </td>
                    <td>{formatearFechaHora(r.emitidaEn, zona)}</td>
                    <td>{fechaCorta(r.venceEn)}</td>
                    <td>
                      <Pill
                        label={ETIQUETA_ESTADO[r.estado]}
                        variant={r.estado === 'PARCIAL' ? 'warning' : 'info'}
                      />
                    </td>
                    <td>
                      {r.itemsPorDispensar} por dispensar
                      {r.itemsCompraAfuera > 0 && (
                        <div className={tabla.secundario}>
                          {r.itemsCompraAfuera} se compra afuera
                        </div>
                      )}
                    </td>
                    <td>
                      <Button
                        variant="secondary"
                        aria-label={`Dispensar receta ${r.codigo}`}
                        onClick={() => {
                          setAviso(null);
                          setAbierta({ recetaId: r.recetaId, sedeId });
                        }}
                      >
                        Dispensar
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion
            pagina={datos.pagina}
            tamanoPagina={datos.tamanoPagina}
            total={datos.total}
            onCambiar={setPagina}
          />
        </Card>
      )}

      {abiertaAhora && (
        <DetalleDeReceta
          key={`${sedeId}:${abiertaAhora}`}
          recetaId={abiertaAhora}
          zona={zona}
          onCerrar={() => setAbierta(null)}
          onEntregada={entregada}
        />
      )}
    </div>
  );
}

interface DetalleProps {
  recetaId: string;
  zona: string | undefined;
  onCerrar(): void;
  onEntregada(entrega: EntregaRegistradaApi, codigo: string): Promise<void>;
}

function DetalleDeReceta({ recetaId, zona, onCerrar, onEntregada }: DetalleProps) {
  const [detalle, setDetalle] = useState<RecetaDetalleApi | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [cantidades, setCantidades] = useState<Record<string, string>>({});
  const [errorEntrega, setErrorEntrega] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const cargar = useCallback(async () => {
    setErrorCarga(null);
    try {
      const d = await detalleDeReceta(recetaId);
      setDetalle(d);
      // Se propone lo sugerido (FEFO); sin lote, todo lo pendiente.
      const propuesta: Record<string, string> = {};
      for (const item of d.items) {
        if (!item.dispensable || centesimas(item.pendiente) === 0) continue;
        if (item.manejaLote === false) propuesta[clave(item.itemId, null)] = item.pendiente;
        else
          for (const l of item.lotesSugeridos) propuesta[clave(item.itemId, l.loteId)] = l.cantidad;
      }
      setCantidades(propuesta);
    } catch (causa) {
      setErrorCarga(mensajeDe(causa));
    }
  }, [recetaId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (errorCarga) {
    return (
      <Card>
        <ErrorDeCarga mensaje={errorCarga} onReintentar={() => void cargar()} />
        <Button variant="secondary" onClick={onCerrar}>
          Cerrar
        </Button>
      </Card>
    );
  }
  if (!detalle) return <Cargando texto="Cargando la receta…" />;

  const { receta, items } = detalle;

  function lineasPedidas(): { lineas: LineaDeEntrega[]; problema: string | null } {
    const lineas: LineaDeEntrega[] = [];
    const porItem = new Map<string, number>();
    for (const item of items) {
      if (!item.dispensable) continue;
      const claves =
        item.manejaLote === false
          ? [clave(item.itemId, null)]
          : Object.keys(cantidades).filter((k) => k.startsWith(`${item.itemId}|`));
      for (const k of claves) {
        const valor = (cantidades[k] ?? '').trim();
        if (valor === '' || (PATRON_CANTIDAD.test(valor) && centesimas(valor) === 0)) continue;
        if (!PATRON_CANTIDAD.test(valor)) {
          return {
            lineas: [],
            problema: `La cantidad de «${item.descripcion}» debe ser mayor que 0 con máximo 2 decimales.`,
          };
        }
        const loteId = k.split('|')[1];
        lineas.push({ itemId: item.itemId, ...(loteId ? { loteId } : {}), cantidad: valor });
        porItem.set(item.itemId, (porItem.get(item.itemId) ?? 0) + centesimas(valor));
      }
    }
    for (const item of items) {
      if ((porItem.get(item.itemId) ?? 0) > centesimas(item.pendiente)) {
        return {
          lineas: [],
          problema: `Lo que entrega de «${item.descripcion}» supera lo pendiente (${item.pendiente}).`,
        };
      }
    }
    if (lineas.length === 0)
      return { lineas, problema: 'Indique al menos una cantidad a entregar.' };
    return { lineas, problema: null };
  }

  async function entregar() {
    const { lineas, problema } = lineasPedidas();
    if (problema) {
      setErrorEntrega(problema);
      return;
    }
    setEnviando(true);
    setErrorEntrega(null);
    try {
      const entrega = await dispensarReceta(recetaId, lineas);
      await onEntregada(entrega, receta.codigo);
      if (entrega.estadoReceta !== 'DISPENSADA') await cargar();
    } catch (causa) {
      setErrorEntrega(mensajeDe(causa));
      if (causa instanceof ErrorApi && CODIGOS_DE_RECARGA.includes(causa.codigoError)) {
        await cargar();
      }
    } finally {
      setEnviando(false);
    }
  }

  const campoDe = (item: ItemDeRecetaApi, loteId: string | null, etiqueta: string) => (
    <input
      className={`control ${styles.entrada}`}
      inputMode="decimal"
      aria-label={etiqueta}
      value={cantidades[clave(item.itemId, loteId)] ?? ''}
      onChange={(e) =>
        setCantidades({ ...cantidades, [clave(item.itemId, loteId)]: e.target.value })
      }
    />
  );

  return (
    <Card>
      <section className={styles.panel} aria-label={`Receta ${receta.codigo}`}>
        <h2 className={pantalla.subtitulo}>Receta {receta.codigo}</h2>
        <div className={styles.datos}>
          <span>
            Mascota: {receta.mascota.nombre} · Tutor: {receta.tutor.nombre} (
            {receta.tutor.tipoDocumento} {receta.tutor.numeroDocumento})
          </span>
          <span>
            Veterinario: {receta.veterinario.nombre} · {receta.veterinario.tarjetaProfesional}
          </span>
          <span>Emitida: {formatearFechaHora(receta.emitidaEn, zona)}</span>
          <span className={receta.vencida ? styles.vencida : undefined}>
            {receta.vencida ? 'Venció' : 'Vence'}: {fechaCorta(receta.venceEn)}
          </span>
          <Pill
            label={ETIQUETA_ESTADO[receta.estado]}
            variant={receta.estado === 'PARCIAL' ? 'warning' : 'info'}
          />
        </div>

        {receta.vencida && (
          <Notice
            variant="danger"
            title="La receta venció; el veterinario debe emitir una nueva."
          />
        )}

        <div className={tabla.envoltura}>
          <table className={tabla.tabla} aria-label="Ítems de la receta">
            <thead>
              <tr>
                <th scope="col">Medicamento</th>
                <th scope="col">Recetado</th>
                <th scope="col">Entregado</th>
                <th scope="col">Pendiente</th>
                <th scope="col">Entregar ahora</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.itemId}>
                  <td>
                    {item.descripcion}
                    <div className={tabla.secundario}>{item.indicaciones}</div>
                  </td>
                  <td className={styles.numero}>
                    {item.cantidadPrescrita} {item.unidad}
                  </td>
                  <td className={styles.numero}>{item.cantidadDispensada}</td>
                  <td className={styles.numero}>{item.pendiente}</td>
                  <td>
                    {!item.dispensable ? (
                      <Pill label="Se compra afuera" variant="neutral" />
                    ) : centesimas(item.pendiente) === 0 ? (
                      <span className={tabla.secundario}>Entregado completo</span>
                    ) : item.manejaLote === false ? (
                      <div className={styles.lote}>
                        {campoDe(item, null, `Cantidad de ${item.descripcion}`)}
                        <span className={tabla.secundario}>Sin lote</span>
                      </div>
                    ) : (
                      <>
                        {item.lotesSugeridos.length === 0 && (
                          <Pill label="Sin lotes vigentes con existencia" variant="warning" />
                        )}
                        {(item.lotesSugeridos.length > 0 || item.lotesSinExistencia.length > 0) && (
                          <ul className={styles.lotes} aria-label={`Lotes de ${item.descripcion}`}>
                            {item.lotesSugeridos.map((l) => (
                              <li key={l.loteId} className={styles.lote}>
                                {campoDe(
                                  item,
                                  l.loteId,
                                  `Cantidad del lote ${l.codigoLote} de ${item.descripcion}`,
                                )}
                                <span>{l.codigoLote}</span>
                                <span className={tabla.secundario}>
                                  vence {fechaCorta(l.fechaVencimiento)} · hay {l.existencia}
                                </span>
                              </li>
                            ))}
                            {item.lotesSinExistencia.map((l) => {
                              const valor = cantidades[clave(item.itemId, l.loteId)] ?? '';
                              const entrega =
                                PATRON_CANTIDAD.test(valor.trim()) && centesimas(valor.trim()) > 0;
                              return (
                                <li key={l.loteId} className={styles.lote}>
                                  {campoDe(
                                    item,
                                    l.loteId,
                                    `Cantidad del lote ${l.codigoLote} de ${item.descripcion}`,
                                  )}
                                  <span>{l.codigoLote}</span>
                                  <span className={tabla.secundario}>
                                    vence {fechaCorta(l.fechaVencimiento)} · hay {l.existencia}
                                  </span>
                                  <span
                                    className={styles.advertencia}
                                    role={entrega ? 'status' : undefined}
                                  >
                                    {entrega
                                      ? 'Se entregará de un lote sin existencia: quedará negativo. Podrá registrar la entrega igual.'
                                      : 'Sin existencia en el sistema: si lo tiene en la mano, puede entregarlo con una advertencia.'}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                        {centesimas(item.sinCubrir) > 0 && (
                          <p className={tabla.secundario}>
                            Los lotes vigentes no cubren {item.sinCubrir}: si lo tiene en la mano,
                            entréguelo con una advertencia.
                          </p>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {errorEntrega && (
          <Notice variant="danger" title="No se registró la entrega" description={errorEntrega} />
        )}

        <div className={styles.acciones}>
          <Button disabled={enviando || receta.vencida} onClick={() => void entregar()}>
            {enviando ? 'Registrando…' : 'Registrar entrega'}
          </Button>
          <Button variant="secondary" onClick={onCerrar}>
            Cerrar
          </Button>
        </div>
      </section>
    </Card>
  );
}
