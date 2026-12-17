// Feature M1-010
// Feature M1-011
// Feature M1-012
// Feature M1-013
// Feature M1-014
// Feature M1-015
// Siembra de datos para las pruebas de integración con PostgreSQL real (nunca se importa desde las
// pruebas con dobles en memoria): una clínica con su tutor, su especie y su mascota, y las filas
// sueltas (atención, línea de insumo, vacuna aplicada) que necesitan las pruebas de aislamiento y de
// rendimiento. Escribe con un cliente sin restricciones (`admin`), directo en la base.
import type { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';

export const VETERINARIO = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';
export const SEDE = '5d2c1b0a-9f8e-4d7c-8b5a-4f3e2d1c0b9a';

export interface ClinicaSembrada {
  clinicaId: string;
  tutorId: string;
  especieId: string;
  mascotaId: string;
}

/** Una clínica nueva (identificadores al azar) con un tutor, la especie CANINO y una mascota. */
export async function sembrarClinica(admin: PrismaClient): Promise<ClinicaSembrada> {
  const clinicaId = randomUUID();
  const tutorId = randomUUID();
  const especieId = randomUUID();
  const mascotaId = randomUUID();
  await admin.tutor.create({
    data: {
      id: tutorId,
      clinicaId,
      tipoDocumento: 'CC',
      numeroDocumento: String(1_000_000_000 + Math.floor(Math.random() * 1e8)),
      nombres: 'Ana',
      apellidos: 'Pérez',
      creadoPor: VETERINARIO,
      actualizadoPor: VETERINARIO,
    },
  });
  await admin.especie.create({
    data: { id: especieId, clinicaId, codigo: 'CANINO', nombre: 'Canino' },
  });
  await admin.mascota.create({
    data: {
      id: mascotaId,
      clinicaId,
      tutorId,
      numeroHistoria: 'HC-000001',
      nombre: 'Luna',
      especieId,
      sexo: 'HEMBRA',
      esterilizado: false,
      tamano: 'MEDIANO',
      creadoPor: VETERINARIO,
      actualizadoPor: VETERINARIO,
    },
  });
  return { clinicaId, tutorId, especieId, mascotaId };
}

export interface CambiosDeAtencion {
  id?: string;
  mascotaId?: string;
  /** Una finalizada lleva `finalizadaEn` (CHECK de la migración). */
  finalizadaEn?: Date;
  iniciadaEn?: Date;
  /** El JSON del examen físico tal como lo guarda la base (`peso_kg: '12.40'`). */
  examenFisico?: Prisma.InputJsonObject;
}

/** Una atención de la clínica: en BORRADOR, o FINALIZADA si trae `finalizadaEn`. Devuelve su id. */
export async function sembrarAtencion(
  admin: PrismaClient,
  clinica: ClinicaSembrada,
  cambios: CambiosDeAtencion = {},
): Promise<string> {
  const id = cambios.id ?? randomUUID();
  await admin.atencion.create({ data: datosDeAtencion(clinica, { ...cambios, id }) });
  return id;
}

/** Los datos de una fila de `atencion` (para `createMany` cuando hay muchas). */
export function datosDeAtencion(clinica: ClinicaSembrada, cambios: CambiosDeAtencion = {}) {
  const finalizada = cambios.finalizadaEn !== undefined;
  return {
    id: cambios.id ?? randomUUID(),
    clinicaId: clinica.clinicaId,
    sedeId: SEDE,
    mascotaId: cambios.mascotaId ?? clinica.mascotaId,
    tutorId: clinica.tutorId,
    tipo: 'CONSULTA',
    estado: finalizada ? 'FINALIZADA' : 'BORRADOR',
    veterinarioId: VETERINARIO,
    veterinarioNombre: 'Dra. Laura Gómez',
    iniciadaEn: cambios.iniciadaEn ?? new Date('2026-12-02T03:55:00Z'),
    finalizadaEn: cambios.finalizadaEn ?? null,
    ...(cambios.examenFisico ? { examenFisico: cambios.examenFisico } : {}),
    creadoPor: VETERINARIO,
    actualizadoPor: VETERINARIO,
  };
}

export interface CambiosDeInsumo {
  id?: string;
  /** Con lote y dosis de esquema (una vacuna) o sin ellos. */
  proximaDosisFecha?: Date | null;
}

/** Una línea de insumo (con lote) de la atención. Devuelve su id. */
export async function sembrarInsumo(
  admin: PrismaClient,
  clinica: ClinicaSembrada,
  atencionId: string,
  cambios: CambiosDeInsumo = {},
): Promise<string> {
  const id = cambios.id ?? randomUUID();
  await admin.atencionInsumo.create({
    data: {
      id,
      clinicaId: clinica.clinicaId,
      atencionId,
      productoId: randomUUID(),
      loteId: randomUUID(),
      codigoLote: 'L-2027-003',
      nombre: 'Vacuna antirrábica',
      categoriaProducto: 'VACUNA',
      unidad: 'dosis',
      cantidad: '1.00',
      facturable: true,
      precioBase: '45000.00',
      categoriaImpuesto: 'EXENTO',
      dosisCodigo: 'RABIA',
      proximaDosisFecha: cambios.proximaDosisFecha ?? null,
    },
  });
  return id;
}

export interface CambiosDeVacuna {
  id?: string;
  mascotaId?: string;
  aplicadaEn?: Date;
  proximaDosisFecha?: Date | null;
  nombreVacuna?: string;
}

/** Los datos de una fila de `vacuna_aplicada` (para `create` o `createMany`). */
export function datosDeVacuna(
  clinica: ClinicaSembrada,
  atencionId: string,
  insumoLineaId: string,
  cambios: CambiosDeVacuna = {},
) {
  return {
    id: cambios.id ?? randomUUID(),
    clinicaId: clinica.clinicaId,
    sedeId: SEDE,
    mascotaId: cambios.mascotaId ?? clinica.mascotaId,
    atencionId,
    insumoLineaId,
    productoId: randomUUID(),
    nombreVacuna: cambios.nombreVacuna ?? 'Vacuna antirrábica',
    loteId: randomUUID(),
    codigoLote: 'L-2027-003',
    dosisCodigo: 'RABIA',
    dosisNombre: 'Rabia anual',
    aplicadaEn: cambios.aplicadaEn ?? new Date('2026-12-02T03:55:00Z'),
    proximaDosisFecha: cambios.proximaDosisFecha ?? null,
    veterinarioId: VETERINARIO,
    veterinarioNombre: 'Dra. Laura Gómez',
  };
}

/** Una vacuna aplicada con su atención finalizada y su línea de insumo. Devuelve el id de la vacuna. */
export async function sembrarVacunaAplicada(
  admin: PrismaClient,
  clinica: ClinicaSembrada,
  cambios: CambiosDeVacuna = {},
): Promise<{ vacunaId: string; atencionId: string; insumoLineaId: string }> {
  const aplicadaEn = cambios.aplicadaEn ?? new Date('2026-12-02T03:55:00Z');
  const atencionId = await sembrarAtencion(admin, clinica, {
    mascotaId: cambios.mascotaId,
    finalizadaEn: aplicadaEn,
  });
  const insumoLineaId = await sembrarInsumo(admin, clinica, atencionId);
  const datos = datosDeVacuna(clinica, atencionId, insumoLineaId, { ...cambios, aplicadaEn });
  await admin.vacunaAplicada.create({ data: datos });
  return { vacunaId: datos.id, atencionId, insumoLineaId };
}
