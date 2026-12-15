// Feature M3-003
import {
  applyDecorators,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { isUUID } from 'class-validator';
import { FestivoNoEncontradoError } from '../../../../../domain/errors/festivo-no-encontrado.error';
import {
  GESTIONAR_CALENDARIO_DE_FESTIVOS,
  type GestionarCalendarioDeFestivosUseCase,
} from '../../../../../domain/ports/in/configuracion/gestionar-calendario-de-festivos.use-case';
import { Roles } from '../../../../auth/decoradores';
import { AgregarFestivoDto, AnioFestivosDto } from './festivos.dto';

const ejemplo = {
  id: 'e58d6a72-254d-48b7-8bf1-f828670e9c45',
  fecha: '2027-02-10',
  nombre: 'Fiesta local',
  origen: 'MANUAL',
};
function documentar(summary: string, status: number, example?: object) {
  return applyDecorators(
    ApiOperation({
      summary,
      description: 'Solo ADMIN_CLINICA. Usa la clínica del token y no requiere sede activa.',
    }),
    ApiResponse({
      status,
      ...(example
        ? { content: { 'application/json': { example } } }
        : { description: 'Festivo eliminado.' }),
    }),
    ApiResponse({ status: 401, description: 'NO_AUTENTICADO' }),
    ApiResponse({ status: 403, description: 'PROHIBIDO' }),
  );
}

@ApiTags('Calendario de festivos')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'Identificador para seguir la petición.',
})
@Controller('admin/festivos')
@Roles('ADMIN_CLINICA')
export class GestionarCalendarioDeFestivosController {
  constructor(
    @Inject(GESTIONAR_CALENDARIO_DE_FESTIVOS)
    private readonly calendario: GestionarCalendarioDeFestivosUseCase,
  ) {}
  @Get()
  @ApiQuery({
    name: 'anio',
    schema: { type: 'integer', minimum: 2020, maximum: 2100, example: 2027 },
  })
  @documentar('Lista los festivos del año por fecha', 200, { items: [ejemplo] })
  @ApiResponse({ status: 400, description: 'ANIO_INVALIDO' })
  listar(@Query('anio') anio: unknown) {
    return this.calendario.listar(
      typeof anio === 'string' && /^\d{4}$/.test(anio) ? Number(anio) : NaN,
    );
  }

  @Post('cargar-colombia')
  @HttpCode(200)
  @documentar('Carga las fechas que faltan del calendario de Colombia', 200, {
    creados: 18,
    existentes: 0,
  })
  @ApiResponse({ status: 400, description: 'ANIO_INVALIDO, DATOS_INVALIDOS' })
  cargar(@Body() datos: AnioFestivosDto) {
    return this.calendario.cargarColombia(datos.anio);
  }

  @Post()
  @documentar('Agrega un festivo manual', 201, ejemplo)
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 409, description: 'FESTIVO_DUPLICADO' })
  agregar(@Body() datos: AgregarFestivoDto) {
    return this.calendario.agregar(datos);
  }

  @Delete(':festivoId')
  @HttpCode(204)
  @ApiParam({ name: 'festivoId', format: 'uuid', example: ejemplo.id })
  @documentar('Quita un festivo manual o calculado', 204)
  @ApiResponse({ status: 404, description: 'FESTIVO_NO_ENCONTRADO' })
  quitar(@Param('festivoId') id: string) {
    if (!isUUID(id)) throw new FestivoNoEncontradoError();
    return this.calendario.quitar(id.toLowerCase());
  }
}
