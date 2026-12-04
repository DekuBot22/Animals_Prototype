// Feature M1-015
// «Carnet de vacunación»: vacunas aplicadas y dosis pendientes de una mascota, de solo lectura.
// Roles: recepción, veterinario y administrador de la clínica; no exige sede activa. La clínica sale
// del token. El controller solo traduce HTTP.
import { Controller, Get, Inject, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { MascotaNoEncontradaError } from '../../../../../domain/errors/mascota-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  CONSULTAR_CARNET_DE_VACUNACION_USE_CASE,
  type ConsultarCarnetDeVacunacionUseCase,
} from '../../../../../domain/ports/in/clinica/consultar-carnet-de-vacunacion.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import { CarnetDeVacunacionDto } from './consultar-carnet-de-vacunacion.dto';

/** Un identificador que no es un UUID no puede ser el de ninguna mascota. */
const ID_DE_MASCOTA = new ParseUUIDPipe({
  exceptionFactory: () => new MascotaNoEncontradaError(),
});

@ApiTags('Carnet de vacunación')
@ApiBearerAuth()
@Controller('api')
export class ConsultarCarnetDeVacunacionController {
  constructor(
    @Inject(CONSULTAR_CARNET_DE_VACUNACION_USE_CASE)
    private readonly casoDeUso: ConsultarCarnetDeVacunacionUseCase,
  ) {}

  @Get('mascotas/:mascotaId/carnet')
  @Roles('RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Carnet de vacunación de una mascota',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO y ADMIN_CLINICA; no usa la sede activa. Devuelve los datos de la mascota y del tutor, las vacunas aplicadas (fecha, vacuna, dosis, lote, veterinario y próxima dosis, de la más antigua a la más reciente) y las dosis pendientes del esquema de su especie con su fecha sugerida y su estado: `VENCIDA` si la fecha sugerida ya pasó, `PROXIMA` si cae dentro de los próximos 30 días y `AL_DIA` si falta más. La primera dosis se sugiere en nacimiento + edad mínima del esquema; cada siguiente, en la fecha de la dosis anterior + su intervalo. Sin fecha de nacimiento la primera dosis sale sin fecha sugerida y `PROXIMA`. `alDia` es verdadero cuando no hay dosis próximas ni vencidas. «Hoy» es el día local de la clínica. Sin esquema para la especie solo salen las vacunas aplicadas. No incluye diagnósticos ni otros datos clínicos. Es de solo lectura.',
  })
  @ApiResponse({ status: 200, type: CarnetDeVacunacionDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'MASCOTA_NO_ENCONTRADA' })
  consultar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('mascotaId', ID_DE_MASCOTA) mascotaId: string,
  ) {
    return this.casoDeUso.consultar(actor, mascotaId);
  }
}
