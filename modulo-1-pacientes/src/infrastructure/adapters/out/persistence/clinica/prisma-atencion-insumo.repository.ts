// Feature M1-009
// Feature M1-010
// Acceso a datos de los insumos aplicados en una atención. Todo filtra por `clinicaId`. Cantidades e
// importes viajan como texto decimal (nunca por `number`); la fecha de la próxima dosis, como
// `YYYY-MM-DD`.
import { Prisma, type PrismaClient } from '@prisma/client';
import type { CategoriaDeImpuesto } from '../../../../../domain/model/catalogos/servicio-clinico';
import { LineaInsumo } from '../../../../../domain/model/clinica/linea-servicio-insumo';
import type { AtencionInsumoRepositoryPort } from '../../../../../domain/ports/out/clinica/atencion-insumo.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaInsumo = Prisma.AtencionInsumoGetPayload<object>;

const aFecha = (ymd: string | null): Date | null =>
  ymd === null ? null : new Date(`${ymd}T00:00:00.000Z`);

export function lineaInsumoDeFila(fila: FilaInsumo): LineaInsumo {
  return new LineaInsumo({
    id: fila.id,
    clinicaId: fila.clinicaId,
    atencionId: fila.atencionId,
    productoId: fila.productoId,
    loteId: fila.loteId,
    codigoLote: fila.codigoLote,
    nombre: fila.nombre,
    categoriaProducto: fila.categoriaProducto,
    unidad: fila.unidad,
    cantidad: fila.cantidad.toFixed(2),
    facturable: fila.facturable,
    precioBase: fila.precioBase.toFixed(2),
    categoriaImpuesto: fila.categoriaImpuesto as CategoriaDeImpuesto,
    dosisCodigo: fila.dosisCodigo,
    proximaDosisFecha:
      fila.proximaDosisFecha === null ? null : fila.proximaDosisFecha.toISOString().slice(0, 10),
  });
}

export class PrismaAtencionInsumoRepository implements AtencionInsumoRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async listarPorAtencion(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<LineaInsumo[]> {
    const filas = await this.ejecutar(() =>
      this.db(tx).atencionInsumo.findMany({
        where: { clinicaId, atencionId },
        orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
      }),
    );
    return filas.map(lineaInsumoDeFila);
  }

  async agregar(linea: LineaInsumo, tx?: ContextoTransaccion): Promise<void> {
    await this.ejecutar(() =>
      this.db(tx).atencionInsumo.create({
        data: {
          id: linea.id,
          clinicaId: linea.clinicaId,
          atencionId: linea.atencionId,
          productoId: linea.productoId,
          loteId: linea.loteId,
          codigoLote: linea.codigoLote,
          nombre: linea.nombre,
          categoriaProducto: linea.categoriaProducto,
          unidad: linea.unidad,
          cantidad: linea.cantidad,
          facturable: linea.facturable,
          precioBase: linea.precioBase,
          categoriaImpuesto: linea.categoriaImpuesto,
          dosisCodigo: linea.dosisCodigo,
          proximaDosisFecha: aFecha(linea.proximaDosisFecha),
        },
      }),
    );
  }

  /** M1-010: solo quita líneas de una atención en BORRADOR (BR-001); la línea es de esa atención y clínica. */
  async eliminar(
    clinicaId: string,
    atencionId: string,
    lineaId: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean> {
    const { count } = await this.ejecutar(() =>
      this.db(tx).atencionInsumo.deleteMany({
        where: { id: lineaId, clinicaId, atencionId, atencion: { clinicaId, estado: 'BORRADOR' } },
      }),
    );
    return count > 0;
  }

  private async ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (error) {
      throw this.traducir(error);
    }
  }

  /** Un fallo de Prisma trae los datos de la consulta: se reemplaza por uno sin ellos. */
  private traducir(error: unknown): unknown {
    const motivo =
      error instanceof Prisma.PrismaClientKnownRequestError
        ? error.code
        : error instanceof Error
          ? error.name
          : 'desconocido';
    return new Error(`Falló el acceso a datos de los insumos de la atención (${motivo})`);
  }
}
