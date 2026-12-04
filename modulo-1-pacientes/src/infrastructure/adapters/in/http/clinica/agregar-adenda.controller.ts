// Feature M1-014
// «Atención finalizada · Adenda»: un veterinario agrega una aclaración a una atención finalizada. La
// clínica y el autor salen del token. No exige sede activa (el guard valida el rol). El controller solo
// traduce HTTP; el estado de la atención y el texto se validan en el caso de uso (regla 6 de la
// plataforma). No hay endpoint para editar ni borrar una adenda (FR-003).
import { Body, Controller, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AtencionNoEncontradaError } from '../../../../../domain/errors/atencion-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  AGREGAR_ADENDA_USE_CASE,
  type AgregarAdendaUseCase,
} from '../../../../../domain/ports/in/clinica/agregar-adenda.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import { AdendaAgregadaDto, AgregarAdendaDto } from './agregar-adenda.dto';

/** Un identificador que no es un UUID no puede ser el de ninguna atención. */
const ID_DE_ATENCION = new ParseUUIDPipe({
  exceptionFactory: () => new AtencionNoEncontradaError(),
});

@ApiTags('Historia clínica')
@ApiBearerAuth()
@Controller('api')
export class AgregarAdendaController {
  constructor(@Inject(AGREGAR_ADENDA_USE_CASE) private readonly casoDeUso: AgregarAdendaUseCase) {}

  @Post('atenciones/:atencionId/adendas')
  @Roles('VETERINARIO')
  @ApiOperation({
    summary: 'Agrega una adenda a una atención finalizada',
    description:
      'Rol: VETERINARIO (cualquiera de la clínica, no solo el autor de la atención); no usa la sede activa. Solo atenciones FINALIZADAS: un borrador se edita directamente. Guarda el texto (10 a 2000 caracteres) con el autor del token y la hora de la base de datos. La atención original no cambia, no se publica ningún aviso y la adenda no se puede editar ni borrar: un error se corrige con otra adenda. Aparece debajo de la atención en la historia clínica.',
  })
  @ApiResponse({ status: 201, type: AdendaAgregadaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (texto de 10 a 2000 caracteres)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'ATENCION_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'ADENDA_SOLO_FINALIZADA' })
  agregar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('atencionId', ID_DE_ATENCION) atencionId: string,
    @Body() cuerpo: AgregarAdendaDto,
  ) {
    return this.casoDeUso.agregar(actor, atencionId, cuerpo);
  }
}
