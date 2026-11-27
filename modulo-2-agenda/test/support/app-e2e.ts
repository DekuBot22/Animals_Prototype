// Feature BASE
// Aplicación Nest mínima para las pruebas e2e: núcleo (contexto, filtro, pipe) + autenticación +
// health con sondas falsas + un controlador de prueba (solo existe en test/). Sin Prisma ni RabbitMQ.
import {
  Body,
  Controller,
  DynamicModule,
  Get,
  Global,
  HttpException,
  Module,
  Post,
  Query,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TerminusModule } from '@nestjs/terminus';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { DependenciaNoDisponibleError, ErrorDominio } from '../../src/domain/errors/error-dominio';
import { crearPagina, normalizarPaginacion } from '../../src/domain/model/shared/paginacion';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import {
  SaludController,
  SONDAS_SALUD,
  SondaIndicador,
  type SondaSalud,
} from '../../src/infrastructure/adapters/in/http/salud/salud.controller';
import { ConsultaPaginadaDto } from '../../src/infrastructure/adapters/in/http/validacion/paginacion.dto';
import {
  EsCantidadTexto,
  EsImporteTexto,
} from '../../src/infrastructure/adapters/in/http/validacion/validadores-decimal';
import { Publico, RequiereSede, Roles } from '../../src/infrastructure/auth/decoradores';
import { AuthModule } from '../../src/infrastructure/config/auth.module';
import { configurarAplicacion } from '../../src/infrastructure/config/aplicacion';
import { ENTORNO, parsearEntorno, type Entorno } from '../../src/infrastructure/config/entorno';
import { MODULO_PRUEBA } from './modulo-prueba';
import { NucleoModule } from '../../src/infrastructure/config/nucleo.module';

class LineaPruebaDto {
  @IsString() @IsNotEmpty() servicio!: string;
  @EsCantidadTexto() cantidad!: string;
  @EsImporteTexto() precio!: string;
}

class MascotaPruebaDto {
  @IsString() @IsNotEmpty() nombre!: string;
  @IsInt() @Min(1) edad!: number;
  @IsOptional() @IsString() especie?: string;
  @ValidateNested({ each: true }) @Type(() => LineaPruebaDto) lineas!: LineaPruebaDto[];
}

class MascotaDePruebaNoEncontradaError extends ErrorDominio {
  constructor() {
    super('MASCOTA_NO_ENCONTRADA', 404, 'La mascota no existe en la clínica');
  }
}

class ConflictoDePruebaError extends ErrorDominio {
  constructor() {
    super('CITA_SOLAPADA', 409, 'Ya hay una cita en esa franja');
  }
}

@Controller('prueba')
export class ControladorDePrueba {
  constructor(private readonly contexto: ContextoPeticionService) {}

  @Publico() @Get('publico') publico() {
    return { ok: true, usuarioId: this.contexto.obtener().usuarioId ?? null };
  }

  @Get('privado') async privado() {
    await new Promise((r) => setTimeout(r, 5));
    const { authorization: _omitido, ...resto } = this.contexto.obtener();
    return resto;
  }

  @Roles('ADMIN_CLINICA') @Get('admin') admin() {
    return { ok: true };
  }

  @Roles('CAJERO', 'ADMIN_CLINICA') @Get('caja') caja() {
    return { ok: true };
  }

  @RequiereSede() @Get('sede') sede() {
    return { sedeActiva: this.contexto.obtener().sedeActiva };
  }

  @Roles('VETERINARIO') @RequiereSede() @Get('veterinario-en-sede') veterinarioEnSede() {
    return { ok: true };
  }

  @Post('mascotas') crear(@Body() cuerpo: MascotaPruebaDto) {
    return cuerpo;
  }

  @Get('paginado') paginado(@Query() consulta: ConsultaPaginadaDto) {
    return crearPagina(['a', 'b'], 42, normalizarPaginacion(consulta));
  }

  @Get('error-dominio') errorDominio(): never {
    throw new MascotaDePruebaNoEncontradaError();
  }

  @Get('conflicto') conflicto(): never {
    throw new ConflictoDePruebaError();
  }

  @Get('dependencia') dependencia(): never {
    throw new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE');
  }

  @Get('inesperado') inesperado(): never {
    throw new Error('conexión a postgres://usuario:secreto@bd falló');
  }

  @Get('http-500') http500(): never {
    throw new HttpException('interno', 500);
  }

  @Get('rechazo-asincrono') async rechazo(): Promise<never> {
    await Promise.resolve();
    return Promise.reject('texto suelto');
  }
}

export function entornoDePrueba(extra: Partial<Entorno> = {}): Entorno {
  return {
    ...parsearEntorno(
      {
        DATABASE_URL: 'postgresql://x:x@localhost:5432/x',
        PLATAFORMA_JWKS_URL: 'http://localhost:1/jwks.json',
        PLATAFORMA_BASE_URL: 'http://localhost:3000',
        PACIENTES_BASE_URL: 'http://localhost:3001',
      },
      MODULO_PRUEBA,
    ),
    ...extra,
  };
}

@Global()
@Module({})
class EntornoDePruebaModule {
  static con(entorno: Entorno): DynamicModule {
    return {
      module: EntornoDePruebaModule,
      providers: [{ provide: ENTORNO, useValue: entorno }],
      exports: [ENTORNO],
    };
  }
}

export interface SondasControlables {
  baseDeDatos: { arriba: boolean };
  rabbit: { estado: 'ok' | 'desactivada' | 'caido' };
}

export async function crearAppE2e(
  entorno: Entorno,
): Promise<{ app: NestExpressApplication; sondas: SondasControlables }> {
  const sondas: SondasControlables = {
    baseDeDatos: { arriba: true },
    rabbit: { estado: 'desactivada' },
  };
  const sondasSalud: SondaSalud[] = [
    {
      nombre: 'base_de_datos',
      comprobar: async () => {
        if (!sondas.baseDeDatos.arriba) throw new Error('PostgreSQL no responde');
        return 'ok';
      },
    },
    {
      nombre: 'rabbitmq',
      comprobar: async () => {
        if (sondas.rabbit.estado === 'caido') throw new Error('Sin conexión con RabbitMQ');
        return sondas.rabbit.estado;
      },
    },
  ];
  const modulo = await Test.createTestingModule({
    imports: [EntornoDePruebaModule.con(entorno), NucleoModule, AuthModule, TerminusModule],
    controllers: [ControladorDePrueba, SaludController],
    providers: [SondaIndicador, { provide: SONDAS_SALUD, useValue: sondasSalud }],
  }).compile();

  const app = modulo.createNestApplication<NestExpressApplication>();
  if (process.env.TEST_LOGS !== '1') app.useLogger(false);
  configurarAplicacion(app, entorno.corsOrigenes);
  await app.init();
  // Escuchando en un puerto efímero: las peticiones concurrentes de supertest comparten servidor.
  await app.listen(0, '127.0.0.1');
  return { app, sondas };
}
