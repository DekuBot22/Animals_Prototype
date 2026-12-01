// Feature M1-006
// Consulta y respuestas HTTP de S-M1-01 «Consultar paciente y tutor» (también documentan Swagger).
// Los campos son los del contrato `docs/contratos-integracion.md`; agregar uno no rompe a M2 ni a M3
// y quitarlo exige `v2` (NFR-002).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { TIPOS_DE_DOCUMENTO } from '../../../../../domain/model/registro/documento-identidad';
import { SEXOS, TAMANOS } from '../../../../../domain/model/registro/mascota';

export class ConsultaPacientesDto {
  @ApiPropertyOptional({
    description:
      'Nombre de mascota, nombre o documento del tutor, microchip o número de historia; al menos 2 caracteres; sin tildes ni mayúsculas.',
    example: '10823',
  })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ example: '1' })
  @IsOptional()
  @IsString()
  pagina?: string;

  @ApiPropertyOptional({ example: '20', description: 'De 1 a 100.' })
  @IsOptional()
  @IsString()
  tamanoPagina?: string;
}

export class EspecieDeFichaDto {
  @ApiProperty({ example: 'CANINO' }) codigo!: string;
  @ApiProperty({ example: 'Canino' }) nombre!: string;
}

export class AlertaDeFichaDto {
  @ApiProperty({ enum: ['ALERGIA', 'CONDICION_CRONICA', 'COMPORTAMIENTO'] }) tipo!: string;
  @ApiProperty({ example: 'Penicilina' }) texto!: string;
}

export class TutorDeResumenDto {
  @ApiProperty() tutorId!: string;
  @ApiProperty({ example: 'Ana Pérez' }) nombre!: string;
  @ApiProperty({ enum: TIPOS_DE_DOCUMENTO }) tipoDocumento!: string;
  @ApiProperty({ example: '1082345678' }) numeroDocumento!: string;
  @ApiProperty({ nullable: true, type: String, example: '3001234567' }) telefono!: string | null;
}

export class ResumenDePacienteDto {
  @ApiProperty() mascotaId!: string;
  @ApiProperty({ example: 'HC-000124' }) numeroHistoria!: string;
  @ApiProperty({ example: 'Luna' }) nombre!: string;
  @ApiProperty({ type: EspecieDeFichaDto }) especie!: EspecieDeFichaDto;
  @ApiProperty({ nullable: true, type: String, example: 'Labrador' }) raza!: string | null;
  @ApiProperty({ enum: TAMANOS }) tamano!: string;
  @ApiProperty({ enum: ['ACTIVA', 'FALLECIDA'] }) estado!: string;
  @ApiProperty({ type: TutorDeResumenDto }) tutor!: TutorDeResumenDto;
}

export class PaginaPacientesDto {
  @ApiProperty({ type: [ResumenDePacienteDto] }) items!: ResumenDePacienteDto[];
  @ApiProperty({ example: 1 }) pagina!: number;
  @ApiProperty({ example: 20 }) tamanoPagina!: number;
  @ApiProperty({ example: 1 }) total!: number;
}

export class MascotaDeFichaDto {
  @ApiProperty() mascotaId!: string;
  @ApiProperty({ example: 'HC-000124' }) numeroHistoria!: string;
  @ApiProperty({ example: 'Luna' }) nombre!: string;
  @ApiProperty({ type: EspecieDeFichaDto }) especie!: EspecieDeFichaDto;
  @ApiProperty({ nullable: true, type: String, example: 'Labrador' }) raza!: string | null;
  @ApiProperty({ enum: SEXOS }) sexo!: string;
  @ApiProperty({ nullable: true, type: String, example: '2023-05-14' }) fechaNacimiento!:
    | string
    | null;
  @ApiProperty({ enum: TAMANOS }) tamano!: string;
  @ApiProperty({ nullable: true, type: String, example: '12.00' }) pesoKg!: string | null;
  @ApiProperty() esterilizado!: boolean;
  @ApiProperty({ enum: ['ACTIVA', 'FALLECIDA'] }) estado!: string;
  @ApiProperty({ type: [AlertaDeFichaDto] }) alertas!: AlertaDeFichaDto[];
}

export class TutorDeFichaDto extends TutorDeResumenDto {
  @ApiProperty({ nullable: true, type: String, example: 'ana@example.com' }) email!: string | null;
  @ApiProperty() aceptaRecordatorios!: boolean;
}

export class FichaPacienteDto {
  @ApiProperty({ type: MascotaDeFichaDto }) mascota!: MascotaDeFichaDto;
  @ApiProperty({ type: TutorDeFichaDto }) tutor!: TutorDeFichaDto;
}

export class TutorFacturacionDto {
  @ApiProperty() tutorId!: string;
  @ApiProperty({ enum: TIPOS_DE_DOCUMENTO }) tipoDocumento!: string;
  @ApiProperty({ example: '1082345678' }) numeroDocumento!: string;
  @ApiProperty({ example: 'Ana Pérez' }) nombre!: string;
  @ApiProperty({ nullable: true, type: String }) email!: string | null;
  @ApiProperty({ nullable: true, type: String }) telefono!: string | null;
  @ApiProperty({ nullable: true, type: String }) direccion!: string | null;
  @ApiProperty({ nullable: true, type: String }) ciudad!: string | null;
  @ApiProperty() aceptaRecordatorios!: boolean;
}
