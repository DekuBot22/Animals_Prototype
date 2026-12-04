// Feature M1-014
// Cuerpo y respuesta HTTP de «Agregar adenda» (también documentan Swagger). El validador global rechaza
// los campos que no existen (400 DATOS_INVALIDOS); la regla del texto (10 a 2000 caracteres) es del
// dominio (`adenda.ts`).
import { ApiProperty } from '@nestjs/swagger';
import { IsDefined } from 'class-validator';

export class AgregarAdendaDto {
  @ApiProperty({
    example: 'El peso correcto es 12,8 kg',
    minLength: 10,
    maxLength: 2000,
    description:
      'La aclaración o corrección, de 10 a 2000 caracteres (sin contar espacios de los extremos).',
  })
  @IsDefined()
  texto!: unknown;
}

export class AdendaAgregadaDto {
  @ApiProperty({ format: 'uuid' }) adendaId!: string;
  @ApiProperty({
    example: '2026-12-02T09:15:00-05:00',
    description: 'Hora de la base de datos al guardar, con la zona de la clínica.',
  })
  creadaEn!: string;
}
