// Feature M3-003
import { ApiProperty } from '@nestjs/swagger';
import { Allow } from 'class-validator';

// El pipe rechaza campos extra. Las invariantes y sus errores se validan en el dominio.
export class AnioFestivosDto {
  @ApiProperty({ type: 'integer', minimum: 2020, maximum: 2100, example: 2027 })
  @Allow()
  anio!: number;
}
export class AgregarFestivoDto {
  @ApiProperty({
    format: 'date',
    example: '2027-02-10',
    description: 'Fecha local de 2020 a 2100.',
  })
  @Allow()
  fecha!: string;
  @ApiProperty({ minLength: 1, maxLength: 100, example: 'Fiesta local' })
  @Allow()
  nombre!: string;
}
