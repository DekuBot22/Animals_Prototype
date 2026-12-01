// Feature M1-002
// Acceso a datos del historial de precios: solo `create` y `findMany` (NFR-001); nunca se edita ni
// se borra. Todo filtra por `clinicaId`. `cambiado_en` lo pone la base (`now()`).
import { Prisma, type PrismaClient } from '@prisma/client';
import { HistorialPrecio } from '../../../../../domain/model/catalogos/historial-precio';
import { PrecioBase } from '../../../../../domain/model/catalogos/precio-base';
import { PreciosPorTamano } from '../../../../../domain/model/catalogos/precios-por-tamano';
import type { ServicioPrecioHistorialRepositoryPort } from '../../../../../domain/ports/out/catalogos/servicio-precio-historial.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

export class PrismaServicioPrecioHistorialRepository
  implements ServicioPrecioHistorialRepositoryPort
{
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async agregar(entrada: HistorialPrecio, tx?: ContextoTransaccion): Promise<void> {
    await this.db(tx).servicioPrecioHistorial.create({
      data: {
        id: entrada.id,
        clinicaId: entrada.clinicaId,
        servicioId: entrada.servicioId,
        precioAnterior: entrada.precioAnterior.valor,
        precioNuevo: entrada.precioNuevo.valor,
        preciosTamanoAnterior: entrada.preciosPorTamanoAnterior.aObjeto(),
        preciosTamanoNuevo: entrada.preciosPorTamanoNuevo.aObjeto(),
        cambiadoPor: entrada.cambiadoPor,
        cambiadoPorNombre: entrada.cambiadoPorNombre,
      },
    });
  }

  async listar(
    clinicaId: string,
    servicioId: string,
    tx?: ContextoTransaccion,
  ): Promise<HistorialPrecio[]> {
    const filas = await this.db(tx).servicioPrecioHistorial.findMany({
      where: { clinicaId, servicioId },
      orderBy: [{ cambiadoEn: 'desc' }, { id: 'desc' }],
    });
    return filas.map(
      (f) =>
        new HistorialPrecio({
          id: f.id,
          clinicaId: f.clinicaId,
          servicioId: f.servicioId,
          precioAnterior: PrecioBase.de(f.precioAnterior.toFixed(2)),
          precioNuevo: PrecioBase.de(f.precioNuevo.toFixed(2)),
          preciosPorTamanoAnterior: PreciosPorTamano.de(f.preciosTamanoAnterior),
          preciosPorTamanoNuevo: PreciosPorTamano.de(f.preciosTamanoNuevo),
          cambiadoPor: f.cambiadoPor,
          cambiadoPorNombre: f.cambiadoPorNombre,
          cambiadoEn: f.cambiadoEn,
        }),
    );
  }
}
