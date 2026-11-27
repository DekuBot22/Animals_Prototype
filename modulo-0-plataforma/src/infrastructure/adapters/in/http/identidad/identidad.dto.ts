// Feature M0-001
// Cuerpos y respuestas HTTP de identidad (también documentan Swagger).
import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class IniciarSesionDto {
  @ApiProperty({ example: 'ana@patitas.co' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Contrasena123' })
  @IsString()
  @IsNotEmpty()
  contrasena!: string;
}

export class CanjearCodigoDto {
  @ApiProperty({ description: 'Código de un solo uso (60 s) recibido en la URL de retorno.' })
  @IsString()
  @IsNotEmpty()
  codigo!: string;
}

export class AutorizarQueryDto {
  @ApiProperty({
    description: 'URL a la que se devuelve al usuario; debe estar en APPS_PERMITIDAS.',
    example: 'https://m2.clinica.example/',
  })
  @IsString()
  @IsNotEmpty()
  volverA!: string;
}

export class CambiarContrasenaDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  contrasenaActual!: string;

  @ApiProperty({ description: 'Al menos 10 caracteres, una letra y un número.' })
  @IsString()
  @IsNotEmpty()
  contrasenaNueva!: string;
}

export class UsuarioDeSesionDto {
  @ApiProperty() usuarioId!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty({ nullable: true, description: 'Nulo para el SUPERADMIN.' }) clinicaId!:
    | string
    | null;
  @ApiProperty({ type: [String] }) roles!: string[];
  @ApiProperty({ type: [String] }) sedes!: string[];
  @ApiProperty() debeCambiarContrasena!: boolean;
}

export class RespuestaSesionDto {
  @ApiProperty({ description: 'JWT RS256 de 60 minutos.' }) tokenAcceso!: string;
  @ApiProperty({ example: 'Bearer' }) tipo!: 'Bearer';
  @ApiProperty({ example: '2026-12-01T16:30:00-05:00' }) expiraEn!: string;
  @ApiProperty({ type: UsuarioDeSesionDto }) usuario!: UsuarioDeSesionDto;
}

export class UsuarioActualDto {
  @ApiProperty() usuarioId!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ nullable: true }) clinicaId!: string | null;
  @ApiProperty({ type: [String] }) roles!: string[];
  @ApiProperty({ type: [String] }) sedes!: string[];
  @ApiProperty({ example: 'America/Bogota' }) zonaHoraria!: string;
  @ApiProperty() debeCambiarContrasena!: boolean;
}

export class ClaveJwkDto {
  @ApiProperty({ example: 'RSA' }) kty!: string;
  @ApiProperty({ example: 'vet-dev-1' }) kid!: string;
  @ApiProperty({ example: 'sig' }) use!: 'sig';
  @ApiProperty({ example: 'RS256' }) alg!: 'RS256';
  @ApiProperty() n!: string;
  @ApiProperty() e!: string;
}

export class JwksDto {
  @ApiProperty({ type: [ClaveJwkDto] }) keys!: ClaveJwkDto[];
}
