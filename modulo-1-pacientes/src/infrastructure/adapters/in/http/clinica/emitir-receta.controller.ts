// Feature M1-011
// «Atención clínica · Receta»: el veterinario arma o reemplaza la receta en el borrador de su atención,
// la quita, y la receta emitida se consulta para imprimirla. La clínica y el veterinario salen del
// token, nunca del cuerpo. Ningún endpoint exige sede activa (el guard valida el rol). El controller solo traduce HTTP; el autor, la clínica y el estado se validan en el caso de uso
// (regla 6 de la plataforma). La receta no se emite aquí: se emite al finalizar la atención (M1-009).
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AtencionNoEncontradaError } from '../../../../../domain/errors/atencion-no-encontrada.error';
import { RecetaNoEncontradaError } from '../../../../../domain/errors/receta-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  EMITIR_RECETA_USE_CASE,
  type EmitirRecetaUseCase,
} from '../../../../../domain/ports/in/clinica/emitir-receta.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import { RecetaGuardadaDto, RecetaImpresionDto, ReemplazarRecetaDto } from './emitir-receta.dto';

const ID_DE_ATENCION = new ParseUUIDPipe({
  exceptionFactory: () => new AtencionNoEncontradaError(),
});
const ID_DE_RECETA = new ParseUUIDPipe({ exceptionFactory: () => new RecetaNoEncontradaError() });

@ApiTags('Atención clínica')
@ApiBearerAuth()
@Controller('api')
export class EmitirRecetaController {
  constructor(@Inject(EMITIR_RECETA_USE_CASE) private readonly casoDeUso: EmitirRecetaUseCase) {}

  @Put('atenciones/:atencionId/receta')
  @Roles('VETERINARIO')
  @ApiOperation({
    summary: 'Crea o reemplaza la receta en borrador de la atención',
    description:
      'Rol: VETERINARIO, solo el autor de la atención en BORRADOR. Reemplaza vencimiento (`venceEnDias`, 1 a 90, por defecto 30), observaciones e ítems; exige al menos un ítem (descripción, cantidad mayor que 0, unidad e indicaciones; el producto del catálogo es opcional) y la versión de la atención. La receta no recibe consecutivo aquí: lo recibe al finalizar la atención. El `productoId` es el que eligió el buscador de medicamentos (Farmacia, M1-008); sin él el medicamento es externo y Farmacia no lo dispensa. Exige que el token del veterinario traiga su tarjeta profesional.',
  })
  @ApiResponse({ status: 200, type: RecetaGuardadaDto })
  @ApiResponse({
    status: 400,
    description: 'DATOS_INVALIDOS, RECETA_SIN_ITEMS o VENCIMIENTO_RECETA_INVALIDO',
  })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o NO_ES_AUTOR' })
  @ApiResponse({ status: 404, description: 'ATENCION_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'ATENCION_NO_EDITABLE o VERSION_EN_CONFLICTO' })
  reemplazar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('atencionId', ID_DE_ATENCION) atencionId: string,
    @Body() cuerpo: ReemplazarRecetaDto,
  ) {
    return this.casoDeUso.reemplazar(actor, atencionId, cuerpo);
  }

  @Delete('atenciones/:atencionId/receta')
  @HttpCode(204)
  @Roles('VETERINARIO')
  @ApiOperation({
    summary: 'Quita la receta del borrador',
    description:
      'Rol: VETERINARIO, solo el autor de la atención en BORRADOR. Una atención sin receta responde 204 igual. Una receta emitida no se quita: la atención ya está finalizada.',
  })
  @ApiResponse({ status: 204, description: 'Receta quitada' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o NO_ES_AUTOR' })
  @ApiResponse({ status: 404, description: 'ATENCION_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'ATENCION_NO_EDITABLE' })
  quitar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('atencionId', ID_DE_ATENCION) atencionId: string,
  ) {
    return this.casoDeUso.quitar(actor, atencionId);
  }

  @Get('recetas/:recetaId')
  @Roles('VETERINARIO', 'RECEPCIONISTA', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Receta emitida para imprimir',
    description:
      'Roles: VETERINARIO, RECEPCIONISTA y ADMIN_CLINICA. Devuelve consecutivo, mascota, tutor, medicamentos, indicaciones, vencimiento y la tarjeta profesional del veterinario. Una receta en borrador no se imprime: responde 404.',
  })
  @ApiResponse({ status: 200, type: RecetaImpresionDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'RECETA_NO_ENCONTRADA' })
  obtener(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('recetaId', ID_DE_RECETA) recetaId: string,
  ) {
    return this.casoDeUso.obtenerParaImprimir(actor, recetaId);
  }
}
