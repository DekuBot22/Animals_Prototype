// Feature M2-002
import {
  applyDecorators,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  GESTIONAR_JAULAS_USE_CASE,
  type GestionarJaulasYTarifasDeEstanciaUseCase,
} from '../../../../../domain/ports/in/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import {
  CambiarEstadoJaulaDto,
  CrearJaulaDto,
  EditarJaulaDto,
  EJEMPLO_JAULA,
  EJEMPLO_SEDE,
  FiltroJaulasAdminDto,
  FiltroJaulasOperativasDto,
  ParametroJaulaDto,
} from './jaulas.dto';

const JAULA = {
  jaulaId: EJEMPLO_JAULA,
  codigo: 'G-01',
  area: 'GENERAL',
  tamanoMaximo: 'GRANDE',
  tarifaNoche: '80000.00',
  categoriaImpuesto: 'GENERAL',
  estado: 'ACTIVA',
  ocupada: false,
};

function documentar(
  summary: string,
  status: number,
  example: object,
  errores: Record<number, string> = {},
  requiereSede = false,
) {
  return applyDecorators(
    ApiOperation({
      summary,
      description: requiereSede
        ? 'Roles permitidos: VETERINARIO, ADMIN_CLINICA.'
        : 'Rol permitido: ADMIN_CLINICA.',
    }),
    ApiResponse({ status, content: { 'application/json': { example } } }),
    ApiResponse({ status: 401, description: 'NO_AUTENTICADO' }),
    ApiResponse({
      status: 403,
      description: requiereSede ? 'PROHIBIDO, SEDE_NO_PERMITIDA' : 'PROHIBIDO',
    }),
    ...Object.entries(errores).map(([estado, description]) =>
      ApiResponse({ status: Number(estado), description }),
    ),
  );
}

function documentarId() {
  return ApiParam({ name: 'jaulaId', format: 'uuid', example: EJEMPLO_JAULA });
}

@ApiTags('Jaulas y tarifas')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'Identificador para seguir la petición.',
})
@Controller()
export class GestionarJaulasYTarifasDeEstanciaController {
  constructor(
    @Inject(GESTIONAR_JAULAS_USE_CASE)
    private readonly jaulas: GestionarJaulasYTarifasDeEstanciaUseCase,
  ) {}

  @Get('admin/jaulas')
  @Roles('ADMIN_CLINICA')
  @documentar(
    'Lista las jaulas de una sede',
    200,
    { items: [{ ...JAULA, version: 1 }] },
    {
      400: 'DATOS_INVALIDOS',
    },
  )
  listarAdministrativas(@Query() { sedeId, incluirArchivadas }: FiltroJaulasAdminDto) {
    return this.jaulas.listarAdministrativas(sedeId, incluirArchivadas);
  }

  @Post('admin/jaulas')
  @Roles('ADMIN_CLINICA')
  @documentar(
    'Crea una jaula',
    201,
    { jaulaId: EJEMPLO_JAULA, version: 1 },
    {
      400: 'DATOS_INVALIDOS, TARIFA_INVALIDA',
      404: 'SEDE_NO_ENCONTRADA',
      409: 'JAULA_DUPLICADA',
    },
  )
  crear(@Body() { sedeId, ...campos }: CrearJaulaDto) {
    return this.jaulas.crear(sedeId, campos);
  }

  @Put('admin/jaulas/:jaulaId')
  @Roles('ADMIN_CLINICA')
  @documentarId()
  @documentar(
    'Edita una jaula',
    200,
    { version: 2 },
    {
      400: 'DATOS_INVALIDOS, TARIFA_INVALIDA',
      404: 'JAULA_NO_ENCONTRADA',
      409: 'JAULA_DUPLICADA, JAULA_OCUPADA, VERSION_EN_CONFLICTO',
    },
  )
  editar(@Param() { jaulaId }: ParametroJaulaDto, @Body() { version, ...campos }: EditarJaulaDto) {
    return this.jaulas.editar(jaulaId, version, campos);
  }

  @Patch('admin/jaulas/:jaulaId/estado')
  @Roles('ADMIN_CLINICA')
  @documentarId()
  @documentar(
    'Pone fuera de servicio, reactiva o archiva una jaula',
    200,
    { version: 2 },
    {
      400: 'DATOS_INVALIDOS',
      404: 'JAULA_NO_ENCONTRADA',
      409: 'JAULA_OCUPADA, VERSION_EN_CONFLICTO',
    },
  )
  cambiarEstado(
    @Param() { jaulaId }: ParametroJaulaDto,
    @Body() { version, estado }: CambiarEstadoJaulaDto,
  ) {
    return this.jaulas.cambiarEstado(jaulaId, version, estado);
  }

  @Get('admin/jaulas/:jaulaId/historial-tarifas')
  @Roles('ADMIN_CLINICA')
  @documentarId()
  @documentar(
    'Lista el historial de tarifas y categorías de impuesto, incluso de jaulas archivadas',
    200,
    {
      items: [
        {
          historialId: '66666666-6666-4666-8666-666666666666',
          tarifaAnterior: '80000.00',
          tarifaNueva: '90000.00',
          categoriaAnterior: 'GENERAL',
          categoriaNueva: 'GENERAL',
          cambiadoPor: '44444444-4444-4444-8444-444444444444',
          cambiadoEn: '2026-12-09T08:00:00-05:00',
        },
      ],
    },
    { 400: 'DATOS_INVALIDOS', 404: 'JAULA_NO_ENCONTRADA' },
  )
  listarHistorial(@Param() { jaulaId }: ParametroJaulaDto) {
    return this.jaulas.listarHistorial(jaulaId);
  }

  @Get('api/jaulas')
  @Roles('VETERINARIO', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader({
    name: 'X-Sede-Id',
    required: true,
    description: 'Sede activa incluida en el token.',
    schema: { type: 'string', format: 'uuid', example: EJEMPLO_SEDE },
  })
  @documentar(
    'Lista las jaulas de la sede activa para ingresos y traslados',
    200,
    { items: [JAULA] },
    {
      400: 'DATOS_INVALIDOS',
    },
    true,
  )
  listarOperativas(@Query() filtro: FiltroJaulasOperativasDto) {
    return this.jaulas.listarOperativas(filtro);
  }
}
