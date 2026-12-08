// Feature M4-011
// Feature M4-012
// Lectura de los datos de las alertas con Prisma Client tipado, siempre con `clinicaId` y `sedeId`. El
// filtro se hace en la base (NFR-001), sin traer el catálogo:
// - Stock bajo: una consulta agregada selecciona candidatos y devuelve sus lotes con saldo para
//   que el dominio recalcule la alerta con los datos de la misma lectura.
// - Lotes: una consulta con los negativos (`idx_lote_negativo`) o los positivos que vencen hasta la
//   fecha límite (`idx_lote_clinica_sede_vencimiento`), con el producto en la misma consulta.
// Las cantidades viajan como texto. Solo lee; un fallo no deja pasar el mensaje de Prisma.
import { Prisma, type PrismaClient } from '@prisma/client';
import type {
  AlertasRepositoryPort,
  LoteConProducto,
  ProductoCandidatoStockBajo,
} from '../../../../../domain/ports/out/inventario/alertas.repository.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { loteDeFila } from './prisma-lote.repository';

export class PrismaAlertasRepository implements AlertasRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async candidatosStockBajo(
    clinicaId: string,
    sedeId: string,
    hoy: string,
  ): Promise<ProductoCandidatoStockBajo[]> {
    try {
      // Como en consolidarExistencia: SIN-LOTE no vence, hoy todavía cuenta y la suma conserva el signo.
      const filas = await this.prisma.$queryRaw<FilaStockBajo[]>`
        WITH candidatos AS (
          SELECT ps.clinica_id, ps.sede_id, p.id AS producto_id, p.codigo, p.nombre, p.unidad,
                 ps.stock_minimo, p.proveedor_preferido_id
          FROM producto_sede ps
          JOIN producto p ON p.id = ps.producto_id AND p.clinica_id = ps.clinica_id
          LEFT JOIN lote vigente ON vigente.clinica_id = ps.clinica_id
            AND vigente.sede_id = ps.sede_id AND vigente.producto_id = p.id
            AND (vigente.fecha_vencimiento IS NULL OR vigente.fecha_vencimiento >= ${hoy}::date)
          WHERE ps.clinica_id = ${clinicaId}::uuid AND ps.sede_id = ${sedeId}::uuid
            AND ps.stock_minimo > 0 AND p.estado = 'ACTIVO'
          GROUP BY ps.clinica_id, ps.sede_id, p.id, ps.stock_minimo
          HAVING COALESCE(SUM(vigente.cantidad_disponible), 0) < ps.stock_minimo
        )
        SELECT c.producto_id AS "productoId", c.codigo, c.nombre, c.unidad,
               c.proveedor_preferido_id AS "proveedorPreferidoId",
               c.stock_minimo AS "stockMinimo", l.id AS "loteId", l.codigo_lote AS "codigoLote",
               l.fecha_vencimiento AS "fechaVencimiento", l.cantidad_disponible AS "cantidadDisponible",
               l.es_tecnico AS "esTecnico", l.creado_en AS "creadoEn"
        FROM candidatos c
        LEFT JOIN lote l ON l.clinica_id = c.clinica_id AND l.sede_id = c.sede_id
          AND l.producto_id = c.producto_id AND l.cantidad_disponible <> 0
      `;
      const candidatos = new Map<string, ProductoCandidatoStockBajo>();
      for (const fila of filas) {
        const { productoId, codigo, nombre, unidad, stockMinimo } = fila;
        const producto = candidatos.get(productoId) ?? {
          productoId,
          codigo,
          nombre,
          unidad,
          proveedorPreferidoId: fila.proveedorPreferidoId,
          stockMinimo: stockMinimo.toFixed(2),
          lotes: [],
        };
        if (fila.loteId !== null) {
          producto.lotes.push(loteDeFila({ ...fila, id: fila.loteId, clinicaId, sedeId }));
        }
        candidatos.set(productoId, producto);
      }
      return [...candidatos.values()];
    } catch (error) {
      throw errorSinDatos(error, 'alertas de stock');
    }
  }

  async lotesConAlerta(
    clinicaId: string,
    sedeId: string,
    vencenHasta: string,
  ): Promise<LoteConProducto[]> {
    try {
      const filas = await this.prisma.lote.findMany({
        where: {
          clinicaId,
          sedeId,
          OR: [
            { cantidadDisponible: { lt: 0 } },
            {
              cantidadDisponible: { gt: 0 },
              esTecnico: false,
              fechaVencimiento: { lte: new Date(`${vencenHasta}T00:00:00.000Z`) },
            },
          ],
        },
        include: { producto: { select: { id: true, codigo: true, nombre: true, unidad: true } } },
      });
      return filas.map((fila: Prisma.LoteGetPayload<object> & { producto: ProductoFila }) => ({
        lote: loteDeFila(fila),
        producto: {
          productoId: fila.producto.id,
          codigo: fila.producto.codigo,
          nombre: fila.producto.nombre,
          unidad: fila.producto.unidad,
        },
      }));
    } catch (error) {
      throw errorSinDatos(error, 'alertas de lotes');
    }
  }
}

type FilaStockBajo = Pick<
  ProductoCandidatoStockBajo,
  'productoId' | 'codigo' | 'nombre' | 'unidad' | 'proveedorPreferidoId'
> & {
  stockMinimo: Prisma.Decimal;
} & (
    | ({ loteId: string } & Pick<
        Prisma.LoteGetPayload<object>,
        'codigoLote' | 'fechaVencimiento' | 'cantidadDisponible' | 'esTecnico' | 'creadoEn'
      >)
    | { loteId: null }
  );

interface ProductoFila {
  id: string;
  codigo: string;
  nombre: string;
  unidad: string;
}
