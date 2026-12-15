// Feature M3-001
// Feature M3-002
// Feature M3-003
import {
  FESTIVO_REPOSITORY,
  type FestivoRepositoryPort,
} from '../../src/domain/ports/out/configuracion/festivo.repository.port';
import {
  CALENDARIO_FESTIVOS_PORT,
  type CalendarioFestivosPort,
} from '../../src/domain/ports/out/configuracion/calendario-festivos.port';
import {
  REGLA_RECARGO_REPOSITORY,
  type ReglaRecargoRepositoryPort,
} from '../../src/domain/ports/out/configuracion/regla-recargo.repository.port';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type {
  ConfiguracionFiscal,
  DatosEmisor,
} from '../../src/domain/model/configuracion/configuracion-fiscal';
import type { Numeracion } from '../../src/domain/model/configuracion/numeracion';
import {
  CATEGORIAS_CONFIGURABLES,
  PORCENTAJES_INICIALES,
  type TarifaImpuesto,
} from '../../src/domain/model/configuracion/tarifa-impuesto';
import {
  CONFIGURACION_FISCAL_REPOSITORY,
  type ConfiguracionFiscalRepositoryPort,
} from '../../src/domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import {
  RESOLUCION_NUMERACION_REPOSITORY,
  type ResolucionNumeracionRepositoryPort,
} from '../../src/domain/ports/out/configuracion/resolucion-numeracion.repository.port';
import {
  TARIFA_IMPUESTO_REPOSITORY,
  type TarifaImpuestoRepositoryPort,
} from '../../src/domain/ports/out/configuracion/tarifa-impuesto.repository.port';
import { RELOJ_PORT, type RelojPort } from '../../src/domain/ports/out/reloj.port';
import {
  TRANSACCION_PORT,
  type TransaccionPort,
} from '../../src/domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { CLINICA_A, USUARIO_1, claimsBase, firmarToken, generarParRsa } from './tokens';

export const CLINICA_B = '78787878-7878-4878-8878-787878787878';
export const USUARIO_2 = '46464646-4646-4646-8646-464646464646';
export const HOY = '2026-12-31';
export const relojFijo = () => new Date('2027-01-01T04:30:00.000Z');
export const EMISOR: DatosEmisor = {
  razonSocial: 'Patitas SAS',
  nit: '800197268',
  digitoVerificacion: '4',
  responsableIva: true,
  direccion: 'Calle 1 # 2-30',
  ciudad: 'Bogotá',
  telefono: '6015550100',
  email: 'facturacion@patitas.example',
  facturacionElectronicaActiva: false,
  ambiente: 'PRUEBAS',
};
export const FACTURA = {
  tipoDocumento: 'FACTURA',
  prefijo: 'FE',
  numeroResolucion: '18764000001',
  fechaResolucion: '2026-12-14',
  rangoDesde: 1,
  rangoHasta: 5000,
  vigenteDesde: '2026-12-14',
  vigenteHasta: '2027-12-14',
} as const;

export function conClinica<T>(
  contexto: ContextoPeticionService,
  trabajo: () => T,
  clinicaId = CLINICA_A,
) {
  return contexto.iniciar(
    {
      clinicaId,
      usuarioId: USUARIO_1,
      roles: ['ADMIN_CLINICA'],
      sedes: [],
      zonaHoraria: 'America/Bogota',
      correlacionId: randomUUID(),
    },
    trabajo,
  );
}

export function datosFiscalesEnMemoria() {
  const emisores = new Map<string, ConfiguracionFiscal>();
  const tarifas = new Map<string, TarifaImpuesto[]>();
  const numeraciones = new Map<string, Numeracion[]>();
  const accesoEmisor: ConfiguracionFiscalRepositoryPort = {
    buscar: async (clinicaId) => emisores.get(clinicaId) ?? null,
    crear: async ({ clinicaId }, datos) => {
      if (emisores.has(clinicaId)) return false;
      emisores.set(clinicaId, { ...datos, version: 1 });
      return true;
    },
    actualizar: async ({ clinicaId }, datos, version) => {
      if (emisores.get(clinicaId)?.version !== version) return false;
      emisores.set(clinicaId, { ...datos, version: version + 1 });
      return true;
    },
  };
  const accesoTarifa: TarifaImpuestoRepositoryPort = {
    sembrar: async ({ clinicaId }, hoy) => {
      const filas = tarifas.get(clinicaId) ?? [];
      for (const categoria of CATEGORIAS_CONFIGURABLES) {
        if (!filas.some((fila) => fila.categoria === categoria)) {
          filas.push({
            categoria,
            porcentaje: PORCENTAJES_INICIALES[categoria],
            vigenteDesde: hoy,
          });
        }
      }
      tarifas.set(clinicaId, filas);
    },
    guardar: async ({ clinicaId }, tarifa) => {
      const filas = tarifas.get(clinicaId) ?? [];
      const otras = filas.filter(
        (fila) => fila.categoria !== tarifa.categoria || fila.vigenteDesde !== tarifa.vigenteDesde,
      );
      tarifas.set(clinicaId, [...otras, tarifa]);
    },
    vigente: async (clinicaId, categoria, fecha) =>
      (tarifas.get(clinicaId) ?? [])
        .filter((fila) => fila.categoria === categoria && fila.vigenteDesde <= fecha)
        .sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde))[0] ?? null,
    vigentesYProgramadas: async (clinicaId, hoy, tx) =>
      (
        await Promise.all(
          CATEGORIAS_CONFIGURABLES.map(async (categoria) => {
            const vigente = await accesoTarifa.vigente(clinicaId, categoria, hoy, tx);
            const futuras = (tarifas.get(clinicaId) ?? []).filter(
              (fila) => fila.categoria === categoria && fila.vigenteDesde > hoy,
            );
            return [
              ...(vigente ? [vigente] : []),
              ...futuras.sort((a, b) => a.vigenteDesde.localeCompare(b.vigenteDesde)),
            ];
          }),
        )
      ).flat(),
  };
  const activa: ResolucionNumeracionRepositoryPort['activa'] = async (clinicaId, tipoDocumento) =>
    (numeraciones.get(clinicaId) ?? []).find(
      (fila) => fila.tipoDocumento === tipoDocumento && fila.activa,
    ) ?? null;

  const accesoNumeracion: ResolucionNumeracionRepositoryPort = {
    listar: async (clinicaId) => numeraciones.get(clinicaId) ?? [],
    activa,
    bloquearActiva: activa,
    bloquearAltas: async () => undefined,
    existeRangoSolapado: async (clinicaId, { prefijo, rangoDesde, rangoHasta }) =>
      (numeraciones.get(clinicaId) ?? []).some(
        (fila) =>
          fila.prefijo === prefijo &&
          fila.rangoDesde <= rangoHasta &&
          rangoDesde <= fila.rangoHasta,
      ),
    desactivar: async ({ clinicaId }, tipoDocumento, tx) => {
      const anterior = await activa(clinicaId, tipoDocumento, tx);
      if (anterior) anterior.activa = false;
    },
    crear: async ({ clinicaId }, datos) => {
      const { claveTecnica, ...campos } = datos;
      const resolucionId = randomUUID();
      const fila = {
        ...campos,
        resolucionId,
        activa: true,
        ultimoNumero: datos.rangoDesde - 1,
        fechaResolucion: datos.fechaResolucion ?? null,
        numeroResolucion: datos.numeroResolucion ?? null,
        vigenteDesde: datos.vigenteDesde ?? null,
        vigenteHasta: datos.vigenteHasta ?? null,
        tieneClaveTecnica: Boolean(claveTecnica?.trim()),
      };
      numeraciones.set(clinicaId, [fila, ...(numeraciones.get(clinicaId) ?? [])]);
      return resolucionId;
    },
    guardarUltimoNumero: async ({ clinicaId }, resolucionId, numero) => {
      const fila = numeraciones.get(clinicaId)?.find((item) => item.resolucionId === resolucionId);
      if (!fila) throw new Error('La numeración de prueba no existe.');
      fila.ultimoNumero = numero;
    },
  };
  const transaccion: TransaccionPort = {
    ejecutar: (trabajo) => trabajo({ __tipo: 'ContextoTransaccion' }),
  };
  return { accesoEmisor, accesoTarifa, accesoNumeracion, transaccion, tarifas };
}

export async function prepararAppFiscal(
  reloj: RelojPort = { ahora: relojFijo },
  databaseUrl?: string,
  recargos?: { reglas: ReglaRecargoRepositoryPort; calendario?: CalendarioFestivosPort },
  festivos?: FestivoRepositoryPort & CalendarioFestivosPort,
) {
  const envOriginal = process.env;
  const par = generarParRsa();
  process.env = {
    ...envOriginal,
    DATABASE_URL: databaseUrl ?? 'postgresql://u:p@localhost:5432/x',
    RABBITMQ_URL: '',
    PLATAFORMA_PUBLIC_KEY_PEM: par.publicaPem,
    VERIFICAR_FILTRO_CLINICA: databaseUrl ? 'true' : 'false',
    ...Object.fromEntries(
      MODULO.clientesRest.map((cliente) => [
        `${cliente.prefijoEnv}_BASE_URL`,
        'http://localhost:9',
      ]),
    ),
  };
  delete process.env.PLATAFORMA_JWKS_URL;
  const memoria = datosFiscalesEnMemoria();
  try {
    const { AppModule } = await import('../../src/app.module');
    const builder = Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RELOJ_PORT)
      .useValue(reloj);
    if (!databaseUrl) {
      if (recargos) builder.overrideProvider(REGLA_RECARGO_REPOSITORY).useValue(recargos.reglas);
      if (recargos?.calendario)
        builder.overrideProvider(CALENDARIO_FESTIVOS_PORT).useValue(recargos.calendario);
      if (festivos) builder.overrideProvider(FESTIVO_REPOSITORY).useValue(festivos);
      builder
        .overrideProvider(PrismaService)
        .useValue({})
        .overrideProvider(TRANSACCION_PORT)
        .useValue(memoria.transaccion)
        .overrideProvider(CONFIGURACION_FISCAL_REPOSITORY)
        .useValue(memoria.accesoEmisor)
        .overrideProvider(TARIFA_IMPUESTO_REPOSITORY)
        .useValue(memoria.accesoTarifa)
        .overrideProvider(RESOLUCION_NUMERACION_REPOSITORY)
        .useValue(memoria.accesoNumeracion);
    }
    const modulo = await builder.compile();
    const app = modulo.createNestApplication<NestExpressApplication>();
    return {
      app,
      memoria,
      iniciar: async () => {
        configurarAplicacion(app);
        configurarSwagger(app, MODULO.titulo, '0.1.0');
        await app.listen(0, '127.0.0.1');
      },
      token: (
        clinicaId = CLINICA_A,
        rol = 'ADMIN_CLINICA',
        usuarioId = USUARIO_1,
        zonaHoraria = 'America/Bogota',
      ) =>
        `Bearer ${firmarToken(par, claimsBase({ clinicaId, roles: [rol], sub: usuarioId, sedes: [], zonaHoraria }))}`,
      cerrar: async () => {
        try {
          await app.close();
        } finally {
          process.env = envOriginal;
        }
      },
    };
  } catch (error) {
    process.env = envOriginal;
    throw error;
  }
}
