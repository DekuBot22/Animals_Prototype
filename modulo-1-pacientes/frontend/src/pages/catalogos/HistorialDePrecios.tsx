// Feature M1-002
// Ventana con el historial de cambios de precio de un servicio (FR-003): valor anterior y nuevo,
// quién y cuándo, en la zona horaria de la clínica.
import { useEffect, useState } from 'react';
import {
  TAMANOS,
  historialDePrecios,
  type HistorialPrecioApi,
  type PreciosPorTamano,
  type ServicioApi,
} from '../../api/servicios';
import { mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { formatearPesos } from '../../lib/importes';
import { ETIQUETA_TAMANO } from './etiquetasDeServicios';

/** «Grande: $ 70.000 → $ 75.000», solo de los tamaños cuyo precio cambió. */
export function describirCambioPorTamano(
  anterior: PreciosPorTamano,
  nuevo: PreciosPorTamano,
): string[] {
  const cambios: string[] = [];
  for (const tamano of TAMANOS) {
    const a = anterior[tamano];
    const n = nuevo[tamano];
    if (a === n) continue;
    const texto = (v: string | undefined) => (v === undefined ? 'precio base' : formatearPesos(v));
    cambios.push(`${ETIQUETA_TAMANO[tamano]}: ${texto(a)} → ${texto(n)}`);
  }
  return cambios;
}

export function HistorialDePrecios({
  servicio,
  onCerrar,
}: {
  servicio: ServicioApi;
  onCerrar(): void;
}) {
  const { sesion } = useAuth();
  const [items, setItems] = useState<HistorialPrecioApi[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    setError(null);
    setItems(null);
    historialDePrecios(servicio.servicioId).then(
      (r) => vigente && setItems(r.items),
      (causa) => vigente && setError(mensajeDe(causa)),
    );
    return () => {
      vigente = false;
    };
  }, [servicio.servicioId, intento]);

  return (
    <Modal
      titulo={`Historial de precios de ${servicio.nombre}`}
      descripcion="Del cambio más reciente al más antiguo. Un cambio de precio no modifica las atenciones ya finalizadas."
      ancho="ancho"
      onCerrar={onCerrar}
      acciones={
        <Button variant="secondary" onClick={onCerrar}>
          Cerrar
        </Button>
      }
    >
      {error ? (
        <ErrorDeCarga mensaje={error} onReintentar={() => setIntento((n) => n + 1)} />
      ) : !items ? (
        <Cargando texto="Cargando historial…" />
      ) : items.length === 0 ? (
        <Vacio titulo="Este servicio todavía no tiene cambios de precio" />
      ) : (
        <div className={tabla.envoltura}>
          <table className={tabla.tabla} aria-label="Historial de precios">
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">Quién</th>
                <th scope="col">Precio base</th>
                <th scope="col">Precios por tamaño</th>
              </tr>
            </thead>
            <tbody>
              {items.map((e) => {
                const porTamano = describirCambioPorTamano(
                  e.preciosPorTamanoAnterior,
                  e.preciosPorTamanoNuevo,
                );
                return (
                  <tr key={e.historialId}>
                    <td>
                      {e.cambiadoEn ? formatearFechaHora(e.cambiadoEn, sesion?.zonaHoraria) : '—'}
                    </td>
                    <td>{e.cambiadoPorNombre}</td>
                    <td>
                      {e.precioAnterior === e.precioNuevo
                        ? 'Sin cambios'
                        : `${formatearPesos(e.precioAnterior)} → ${formatearPesos(e.precioNuevo)}`}
                    </td>
                    <td>
                      {porTamano.length === 0 ? (
                        'Sin cambios'
                      ) : (
                        <ul style={{ margin: 0, paddingLeft: 16 }}>
                          {porTamano.map((c) => (
                            <li key={c}>{c}</li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
