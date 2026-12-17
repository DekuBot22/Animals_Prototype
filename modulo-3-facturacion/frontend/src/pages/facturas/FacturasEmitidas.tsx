// Feature M3-010
// Feature M3-014
import { useState, type FormEvent } from 'react';
import { listarFacturas, type FiltroFacturas } from '../../api/facturas';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Paginacion } from '../../components/ui/Paginacion';
import { Pill } from '../../components/ui/Pill';
import styles from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { formatearImporte } from '../../lib/importes';
import { usarCarga } from './usarCarga';

const ESTADOS = { EMITIDA: 'Emitida', ANULADA: 'Anulada' };
const ESTADOS_PAGO = { PENDIENTE: 'Pendiente', PARCIAL: 'Parcial', PAGADA: 'Pagada' };

export function FacturasEmitidas({ onAbrir }: { onAbrir(facturaId: string): void }) {
  const { sesion } = useAuth();
  const [borrador, setBorrador] = useState<FiltroFacturas>({});
  const [filtro, setFiltro] = useState<FiltroFacturas>({});
  const [pagina, setPagina] = useState(1);
  const { datos, error, recargar } = usarCarga(
    () => listarFacturas({ ...filtro, pagina }),
    [filtro, pagina],
  );
  const cambiar = (campo: keyof FiltroFacturas) => (valor: string) =>
    setBorrador((actual) => ({ ...actual, [campo]: valor }));

  function buscar(evento: FormEvent) {
    evento.preventDefault();
    setPagina(1);
    setFiltro(borrador);
  }

  return (
    <div className={styles.pagina}>
      <form onSubmit={buscar} className={styles.filtros} role="search">
        <Campo etiqueta="Número o adquiriente">
          {(props) => (
            <input
              {...props}
              className="control"
              maxLength={100}
              value={borrador.q ?? ''}
              onChange={(e) => cambiar('q')(e.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Desde">
          {(props) => (
            <input
              {...props}
              className="control"
              type="date"
              value={borrador.desde ?? ''}
              onChange={(e) => cambiar('desde')(e.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Hasta">
          {(props) => (
            <input
              {...props}
              className="control"
              type="date"
              value={borrador.hasta ?? ''}
              onChange={(e) => cambiar('hasta')(e.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Estado">
          {(props) => (
            <select
              {...props}
              className="control"
              value={borrador.estado ?? ''}
              onChange={(e) => cambiar('estado')(e.target.value)}
            >
              <option value="">Todos</option>
              {Object.entries(ESTADOS).map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Estado de pago">
          {(props) => (
            <select
              {...props}
              className="control"
              value={borrador.estadoPago ?? ''}
              onChange={(e) => cambiar('estadoPago')(e.target.value)}
            >
              <option value="">Todos</option>
              {Object.entries(ESTADOS_PAGO).map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Button type="submit">Buscar facturas</Button>
      </form>
      {error ? (
        <ErrorDeCarga mensaje={error} onReintentar={recargar} />
      ) : !datos ? (
        <Cargando />
      ) : datos.items.length === 0 ? (
        <Vacio titulo="No hay facturas con esos filtros" />
      ) : (
        <>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Facturas emitidas">
              <thead>
                <tr>
                  <th>Número</th>
                  <th>Emitida</th>
                  <th>Adquiriente</th>
                  <th>Total</th>
                  <th>Saldo</th>
                  <th>Estado</th>
                  <th>Estado de pago</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((f) => (
                  <tr key={f.facturaId}>
                    <td>{f.numero}</td>
                    <td>{formatearFechaHora(f.emitidaEn, sesion?.zonaHoraria)}</td>
                    <td>
                      {f.adquirienteNombre}
                      <span className={tabla.secundario}> · {f.adquirienteNumeroDocumento}</span>
                    </td>
                    <td>{formatearImporte(f.total)}</td>
                    <td>{formatearImporte(f.saldo)}</td>
                    <td>{ESTADOS[f.estado as keyof typeof ESTADOS] ?? f.estado}</td>
                    <td>
                      {f.estado === 'ANULADA' ? (
                        <Pill label={ESTADOS.ANULADA} />
                      ) : (
                        <Pill
                          label={
                            ESTADOS_PAGO[f.estadoPago as keyof typeof ESTADOS_PAGO] ?? f.estadoPago
                          }
                          variant={f.estadoPago === 'PAGADA' ? 'success' : 'neutral'}
                        />
                      )}
                    </td>
                    <td>
                      <Button
                        variant="secondary"
                        aria-label={'Abrir la factura ' + f.numero}
                        onClick={() => onAbrir(f.facturaId)}
                      >
                        Abrir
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
        </>
      )}
    </div>
  );
}
