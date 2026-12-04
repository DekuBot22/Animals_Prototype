// Feature M1-013
// Feature M1-014
// «Historia clínica»: la línea de tiempo clínica de una mascota, de solo lectura. Roles: veterinario y
// administrador de la clínica (la recepción usa el carnet, M1-015). No exige sede activa; el guard
// valida el rol. La clínica sale del token. El controller solo traduce HTTP.
import { Controller, Get, Inject, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { MascotaNoEncontradaError } from '../../../../../domain/errors/mascota-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  CONSULTAR_HISTORIA_CLINICA_USE_CASE,
  type ConsultarHistoriaClinicaUseCase,
} from '../../../../../domain/ports/in/clinica/consultar-historia-clinica.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import { ConsultaHistoriaClinicaDto, HistoriaClinicaDto } from './consultar-historia-clinica.dto';

/** Un identificador que no es un UUID no puede ser el de ninguna mascota. */
const ID_DE_MASCOTA = new ParseUUIDPipe({
  exceptionFactory: () => new MascotaNoEncontradaError(),
});

@ApiTags('Historia clínica')
@ApiBearerAuth()
@Controller('api')
export class ConsultarHistoriaClinicaController {
  constructor(
    @Inject(CONSULTAR_HISTORIA_CLINICA_USE_CASE)
    private readonly casoDeUso: ConsultarHistoriaClinicaUseCase,
  ) {}

  @Get('mascotas/:mascotaId/historia')
  @Roles('VETERINARIO', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Línea de tiempo de la historia clínica',
    description:
      'Roles: VETERINARIO y ADMIN_CLINICA (la recepción usa el carnet de vacunación); no usa la sede activa. Atenciones finalizadas, vacunas aplicadas, recetas emitidas y consentimientos firmados de la mascota, de más reciente a más antigua, paginados (máximo 100 por página), más la curva de peso. Filtra por `tipo` y por un rango de días de la clínica (`desde`, `hasta`, ambos incluidos). Cada atención trae sus adendas (`adendas`, con autor y hora). Nunca incluye borradores. La historia sigue al animal aunque cambie de tutor y una mascota fallecida sigue disponible. Es de solo lectura.',
  })
  @ApiResponse({ status: 200, type: HistoriaClinicaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (tipo, fechas o paginación)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'MASCOTA_NO_ENCONTRADA' })
  consultar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('mascotaId', ID_DE_MASCOTA) mascotaId: string,
    @Query() consulta: ConsultaHistoriaClinicaDto,
  ) {
    return this.casoDeUso.consultar(actor, mascotaId, consulta);
  }
}
