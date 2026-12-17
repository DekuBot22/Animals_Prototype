// Feature M3-010
// Feature M3-012
// Feature M3-013
// Feature M3-014
import Decimal from 'decimal.js';
import { Link } from 'react-router-dom';
import boton from '../../components/ui/Button.module.css';
import { obtenerFactura, type FacturaDetalle } from '../../api/facturas';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Cargando, ErrorDeCarga } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { formatearCantidad, formatearImporte } from '../../lib/importes';
import impresion from './FacturaImpresion.module.css';
import { ETIQUETA_ESTADO_DIAN } from './estadosTransmision';
import { TransmitirFacturaElectronica } from './TransmitirFacturaElectronica';
import { usarCarga } from './usarCarga';

const ESTADO_PAGO: Record<string, string> = {
  PENDIENTE: 'Pendiente de pago',
  PARCIAL: 'Pago parcial',
  PAGADA: 'Pagada',
};

function Hoja({ factura, zona }: { factura: FacturaDetalle; zona: string }) {
  const { emisor, adquiriente } = factura;
  return (
    <article className={impresion.hoja} aria-label={'Factura ' + factura.numero}>
      <div className={impresion.encabezado}>
        <div>
          <p className={impresion.numero}>{emisor.razonSocial}</p>
          <p>
            NIT {emisor.nit}-{emisor.digitoVerificacion}
          </p>
          <p>
            {emisor.direccion}, {emisor.ciudad}
          </p>
          <p>
            {emisor.telefono} · {emisor.email}
          </p>
        </div>
        <div className={impresion.derecha}>
          <p className={impresion.numero}>Factura {factura.numero}</p>
          <p>Emitida: {formatearFechaHora(factura.emitidaEn, zona)}</p>
          {factura.cufe !== null && (
            <p style={{ overflowWrap: 'anywhere' }}>CUFE: {factura.cufe}</p>
          )}
          <p>Estado DIAN: {ETIQUETA_ESTADO_DIAN[factura.estadoDian] ?? factura.estadoDian}</p>
          {factura.estado === 'ANULADA' ? (
            <>
              <p>
                <strong>Estado: Anulada</strong>
              </p>
              {factura.notaCredito && <p>Nota crédito {factura.notaCredito.numero}</p>}
            </>
          ) : (
            <p>Estado de pago: {ESTADO_PAGO[factura.estadoPago] ?? factura.estadoPago}</p>
          )}
          {factura.reemplazaA && <p>Reemplaza la factura anulada {factura.reemplazaA.numero}</p>}
        </div>
      </div>
      <div className={impresion.partes}>
        <div>
          <p>
            <strong>Adquiriente</strong>
          </p>
          <p>{adquiriente.nombre}</p>
          <p>
            {adquiriente.tipoDocumento} {adquiriente.numeroDocumento}
          </p>
          {adquiriente.email && <p>{adquiriente.email}</p>}
          {(adquiriente.direccion || adquiriente.ciudad) && (
            <p>{[adquiriente.direccion, adquiriente.ciudad].filter(Boolean).join(', ')}</p>
          )}
        </div>
      </div>
      <div className={tabla.envoltura}>
        <table className={tabla.tabla} aria-label="Líneas de la factura">
          <thead>
            <tr>
              <th>Descripción</th>
              <th>Cantidad</th>
              <th>Precio</th>
              <th>Recargo</th>
              <th>Base</th>
              <th>Impuesto</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {factura.lineas.map((linea) => (
              <tr key={linea.cargoId}>
                <td>{linea.descripcion}</td>
                <td>{formatearCantidad(linea.cantidad)}</td>
                <td>{formatearImporte(linea.precioUnitario)}</td>
                <td>
                  {linea.recargoValor
                    ? `${formatearImporte(linea.recargoValor)} (${linea.recargoTipo === 'NOCTURNO' ? 'nocturno' : 'festivo'})`
                    : '—'}
                </td>
                <td>{formatearImporte(linea.baseGravable)}</td>
                <td>
                  {formatearImporte(linea.valorImpuesto)} (
                  {formatearCantidad(linea.porcentajeImpuesto)} %)
                </td>
                <td>{formatearImporte(linea.totalLinea)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={impresion.totales}>
        <div>
          <span>Subtotal</span>
          <span>{formatearImporte(factura.subtotal)}</span>
        </div>
        <div>
          <span>Recargos</span>
          <span>{formatearImporte(factura.totalRecargos)}</span>
        </div>
        <div>
          <span>Impuestos</span>
          <span>{formatearImporte(factura.totalImpuestos)}</span>
        </div>
        <div className={impresion.total}>
          <span>Total</span>
          <span>{formatearImporte(factura.total)}</span>
        </div>
        <div>
          <span>Saldo</span>
          <span>{formatearImporte(factura.saldo)}</span>
        </div>
      </div>
    </article>
  );
}

export function VistaFactura({
  facturaId,
  aviso,
  onVolver,
}: {
  facturaId: string;
  aviso?: string;
  onVolver(): void;
}) {
  const { sesion } = useAuth();
  const { datos, error, recargar } = usarCarga(() => obtenerFactura(facturaId), [facturaId]);
  return (
    <div className={styles.pagina}>
      <div className={`${styles.cabecera} no-imprimir`}>
        <h2 className={styles.subtitulo}>Factura</h2>
        <div className={tabla.acciones}>
          <Button variant="secondary" onClick={onVolver}>
            Volver
          </Button>
          {sesion?.roles.includes('CAJERO') &&
            datos?.estado === 'EMITIDA' &&
            new Decimal(datos.saldo).gt('0') && (
              <Link
                className={boton.button + ' ' + boton.primary}
                to={'/caja/facturas/' + datos.facturaId + '/pago'}
              >
                Cobrar
              </Link>
            )}
          {sesion?.roles.includes('ADMIN_CLINICA') && datos?.estado === 'EMITIDA' && (
            <Link
              className={boton.button + ' ' + boton.secondary}
              to={'/caja/facturas/' + datos.facturaId + '/anular'}
            >
              Anular
            </Link>
          )}
          <Button disabled={!datos} onClick={() => window.print()}>
            Imprimir
          </Button>
        </div>
      </div>
      {aviso && (
        <div className="no-imprimir">
          <Notice variant="success" title={aviso} />
        </div>
      )}
      {error ? (
        <ErrorDeCarga mensaje={error} onReintentar={recargar} />
      ) : !datos ? (
        <Cargando />
      ) : (
        <>
          <Hoja factura={datos} zona={sesion?.zonaHoraria ?? ''} />
          <div className="no-imprimir">
            <TransmitirFacturaElectronica
              facturaId={datos.facturaId}
              estadoDian={datos.estadoDian}
            />
          </div>
        </>
      )}
    </div>
  );
}
