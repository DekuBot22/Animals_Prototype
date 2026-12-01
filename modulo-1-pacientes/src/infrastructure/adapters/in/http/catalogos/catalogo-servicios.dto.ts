// Feature M1-007
// Consulta y respuestas HTTP del catálogo de servicios para otros módulos (S-M1-02). La respuesta
// trae solo los campos del contrato. El validador global rechaza los parámetros que no existen.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { LARGO_MAXIMO_NOMBRE_CATALOGO } from '../../../../../domain/model/catalogos/nombre-catalogo';
import {
  CATEGORIAS_DE_IMPUESTO,
  CATEGORIAS_DE_SERVICIO,
} from '../../../../../domain/model/catalogos/servicio-clinico';
import { PreciosPorTamanoDto } from './servicios.dto';

export class ConsultaCatalogoDeServiciosDto {
  @ApiPropertyOptional({
    example: 'true',
    description: '`true` solo los agendables, `false` solo los que no se agendan; sin él, todos.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  agendable?: boolean;

  @ApiPropertyOptional({ enum: CATEGORIAS_DE_SERVICIO })
  @IsOptional()
  @IsIn(CATEGORIAS_DE_SERVICIO)
  categoria?: string;

  @ApiPropertyOptional({ description: 'Texto que aparece en el código o en el nombre.' })
  @IsOptional()
  @IsString()
  @MaxLength(LARGO_MAXIMO_NOMBRE_CATALOGO)
  q?: string;
}

export class ServicioCatalogoDto {
  @ApiProperty() servicioId!: string;
  @ApiProperty({ example: 'CONS-GEN' }) codigo!: string;
  @ApiProperty({ example: 'Consulta general' }) nombre!: string;
  @ApiProperty({ enum: CATEGORIAS_DE_SERVICIO }) categoria!: string;
  @ApiProperty({ example: 30, description: 'Minutos que la agenda reserva.' }) duracionMin!: number;
  @ApiProperty() agendable!: boolean;
  @ApiProperty() requiereConsentimiento!: boolean;
  @ApiProperty({
    example: '60000.00',
    description:
      'Informativo: el precio que se cobra es el que se congela al finalizar la atención.',
  })
  precioBase!: string;
  @ApiProperty({ type: PreciosPorTamanoDto }) preciosPorTamano!: PreciosPorTamanoDto;
  @ApiProperty({ enum: CATEGORIAS_DE_IMPUESTO }) categoriaImpuesto!: string;
}

export class ListaCatalogoDeServiciosDto {
  @ApiProperty({ type: [ServicioCatalogoDto] }) items!: ServicioCatalogoDto[];
}
