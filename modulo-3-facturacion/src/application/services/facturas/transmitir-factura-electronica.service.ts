// Feature M3-013
import { DatosInvalidosError } from '../../../domain/errors/error-dominio';
import { FacturaNoEncontradaError } from '../../../domain/errors/factura-no-encontrada.error';
import { TransmisionNoPermitidaError } from '../../../domain/errors/transmision-no-permitida.error';
import {
  ESTADOS_TRANSMISION,
  Transmision,
  type FiltroTransmisiones,
  type Reclamada,
} from '../../../domain/model/facturas/transmision';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import { limiteFecha } from '../../../domain/model/shared/limite-fecha';
import { crearPagina, normalizarPaginacion } from '../../../domain/model/shared/paginacion';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import type {
  ConsultaTransmisiones,
  DetalleTransmision,
  TransmitirFacturaElectronicaUseCase,
} from '../../../domain/ports/in/facturas/transmitir-factura-electronica.use-case';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import {
  FallaComunicacion,
  type CorreoFactura,
  type ProveedorFacturaElectronica,
} from '../../../domain/ports/out/facturas/proveedor-factura-electronica.port';
import type { TransmisionDocumentoRepositoryPort } from '../../../domain/ports/out/facturas/transmision-documento.repository.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';

export class TransmitirFacturaElectronicaService implements TransmitirFacturaElectronicaUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly acceso: TransmisionDocumentoRepositoryPort,
    private readonly transaccion: TransaccionPort,
    private readonly proveedor: ProveedorFacturaElectronica,
    private readonly correo: CorreoFactura,
    private readonly advertir: (mensaje: string) => void,
  ) {}

  async procesar() {
    const lote = await this.acceso.reclamar();
    // Iniciar todos los envíos dentro del plazo del reclamo, incluso si el proveedor tarda.
    const resultados = await Promise.allSettled(lote.map((fila) => this.procesarUna(fila)));
    for (const resultado of resultados) if (resultado.status === 'rejected') throw resultado.reason;
  }
  private async procesarUna(fila: Reclamada) {
    const resultado = await this.enviar(fila);
    const guardada = await this.transaccion.ejecutar((tx) =>
      this.acceso.guardar(fila, resultado, tx),
    );
    const destino = fila.contenido.adquiriente.email;
    if (guardada && resultado.estado === 'ACEPTADA' && destino) {
      try {
        await this.correo.enviar(destino, fila.contenido);
      } catch {
        this.advertir('No se pudo enviar el correo de la transmisión ' + fila.transmisionId + '.');
      }
    }
  }
  private async enviar({ contenido, intentos, transmisionId }: Reclamada) {
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    try {
      const limite = new Promise<never>((_, rechazar) => {
        temporizador = setTimeout(() => rechazar(new FallaComunicacion()), 10000);
      });
      const respuesta = await Promise.race([this.proveedor.enviar(contenido), limite]);
      return Transmision.respondida(intentos, respuesta);
    } catch (error) {
      if (error instanceof FallaComunicacion)
        return Transmision.sinConexion(intentos, error.message);
      // Cualquier otro error del proveedor cuenta como envío fallido: si se relanzara, la fila no
      // se guardaría y volvería cada 5 minutos con los mismos intentos, sin llegar a FALLIDA.
      // El aviso lleva solo el id de la transmisión, sin datos del adquiriente.
      this.advertir('Error inesperado del proveedor en la transmisión ' + transmisionId + '.');
      return Transmision.sinConexion(intentos, 'Error del proveedor.');
    } finally {
      clearTimeout(temporizador);
    }
  }
  async consultar(id: string): Promise<DetalleTransmision> {
    if (!PATRON_UUID.test(id)) throw new FacturaNoEncontradaError();
    const fila = await this.acceso.consultar(this.contexto.clinicaId(), id.toLowerCase());
    if (!fila) throw new FacturaNoEncontradaError();
    if (fila === 'NO_APLICA')
      return { estado: 'NO_APLICA', cufe: null, intentos: 0, proximoIntentoEn: null, mensajes: [] };
    return {
      ...fila,
      proximoIntentoEn: fila.proximoIntentoEn
        ? fechaConOffset(fila.proximoIntentoEn, this.contexto.obtener().zonaHoraria)
        : null,
    };
  }
  async reintentar(id: string) {
    if (!PATRON_UUID.test(id)) throw new TransmisionNoPermitidaError();
    const clinicaId = this.contexto.clinicaId();
    const permitido = await this.transaccion.ejecutar((tx) =>
      this.acceso.reintentar(clinicaId, id.toLowerCase(), tx),
    );
    if (!permitido) throw new TransmisionNoPermitidaError();
  }
  async listar(consulta: ConsultaTransmisiones) {
    const zona = this.contexto.obtener().zonaHoraria;
    const pagina = normalizarPaginacion(consulta);
    const filtro: FiltroTransmisiones = {};
    if (consulta.estado !== undefined) {
      filtro.estado = ESTADOS_TRANSMISION.find((e) => e === consulta.estado);
      if (!filtro.estado)
        throw new DatosInvalidosError([
          { campo: 'estado', problema: 'Seleccione un estado de transmisión válido.' },
        ]);
    }
    for (const campo of ['desde', 'hasta'] as const) {
      const valor = consulta[campo];
      if (valor === undefined) continue;
      const limite = limiteFecha(valor, campo, zona);
      if (!limite)
        throw new DatosInvalidosError([
          { campo, problema: 'Ingrese una fecha con el formato AAAA-MM-DD.' },
        ]);
      filtro[campo === 'desde' ? 'desde' : 'hastaExclusivo'] = limite;
    }
    const { items, total } = await this.acceso.listar(this.contexto.clinicaId(), filtro, pagina);
    return crearPagina(
      items.map((f) => ({
        ...f,
        creadaEn: fechaConOffset(f.creadaEn, zona),
        aceptadaEn: f.aceptadaEn ? fechaConOffset(f.aceptadaEn, zona) : null,
        proximoIntentoEn: f.proximoIntentoEn ? fechaConOffset(f.proximoIntentoEn, zona) : null,
      })),
      total,
      pagina,
    );
  }
}
