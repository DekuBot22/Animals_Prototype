// Feature M1-009
// Feature M1-010
// Acceso a datos de los servicios aplicados en una atención. Todo filtra por `clinicaId`. El precio
// viaja como texto decimal (nunca por `number`). Congelar el precio solo escribe líneas de una
// atención en BORRADOR (BR-001, BR-002).
import { Prisma, type PrismaClient } from '@prisma/client';
import type {
  CategoriaDeImpuesto,
  CategoriaDeServicio,
} from '../../../../../domain/model/catalogos/servicio-clinico';
import { LineaServicio } from '../../../../../domain/model/clinica/linea-servicio-insumo';
import type { AtencionServicioRepositoryPort } from '../../../../../domain/ports/out/clinica/atencion-servicio.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaLinea = Prisma.AtencionServicioGetPayload<object>;

export function lineaServicioDeFila(fila: FilaLinea): LineaServicio {
  return new LineaServicio({
    id: fila.id,
    clinicaId: fila.clinicaId,
    atencionId: fila.atencionId,
    servicioId: fila.servicioId,
    codigo: fila.codigo,
    nombre: fila.nombre,
    categoriaServicio: fila.categoriaServicio as CategoriaDeServicio,
    cantidad: fila.cantidad,
    precioBase: fila.precioBase === null ? null : fila.precioBase.toFixed(2),
    categoriaImpuesto: fila.categoriaImpuesto as CategoriaDeImpuesto,
    requiereConsentimiento: fila.requiereConsentimiento,
  });
}

export class PrismaAtencionServicioRepository implements AtencionServicioRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async listarPorAtencion(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<LineaServicio[]> {
    const filas = await this.ejecutar(() =>
      this.db(tx).atencionServicio.findMany({
        where: { clinicaId, atencionId },
        orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
      }),
    );
    return filas.map(lineaServicioDeFila);
  }

  async agregar(linea: LineaServicio, tx?: ContextoTransaccion): Promise<void> {
    await this.ejecutar(() =>
      this.db(tx).atencionServicio.create({
        data: {
          id: linea.id,
          clinicaId: linea.clinicaId,
          atencionId: linea.atencionId,
          servicioId: linea.servicioId,
          codigo: linea.codigo,
          nombre: linea.nombre,
          categoriaServicio: linea.categoriaServicio,
          cantidad: linea.cantidad,
          precioBase: linea.precioBase,
          categoriaImpuesto: linea.categoriaImpuesto,
          requiereConsentimiento: linea.requiereConsentimiento,
        },
      }),
    );
  }

  async congelarPrecios(
    clinicaId: string,
    atencionId: string,
    precios: ReadonlyMap<string, string>,
    tx?: ContextoTransaccion,
  ): Promise<void> {
    for (const [lineaId, precio] of precios) {
      await this.ejecutar(() =>
        this.db(tx).atencionServicio.updateMany({
          where: {
            id: lineaId,
            clinicaId,
            atencionId,
            // BR-001: solo las líneas de una atención todavía en BORRADOR.
            atencion: { clinicaId, estado: 'BORRADOR' },
          },
          data: { precioBase: precio },
        }),
      );
    }
  }

  /** M1-010: solo quita líneas de una atención en BORRADOR (BR-001); la línea es de esa atención y clínica. */
  async eliminar(
    clinicaId: string,
    atencionId: string,
    lineaId: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean> {
    const { count } = await this.ejecutar(() =>
      this.db(tx).atencionServicio.deleteMany({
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
    return new Error(`Falló el acceso a datos de los servicios de la atención (${motivo})`);
  }
}
