// Feature M2-009
import { Injectable } from '@nestjs/common';
import {
  ESTADOS_SALA,
  type CitaEnSalaGuardada,
} from '../../../../../domain/model/citas/sala-espera';
import type { Rango } from '../../../../../domain/model/horarios/bloqueo';
import type { SalaEsperaRepositoryPort } from '../../../../../domain/ports/out/citas/sala-espera.repository.port';
import { PrismaService } from '../prisma.service';

@Injectable()
export class PrismaSalaEsperaRepository implements SalaEsperaRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async listar(clinicaId: string, sedeId: string, rango: Rango): Promise<CitaEnSalaGuardada[]> {
    const filas = await this.prisma.cita.findMany({
      where: {
        clinicaId,
        sedeId,
        inicio: { gte: rango.inicio, lt: rango.fin },
        estado: { in: [...ESTADOS_SALA] },
      },
      select: {
        id: true,
        tipo: true,
        estado: true,
        inicio: true,
        llegadaEn: true,
        atencionIniciadaEn: true,
        mascotaId: true,
        mascotaNombre: true,
        especieNombre: true,
        alertas: true,
        tutorNombre: true,
        servicioId: true,
        servicioNombre: true,
        veterinarioId: true,
        veterinarioNombre: true,
        atiendeVeterinarioId: true,
        atiendeVeterinarioNombre: true,
        version: true,
      },
    });
    return filas.map(({ id, tipo, estado, alertas, ...fila }) => ({
      ...fila,
      citaId: id,
      tipo: tipo as CitaEnSalaGuardada['tipo'],
      estado: estado as CitaEnSalaGuardada['estado'],
      alertas: alertas as CitaEnSalaGuardada['alertas'],
    }));
  }
}
