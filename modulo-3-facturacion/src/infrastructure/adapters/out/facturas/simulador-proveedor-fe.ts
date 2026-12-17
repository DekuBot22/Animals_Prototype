// Feature M3-013
import type {
  ContenidoDocumento,
  RespuestaProveedor,
} from '../../../../domain/model/facturas/transmision';
import {
  FallaComunicacion,
  type ProveedorFacturaElectronica,
} from '../../../../domain/ports/out/facturas/proveedor-factura-electronica.port';
export class SimuladorProveedorFe implements ProveedorFacturaElectronica {
  constructor(
    private readonly rechazo = '000',
    private readonly desconexion = '999',
  ) {}
  async enviar({ adquiriente }: ContenidoDocumento): Promise<RespuestaProveedor> {
    if (adquiriente.numeroDocumento.endsWith(this.rechazo))
      return { resultado: 'RECHAZADA', mensajes: ['Documento del adquiriente no válido'] };
    if (adquiriente.numeroDocumento.endsWith(this.desconexion)) throw new FallaComunicacion();
    return { resultado: 'ACEPTADA', mensajes: ['Documento aceptado'] };
  }
}
