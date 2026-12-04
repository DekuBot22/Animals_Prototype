// Feature M4-002
// Ventana «Historial de precios»: cada cambio de precio o de categoría de impuesto (el más reciente
// primero; la última fila es el alta). Lo ya dispensado conserva el precio de su momento.
import { useEffect, useState } from 'react';
import { mensajeDe } from '../../api/http';
import { historialDePrecios, type CambioDePrecioApi, type ProductoApi } from '../../api/productos';
import { Button } from '../../components/ui/Button';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { formatearImporte } from '../../lib/importes';
import { ETIQUETA_IMPUESTO } from './productos-etiquetas';

interface Props {
  producto: ProductoApi;
  zonaHoraria?: string | null;
  onCerrar(): void;
}

export function HistorialDePreciosModal({ producto, zonaHoraria, onCerrar }: Props) {
  const [cambios, setCambios] = useState<CambioDePrecioApi[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    setError(null);
    historialDePrecios(producto.productoId)
      .then(({ items }) => vivo && setCambios(items))
      .catch((causa) => vivo && setError(mensajeDe(causa)));
    return () => {
      vivo = false;
    };
  }, [producto.productoId, intento]);

  return (
    <Modal
      titulo={`Historial de precios de ${producto.nombre}`}
      descripcion="Cada cambio de precio o de categoría de impuesto queda registrado. Lo ya dispensado conserva el precio de su momento."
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
      ) : !cambios ? (
        <Cargando texto="Cargando historial…" />
      ) : cambios.length === 0 ? (
        <Vacio
          titulo="Sin cambios registrados"
          descripcion="Este producto todavía no tiene historial."
        />
      ) : (
        <div className={tabla.envoltura}>
          <table className={tabla.tabla} aria-label="Historial de precios">
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">Precio anterior</th>
                <th scope="col">Precio nuevo</th>
                <th scope="col">Impuesto anterior</th>
                <th scope="col">Impuesto nuevo</th>
              </tr>
            </thead>
            <tbody>
              {cambios.map((c) => (
                <tr key={c.cambioId}>
                  <td>{formatearFechaHora(c.cambiadoEn, zonaHoraria)}</td>
                  <td>{c.precioAnterior === null ? 'Alta' : formatearImporte(c.precioAnterior)}</td>
                  <td>{formatearImporte(c.precioNuevo)}</td>
                  <td>
                    {c.categoriaImpuestoAnterior
                      ? ETIQUETA_IMPUESTO[c.categoriaImpuestoAnterior]
                      : '—'}
                  </td>
                  <td>{ETIQUETA_IMPUESTO[c.categoriaImpuestoNueva]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
