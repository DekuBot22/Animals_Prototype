// Feature M2-004
import { Controller, Get, Inject, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  CONSULTAR_CATALOGO_DE_SERVICIOS_M1,
  type ConsultarCatalogoDeServiciosM1UseCase,
} from '../../../../../domain/ports/in/citas/consultar-catalogo-de-servicios-m1.use-case';
import { Roles } from '../../../../auth/decoradores';

class ConsultaServiciosDto {
  @ApiPropertyOptional({
    type: Boolean,
    default: true,
    description: 'Filtra los servicios por condición de agendable.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean({ message: 'Use true o false.' })
  agendable?: boolean;

  @ApiPropertyOptional({
    example: 'consulta',
    maxLength: 100,
    description: 'Código o nombre del servicio.',
  })
  @IsOptional()
  @IsString({ message: 'Escriba texto para buscar.' })
  @MaxLength(100, { message: 'Escriba hasta 100 caracteres.' })
  q?: string;
}

@ApiTags('Pacientes en Agenda')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'UUID de seguimiento de la petición.',
})
@Controller('api/pacientes/servicios')
export class ConsultarCatalogoDeServiciosM1Controller {
  constructor(
    @Inject(CONSULTAR_CATALOGO_DE_SERVICIOS_M1)
    private readonly casoDeUso: ConsultarCatalogoDeServiciosM1UseCase,
  ) {}

  @Get()
  @Roles('RECEPCIONISTA', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Lista los servicios de Pacientes para Agenda',
    description:
      'Roles: RECEPCIONISTA, ADMIN_CLINICA. Cada servicio incluye su duración en minutos.',
  })
  @ApiResponse({
    status: 200,
    content: {
      'application/json': {
        example: {
          items: [
            {
              servicioId: '9b0e7a68-f9ae-4783-9d03-0b7c19103ded',
              codigo: 'CONS-GEN',
              nombre: 'Consulta general',
              duracionMin: 30,
            },
          ],
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 424, description: 'PACIENTES_NO_DISPONIBLE' })
  listar(@Query() consulta: ConsultaServiciosDto) {
    return this.casoDeUso.listarServicios(consulta);
  }
}
