// Feature M1-014
// Acceso a datos de las adendas. Prisma Client tipado, sin SQL crudo. Todo filtra por `clinicaId`.
// FR-003: solo crea y lee; no hay `update` ni `delete` aquí (la base además lo impide con un
// disparador). La hora `creada_en` la pone la base (`now()`, FR-002) y se lee de la fila creada.
import type { Adenda as FilaAdenda, PrismaClient } from '@prisma/client';
import { Adenda, type NuevaAdenda } from '../../../../../domain/model/clinica/adenda';
import type { AdendaRepositoryPort } from '../../../../../domain/ports/out/clinica/adenda.repository.port';

export function adendaDeFila(fila: FilaAdenda): Adenda {
  return new Adenda({
    id: fila.id,
    clinicaId: fila.clinicaId,
    atencionId: fila.atencionId,
    texto: fila.texto,
    autorId: fila.autorId,
    autorNombre: fila.autorNombre,
    creadaEn: fila.creadaEn,
  });
}

export class PrismaAdendaRepository implements AdendaRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async crear(nueva: NuevaAdenda): Promise<Adenda> {
    const fila = await this.prisma.adenda.create({
      data: {
        id: nueva.id,
        clinicaId: nueva.clinicaId,
        atencionId: nueva.atencionId,
        texto: nueva.texto,
        autorId: nueva.autorId,
        autorNombre: nueva.autorNombre,
      },
    });
    return adendaDeFila(fila);
  }

  async listarPorAtenciones(clinicaId: string, atencionIds: readonly string[]): Promise<Adenda[]> {
    if (atencionIds.length === 0) return [];
    const filas = await this.prisma.adenda.findMany({
      where: { clinicaId, atencionId: { in: [...atencionIds] } },
      orderBy: [{ creadaEn: 'asc' }, { id: 'asc' }],
    });
    return filas.map(adendaDeFila);
  }
}
