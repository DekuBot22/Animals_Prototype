// Feature M3-014
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Allow } from 'class-validator';

/** Los datos se validan en el caso de uso, que da 400 `DATOS_INVALIDOS` con cada campo. */
export class AnularFacturaDto {
  @ApiProperty({
    enum: ['ERROR_EN_DATOS', 'ERROR_EN_COBRO', 'DEVOLUCION_TOTAL', 'OTRO'],
    example: 'ERROR_EN_COBRO',
  })
  @Allow()
  motivo!: unknown;

  @ApiProperty({ minLength: 10, maxLength: 500, example: 'Se cobró una consulta que no se hizo.' })
  @Allow()
  observacion!: unknown;

  @ApiPropertyOptional({
    default: true,
    description: 'Devuelve los cargos a pendientes. Una venta de mostrador los descarta siempre.',
  })
  @Allow()
  liberarCargos?: unknown;

  @ApiPropertyOptional({
    description:
      'Emite en el mismo paso la factura nueva con los mismos cargos. `adquiriente` tiene el ' +
      'formato de M3-010; sin él, el adquiriente es el tutor. No admite `liberarCargos` en falso ' +
      'ni las ventas de mostrador.',
    example: {
      adquiriente: {
        tipo: 'OTRO',
        tipoDocumento: 'NIT',
        numeroDocumento: '900123456',
        nombre: 'Patitas SAS',
      },
    },
  })
  @Allow()
  refacturar?: unknown;

  @ApiProperty({
    minimum: 1,
    example: 1,
    description: 'Versión de la factura que vio quien anula.',
  })
  @Allow()
  version!: unknown;
}
