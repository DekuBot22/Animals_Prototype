// Feature M3-001
import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Allow,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsString,
  ValidateBy,
  ValidateIf,
} from 'class-validator';
import {
  AMBIENTES,
  type Ambiente,
} from '../../../../../domain/model/configuracion/configuracion-fiscal';
import {
  TIPOS_DOCUMENTO,
  type TipoDocumento,
} from '../../../../../domain/model/configuracion/numeracion';
import {
  CATEGORIAS_CONFIGURABLES,
  type CategoriaConfigurable,
} from '../../../../../domain/model/configuracion/tarifa-impuesto';
import { esFechaYmd } from '../../../../../domain/model/shared/fechas';

function texto() {
  return IsString({ message: 'Ingrese un texto.' });
}

function opcion(opciones: readonly string[]) {
  return IsIn(opciones, { message: 'Seleccione una de las opciones disponibles.' });
}

function indicador() {
  return IsBoolean({ message: 'Indique sí o no.' });
}

function siPresente() {
  return ValidateIf((_objeto, valor: unknown) => valor !== undefined);
}

function fecha() {
  return ValidateBy({
    name: 'fechaFiscal',
    validator: { validate: esFechaYmd, defaultMessage: () => 'Ingrese una fecha válida.' },
  });
}

function fechaOpcional(ejemplo: string) {
  return applyDecorators(
    ApiPropertyOptional({ type: String, format: 'date', example: ejemplo }),
    siPresente(),
    fecha(),
  );
}

export const EJEMPLO_EMISOR = {
  razonSocial: 'Clínica Patitas SAS',
  nit: '800197268',
  digitoVerificacion: '4',
  responsableIva: true,
  direccion: 'Calle 1 # 2-30',
  ciudad: 'Bogotá',
  telefono: '6015550100',
  email: 'facturacion@patitas.example',
  facturacionElectronicaActiva: false,
  ambiente: 'PRUEBAS',
};

export class GuardarEmisorDto {
  @ApiProperty({ example: EJEMPLO_EMISOR.razonSocial, maxLength: 200 })
  @texto()
  razonSocial!: string;
  @ApiProperty({ example: EJEMPLO_EMISOR.nit, pattern: '^[1-9]\\d{0,14}$' }) @Allow() nit!: string;
  @ApiProperty({ example: EJEMPLO_EMISOR.digitoVerificacion, pattern: '^\\d$' })
  @Allow()
  digitoVerificacion!: string;
  @ApiProperty({ example: true }) @indicador() responsableIva!: boolean;
  @ApiProperty({ example: EJEMPLO_EMISOR.direccion, maxLength: 250 }) @texto() direccion!: string;
  @ApiProperty({ example: EJEMPLO_EMISOR.ciudad, maxLength: 100 }) @texto() ciudad!: string;
  @ApiProperty({ example: EJEMPLO_EMISOR.telefono, maxLength: 40 }) @texto() telefono!: string;
  @ApiProperty({ example: EJEMPLO_EMISOR.email, format: 'email', maxLength: 254 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsEmail({ ignore_max_length: true }, { message: 'Ingrese un correo electrónico válido.' })
  email!: string;
  @ApiProperty({ example: false }) @indicador() facturacionElectronicaActiva!: boolean;
  @ApiProperty({ enum: AMBIENTES, example: 'PRUEBAS' }) @opcion(AMBIENTES) ambiente!: Ambiente;
  @ApiPropertyOptional({
    type: 'integer',
    example: 1,
    description: 'Obligatoria al editar un emisor existente.',
  })
  @siPresente()
  @IsInt({ message: 'Ingrese un número entero.' })
  version?: number;
}

export class GuardarTarifaDto {
  @ApiProperty({ enum: CATEGORIAS_CONFIGURABLES, example: 'GENERAL' })
  @opcion(CATEGORIAS_CONFIGURABLES)
  categoria!: CategoriaConfigurable;

  @ApiProperty({
    example: '19.00',
    description: 'Texto decimal de 0 a 100, con hasta dos decimales.',
  })
  @texto()
  porcentaje!: string;

  @ApiProperty({ format: 'date', example: '2027-01-01' })
  @fecha()
  vigenteDesde!: string;
}

export class RegistrarNumeracionDto {
  @ApiProperty({ enum: TIPOS_DOCUMENTO, example: 'FACTURA' })
  @opcion(TIPOS_DOCUMENTO)
  tipoDocumento!: TipoDocumento;

  @ApiProperty({ example: 'FE', pattern: '^[A-Z]{1,4}$' })
  @texto()
  prefijo!: string;

  @ApiPropertyOptional({
    example: '18764000001',
    pattern: '^\\d{1,20}$',
    description: 'Obligatorio para Factura.',
  })
  @siPresente()
  @texto()
  numeroResolucion?: string;

  @fechaOpcional('2026-12-14') fechaResolucion?: string;

  @ApiProperty({ type: 'integer', example: 1, minimum: 1, maximum: Number.MAX_SAFE_INTEGER })
  @IsNumber({}, { message: 'Ingrese un número.' })
  rangoDesde!: number;

  @ApiProperty({ type: 'integer', example: 5000, minimum: 1, maximum: Number.MAX_SAFE_INTEGER })
  @IsNumber({}, { message: 'Ingrese un número.' })
  rangoHasta!: number;

  @fechaOpcional('2026-12-14') vigenteDesde?: string;

  @fechaOpcional('2027-12-14') vigenteHasta?: string;

  @ApiPropertyOptional({
    description:
      'Obligatoria para Factura con facturación electrónica activa. Sin espacios al inicio ni al final.',
    minLength: 1,
    maxLength: 200,
    writeOnly: true,
  })
  @siPresente()
  @texto()
  claveTecnica?: string;
}
