// Feature M1-012
// «Atención clínica · Consentimiento»: el veterinario registra el consentimiento firmado en el borrador
// de su atención y el consentimiento registrado se consulta para imprimirlo. La clínica y el
// veterinario salen del token, nunca del cuerpo. Ningún endpoint exige sede activa (el guard valida el
// rol). El controller solo traduce HTTP; el autor, la clínica y el estado se validan en el caso de uso
// (regla 6 de la plataforma). No hay endpoint para modificar ni borrar un consentimiento (FR-003).
import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AtencionNoEncontradaError } from '../../../../../domain/errors/atencion-no-encontrada.error';
import { ConsentimientoNoEncontradoError } from '../../../../../domain/errors/consentimiento-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  FIRMAR_CONSENTIMIENTO_INFORMADO_USE_CASE,
  type FirmarConsentimientoInformadoUseCase,
} from '../../../../../domain/ports/in/clinica/firmar-consentimiento-informado.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  ConsentimientoFirmadoDto,
  ConsentimientoImpresionDto,
  FirmarConsentimientoDto,
} from './firmar-consentimiento-informado.dto';

const ID_DE_ATENCION = new ParseUUIDPipe({
  exceptionFactory: () => new AtencionNoEncontradaError(),
});
const ID_DE_CONSENTIMIENTO = new ParseUUIDPipe({
  exceptionFactory: () => new ConsentimientoNoEncontradoError(),
});

@ApiTags('Atención clínica')
@ApiBearerAuth()
@Controller('api')
export class FirmarConsentimientoInformadoController {
  constructor(
    @Inject(FIRMAR_CONSENTIMIENTO_INFORMADO_USE_CASE)
    private readonly casoDeUso: FirmarConsentimientoInformadoUseCase,
  ) {}

  @Post('atenciones/:atencionId/consentimientos')
  @Roles('VETERINARIO')
  @ApiOperation({
    summary: 'Registra un consentimiento informado firmado',
    description:
      'Rol: VETERINARIO, solo el autor de la atención en BORRADOR. Guarda el texto aceptado, el firmante (el tutor o una persona autorizada, con nombre, documento y, si es autorizada, su relación con el tutor) y la firma (PNG en base64, hasta 200 KB) con la hora de la firma. No se modifica ni se borra: si hubo un error se registra otro. Una atención con un servicio que requiere consentimiento no se puede finalizar sin al menos uno (`CONSENTIMIENTO_REQUERIDO`, al finalizar).',
  })
  @ApiResponse({ status: 201, type: ConsentimientoFirmadoDto })
  @ApiResponse({
    status: 400,
    description: 'DATOS_INVALIDOS, DOCUMENTO_INVALIDO o FIRMA_INVALIDA (PNG de hasta 200 KB)',
  })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o NO_ES_AUTOR' })
  @ApiResponse({ status: 404, description: 'ATENCION_NO_ENCONTRADA o LINEA_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'ATENCION_NO_EDITABLE' })
  firmar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('atencionId', ID_DE_ATENCION) atencionId: string,
    @Body() cuerpo: FirmarConsentimientoDto,
  ) {
    return this.casoDeUso.firmar(actor, atencionId, cuerpo);
  }

  @Get('consentimientos/:consentimientoId')
  @Roles('VETERINARIO', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Consentimiento para imprimir',
    description:
      'Roles: VETERINARIO y ADMIN_CLINICA. Devuelve el texto aceptado, el firmante, la imagen de la firma (PNG en base64), la hora de la firma, la mascota, el tutor y el veterinario de la atención.',
  })
  @ApiResponse({ status: 200, type: ConsentimientoImpresionDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'CONSENTIMIENTO_NO_ENCONTRADO' })
  obtener(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('consentimientoId', ID_DE_CONSENTIMIENTO) consentimientoId: string,
  ) {
    return this.casoDeUso.obtenerParaImprimir(actor, consentimientoId);
  }
}
