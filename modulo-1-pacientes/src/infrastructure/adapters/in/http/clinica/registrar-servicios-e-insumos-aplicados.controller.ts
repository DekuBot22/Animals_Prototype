// Feature M1-010
// «Atención clínica · Servicios e insumos»: el veterinario agrega y quita servicios del catálogo e
// insumos de Farmacia (con la dosis si son vacunas) en una atención en borrador. Solo el insumo usa la
// sede activa (la consulta a Farmacia va con ella). La clínica y el veterinario salen del token, nunca
// del cuerpo. El controller solo traduce HTTP; el autor, la clínica y el estado se validan en el caso
// de uso (regla 6 de la plataforma).
import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AtencionNoEncontradaError } from '../../../../../domain/errors/atencion-no-encontrada.error';
import { LineaNoEncontradaError } from '../../../../../domain/errors/linea-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  REGISTRAR_SERVICIOS_E_INSUMOS_APLICADOS_USE_CASE,
  type RegistrarServiciosEInsumosAplicadosUseCase,
} from '../../../../../domain/ports/in/clinica/registrar-servicios-e-insumos-aplicados.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  AgregarInsumoDto,
  AgregarServicioDto,
  InsumoAgregadoDto,
  ServicioAgregadoDto,
} from './registrar-servicios-e-insumos-aplicados.dto';

const ID_DE_ATENCION = new ParseUUIDPipe({
  exceptionFactory: () => new AtencionNoEncontradaError(),
});
const ID_DE_LINEA = new ParseUUIDPipe({ exceptionFactory: () => new LineaNoEncontradaError() });

@ApiTags('Atención clínica')
@ApiBearerAuth()
@Controller('api/atenciones')
export class RegistrarServiciosEInsumosAplicadosController {
  constructor(
    @Inject(REGISTRAR_SERVICIOS_E_INSUMOS_APLICADOS_USE_CASE)
    private readonly casoDeUso: RegistrarServiciosEInsumosAplicadosUseCase,
  ) {}

  @Post(':atencionId/servicios')
  @HttpCode(201)
  @Roles('VETERINARIO')
  @ApiOperation({
    summary: 'Agrega un servicio del catálogo a la atención',
    description:
      'Rol: VETERINARIO, solo el autor de la atención en BORRADOR (no usa la sede activa). La línea copia código, nombre, categoría e impuesto del servicio; el precio queda sin definir y se congela al finalizar según el tamaño de la mascota. Un servicio archivado no se puede agregar. Funciona aunque Farmacia no responda.',
  })
  @ApiResponse({ status: 201, type: ServicioAgregadoDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o NO_ES_AUTOR' })
  @ApiResponse({ status: 404, description: 'ATENCION_NO_ENCONTRADA o SERVICIO_NO_ENCONTRADO' })
  @ApiResponse({ status: 409, description: 'ATENCION_NO_EDITABLE' })
  agregarServicio(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('atencionId', ID_DE_ATENCION) atencionId: string,
    @Body() cuerpo: AgregarServicioDto,
  ) {
    return this.casoDeUso.agregarServicio(actor, atencionId, cuerpo);
  }

  @Delete(':atencionId/servicios/:lineaId')
  @HttpCode(204)
  @Roles('VETERINARIO')
  @ApiOperation({
    summary: 'Quita un servicio de la atención',
    description: 'Rol: VETERINARIO, solo el autor de la atención en BORRADOR.',
  })
  @ApiResponse({ status: 204, description: 'Línea quitada' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o NO_ES_AUTOR' })
  @ApiResponse({ status: 404, description: 'ATENCION_NO_ENCONTRADA o LINEA_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'ATENCION_NO_EDITABLE' })
  quitarServicio(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('atencionId', ID_DE_ATENCION) atencionId: string,
    @Param('lineaId', ID_DE_LINEA) lineaId: string,
  ) {
    return this.casoDeUso.quitarServicio(actor, atencionId, lineaId);
  }

  @Post(':atencionId/insumos')
  @HttpCode(201)
  @Roles('VETERINARIO')
  @RequiereSede()
  @ApiHeader({ name: 'X-Sede-Id', required: true, description: 'Sede activa del veterinario.' })
  @ApiOperation({
    summary: 'Agrega un insumo o una vacuna a la atención',
    description:
      'Rol: VETERINARIO, solo el autor de la atención en BORRADOR; exige `X-Sede-Id`. Consulta a Farmacia (M4) el producto y sus lotes de la sede y copia en la línea nombre, código de lote, unidad, categoría, si es facturable, precio base e impuesto. Si el producto maneja lote, `loteId` es obligatorio y debe ser del producto, estar en la sede y no estar vencido; si no maneja lote, se agrega sin lote (`loteId` ausente o null) y el insumo viaja con `loteId` y `codigoLote` nulos. Una existencia insuficiente no bloquea: responde con la advertencia `EXISTENCIA_INSUFICIENTE`. Si el producto es una vacuna exige `dosisCodigo` del esquema de la especie de la mascota y propone la próxima dosis (hoy más el intervalo), que se puede ajustar a una fecha posterior a hoy. Si Farmacia no responde: 424 `FARMACIA_NO_DISPONIBLE` (los servicios se siguen agregando y el insumo se puede volver a agregar mientras sea un borrador).',
  })
  @ApiResponse({ status: 201, type: InsumoAgregadoDto })
  @ApiResponse({
    status: 400,
    description: 'DATOS_INVALIDOS, DOSIS_REQUERIDA o PROXIMA_DOSIS_INVALIDA',
  })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO, SEDE_NO_PERMITIDA o NO_ES_AUTOR' })
  @ApiResponse({
    status: 404,
    description: 'ATENCION_NO_ENCONTRADA o PRODUCTO_NO_ENCONTRADO',
  })
  @ApiResponse({
    status: 409,
    description: 'ATENCION_NO_EDITABLE, LOTE_NO_VALIDO o DOSIS_NO_CORRESPONDE',
  })
  @ApiResponse({ status: 424, description: 'FARMACIA_NO_DISPONIBLE' })
  agregarInsumo(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('atencionId', ID_DE_ATENCION) atencionId: string,
    @Body() cuerpo: AgregarInsumoDto,
  ) {
    return this.casoDeUso.agregarInsumo(actor, atencionId, cuerpo);
  }

  @Delete(':atencionId/insumos/:lineaId')
  @HttpCode(204)
  @Roles('VETERINARIO')
  @ApiOperation({
    summary: 'Quita un insumo o una vacuna de la atención',
    description: 'Rol: VETERINARIO, solo el autor de la atención en BORRADOR.',
  })
  @ApiResponse({ status: 204, description: 'Línea quitada' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o NO_ES_AUTOR' })
  @ApiResponse({ status: 404, description: 'ATENCION_NO_ENCONTRADA o LINEA_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'ATENCION_NO_EDITABLE' })
  quitarInsumo(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('atencionId', ID_DE_ATENCION) atencionId: string,
    @Param('lineaId', ID_DE_LINEA) lineaId: string,
  ) {
    return this.casoDeUso.quitarInsumo(actor, atencionId, lineaId);
  }
}
