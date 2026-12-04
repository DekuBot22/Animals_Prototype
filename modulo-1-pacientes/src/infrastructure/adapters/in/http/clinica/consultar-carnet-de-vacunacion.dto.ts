// Feature M1-015
// Respuesta HTTP de «Consultar carnet de vacunación» (documenta Swagger).
import { ApiProperty } from '@nestjs/swagger';
import { ESTADOS_DE_DOSIS } from '../../../../../domain/model/clinica/carnet';

export class MascotaDelCarnetDto {
  @ApiProperty({ format: 'uuid' }) mascotaId!: string;
  @ApiProperty({ example: 'Luna' }) nombre!: string;
  @ApiProperty({ example: 'HC-000124' }) numeroHistoria!: string;
  @ApiProperty({ example: 'Canino' }) especie!: string;
  @ApiProperty({ example: 'Criollo', nullable: true, type: String }) raza!: string | null;
  @ApiProperty({ example: 'HEMBRA' }) sexo!: string;
  @ApiProperty({ example: '2024-03-10', nullable: true, type: String }) fechaNacimiento!:
    | string
    | null;
  @ApiProperty() fechaNacimientoEstimada!: boolean;
  @ApiProperty({ example: 'ACTIVA' }) estado!: string;
}

export class TutorDelCarnetDto {
  @ApiProperty({ format: 'uuid' }) tutorId!: string;
  @ApiProperty({ example: 'Ana Pérez' }) nombre!: string;
  @ApiProperty({ example: '3001234567', nullable: true, type: String }) telefono!: string | null;
}

export class VacunaAplicadaDelCarnetDto {
  @ApiProperty({ format: 'uuid' }) aplicacionId!: string;
  @ApiProperty({ example: '2026-12-01T10:30:00-05:00', description: 'Hora de la clínica.' })
  fecha!: string;
  @ApiProperty({ example: 'Triple canina' }) vacuna!: string;
  @ApiProperty({ example: 'REFUERZO' }) dosisCodigo!: string;
  @ApiProperty({ example: 'Refuerzo anual' }) dosisNombre!: string;
  @ApiProperty({ example: 'L-2027-009' }) codigoLote!: string;
  @ApiProperty({ example: 'Dra. Laura Gómez' }) veterinario!: string;
  @ApiProperty({ example: '2027-12-01', nullable: true, type: String }) proximaDosisFecha!:
    | string
    | null;
}

export class DosisPendienteDto {
  @ApiProperty({ example: 'DOSIS_3' }) dosisCodigo!: string;
  @ApiProperty({ example: 'Tercera dosis' }) dosisNombre!: string;
  @ApiProperty({
    example: '2026-12-20',
    nullable: true,
    type: String,
    description: 'Nula si la mascota no tiene fecha de nacimiento.',
  })
  fechaSugerida!: string | null;
  @ApiProperty({ enum: ESTADOS_DE_DOSIS }) estado!: string;
}

export class CarnetDeVacunacionDto {
  @ApiProperty({ type: MascotaDelCarnetDto }) mascota!: MascotaDelCarnetDto;
  @ApiProperty({ type: TutorDelCarnetDto }) tutor!: TutorDelCarnetDto;
  @ApiProperty({
    type: [VacunaAplicadaDelCarnetDto],
    description: 'De la más antigua a la más reciente.',
  })
  aplicadas!: VacunaAplicadaDelCarnetDto[];
  @ApiProperty({ type: [DosisPendienteDto] }) pendientes!: DosisPendienteDto[];
  @ApiProperty({ description: 'Verdadero si no hay dosis próximas ni vencidas.' }) alDia!: boolean;
}
