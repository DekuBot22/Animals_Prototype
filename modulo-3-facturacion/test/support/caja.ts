// Feature M3-011
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { SesionCaja } from '../../src/domain/model/caja/sesion-caja';
import { calcularDesplazamiento } from '../../src/domain/model/shared/paginacion';
import {
  PAGOS_DE_SESION_PORT,
  type PagosDeSesionPort,
} from '../../src/domain/ports/out/caja/pagos-de-sesion.port';
import {
  SESION_CAJA_REPOSITORY,
  type SesionCajaRepositoryPort,
} from '../../src/domain/ports/out/caja/sesion-caja.repository.port';
import { RELOJ_PORT } from '../../src/domain/ports/out/reloj.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { TransaccionMemoria } from './dobles';
import {
  claimsBase,
  firmarToken,
  generarParRsa,
  CLINICA_A,
  USUARIO_1,
  SEDE_1,
  SEDE_2,
} from './tokens';

export const OTRO_CAJERO = '55555555-5555-4555-8555-555555555555';
export const MEDIANOCHE = '2027-01-01T05:00:00Z';
export function cajaEnMemoria(ahora: () => Date) {
  const filas: SesionCaja[] = [];
  const acceso: SesionCajaRepositoryPort = {
    async abrir(datos) {
      if (await acceso.actual(datos.clinicaId, datos.cajeroId)) return null;
      const apertura = { sesionCajaId: randomUUID(), abiertaEn: ahora() };
      filas.push({
        ...apertura,
        ...datos,
        estado: 'ABIERTA',
        version: 1,
        cerradaEn: null,
        efectivoEsperado: null,
        efectivoContado: null,
        diferencia: null,
        observaciones: null,
        totalesPorMedio: null,
      });
      return apertura;
    },
    async actual(clinicaId, cajeroId) {
      return (
        filas.find(
          (s) => s.clinicaId === clinicaId && s.cajeroId === cajeroId && s.estado === 'ABIERTA',
        ) ?? null
      );
    },
    async bloquear(clinicaId, id) {
      return filas.find((s) => s.clinicaId === clinicaId && s.sesionCajaId === id) ?? null;
    },
    async cerrar(clinicaId, id, arqueo, observaciones) {
      const s = filas.find((s) => s.clinicaId === clinicaId && s.sesionCajaId === id)!;
      Object.assign(s, structuredClone(arqueo), {
        estado: 'CERRADA',
        version: s.version + 1,
        cerradaEn: ahora(),
        observaciones,
      });
    },
    async listar(clinicaId, f, p) {
      const todas = filas
        .filter(
          (s) =>
            s.clinicaId === clinicaId &&
            (!f.sedeId || s.sedeId === f.sedeId) &&
            (!f.cajeroId || s.cajeroId === f.cajeroId) &&
            (!f.desde || s.abiertaEn >= f.desde) &&
            (!f.hastaExclusivo || s.abiertaEn < f.hastaExclusivo),
        )
        .sort(
          (a, b) =>
            b.abiertaEn.getTime() - a.abiertaEn.getTime() ||
            b.sesionCajaId.localeCompare(a.sesionCajaId),
        );
      const inicio = calcularDesplazamiento(p);
      return { items: todas.slice(inicio, inicio + p.tamanoPagina), total: todas.length };
    },
  };
  return { filas, acceso };
}
export async function prepararCaja(
  opciones: { databaseUrl?: string; pagos?: PagosDeSesionPort } = {},
) {
  const par = generarParRsa();
  const original = process.env;
  process.env = {
    ...original,
    DATABASE_URL: opciones.databaseUrl ?? 'postgresql://u:p@localhost:5432/x',
    RABBITMQ_URL: '',
    PLATAFORMA_PUBLIC_KEY_PEM: par.publicaPem,
    VERIFICAR_FILTRO_CLINICA: 'true',
    ...Object.fromEntries(
      MODULO.clientesRest.map((c) => [c.prefijoEnv + '_BASE_URL', 'http://localhost:9']),
    ),
  };
  delete process.env.PLATAFORMA_JWKS_URL;
  const reloj = { instante: MEDIANOCHE, ahora: () => new Date(reloj.instante) };
  const { filas, acceso } = cajaEnMemoria(reloj.ahora);
  try {
    const { AppModule } = await import('../../src/app.module');
    const builder = Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RELOJ_PORT)
      .useValue(reloj);
    if (opciones.pagos) builder.overrideProvider(PAGOS_DE_SESION_PORT).useValue(opciones.pagos);
    if (!opciones.databaseUrl) {
      const tx = new TransaccionMemoria();
      tx.registrar({
        guardar() {
          const copia = structuredClone(filas);
          return () => filas.splice(0, filas.length, ...copia);
        },
      });
      builder
        .overrideProvider(PrismaService)
        .useValue({})
        .overrideProvider(TRANSACCION_PORT)
        .useValue(tx)
        .overrideProvider(SESION_CAJA_REPOSITORY)
        .useValue(acceso);
    }
    const modulo = await builder.compile();
    const app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    configurarSwagger(app, MODULO.titulo, '0.1.0');
    await app.listen(0, '127.0.0.1');
    return {
      app,
      reloj,
      filas,
      token: (rol = 'CAJERO', sub = USUARIO_1, clinicaId = CLINICA_A) =>
        'Bearer ' +
        firmarToken(par, claimsBase({ sub, clinicaId, roles: [rol], sedes: [SEDE_1, SEDE_2] })),
      cerrar: async () => {
        try {
          await app.close();
        } finally {
          process.env = original;
        }
      },
    };
  } catch (e) {
    process.env = original;
    throw e;
  }
}
