// Feature M4-009
// «Recetas por dispensar»: listar (sin sede), ver el detalle con los lotes sugeridos y registrar la
// entrega (con la sede activa). Roles: el auxiliar de farmacia entrega; el administrador de clínica
// solo consulta. La clínica sale del token, nunca de la ruta. El controller solo traduce HTTP.
import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RecetaNoEncontradaError } from '../../../../../domain/errors/receta-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  DISPENSAR_RECETA_USE_CASE,
  type DispensarRecetaUseCase,
} from '../../../../../domain/ports/in/dispensacion/dispensar-receta.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import { SedeActiva } from '../contexto/sede-activa.decorator';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  ConsultaRecetasDto,
  DispensacionRegistradaDto,
  DispensarRecetaDto,
  PaginaRecetasDto,
  RecetaDetalleDto,
} from './dispensar-receta.dto';

/** Un identificador que no es un UUID no puede ser el de ninguna receta. */
const IdDeReceta = () =>
  Param('recetaId', new ParseUUIDPipe({ exceptionFactory: () => new RecetaNoEncontradaError() }));

const CABECERA_SEDE = {
  name: 'X-Sede-Id',
  required: true,
  description: 'Sede activa (debe estar en el token).',
};

@ApiTags('Recetas por dispensar')
@ApiBearerAuth()
@Controller()
export class DispensarRecetaController {
  constructor(
    @Inject(DISPENSAR_RECETA_USE_CASE) private readonly casoDeUso: DispensarRecetaUseCase,
  ) {}

  @Get('api/recetas-por-dispensar')
  @Roles('AUX_FARMACIA', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Lista las recetas por dispensar',
    description:
      'Roles: AUX_FARMACIA, ADMIN_CLINICA. No usa la sede activa. Solo las recetas «Pendiente» y «Parcial» que no han vencido (vence antes de hoy en la zona de la clínica = vencida; el día del vencimiento todavía se dispensa). Búsqueda `q` por código, mascota o documento del tutor; filtro `estado` = PENDIENTE o PARCIAL. Las que vencen primero, primero.',
  })
  @ApiResponse({ status: 200, type: PaginaRecetasDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (filtros o paginación)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  listar(@UsuarioActual() actor: UsuarioAutenticado, @Query() consulta: ConsultaRecetasDto) {
    return this.casoDeUso.listar(actor, consulta);
  }

  @Get('api/recetas-por-dispensar/:recetaId')
  @Roles('AUX_FARMACIA', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader(CABECERA_SEDE)
  @ApiOperation({
    summary: 'Detalle de una receta con los lotes sugeridos',
    description:
      'Roles: AUX_FARMACIA, ADMIN_CLINICA. Requiere `X-Sede-Id`. Por cada ítem: lo prescrito, lo dispensado, lo pendiente, si se puede dispensar y, para los productos con lote, los lotes vigentes de la sede en orden FEFO con lo que se sugiere sacar de cada uno (`cantidad`). Se puede ver una receta vencida o dispensada (con `vencida`).',
  })
  @ApiResponse({ status: 200, type: RecetaDetalleDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'RECETA_NO_ENCONTRADA' })
  detalle(
    @UsuarioActual() actor: UsuarioAutenticado,
    @SedeActiva() sedeId: string,
    @IdDeReceta() recetaId: string,
  ) {
    return this.casoDeUso.detalle(actor, sedeId, recetaId);
  }

  @Post('api/recetas-por-dispensar/:recetaId/dispensaciones')
  @Roles('AUX_FARMACIA')
  @RequiereSede()
  @ApiHeader(CABECERA_SEDE)
  @ApiOperation({
    summary: 'Registra una entrega de la receta',
    description:
      'Rol: AUX_FARMACIA. Requiere `X-Sede-Id`. Una línea por ítem y lote. Descuenta cada línea del lote (movimiento `SALIDA_DISPENSACION`), actualiza lo dispensado y el estado de la receta («Parcial» o «Dispensada») y publica `PRODUCTOS_DISPENSADOS` con el precio base y la categoría de impuesto vigentes, todo en una sola transacción: si algo falla, no se guarda nada. Si el lote no alcanza se entrega con una advertencia `EXISTENCIA_INSUFICIENTE` y el lote queda negativo. Un producto sin manejo de lote no lleva `loteId`. No se entrega de un lote vencido.',
  })
  @ApiResponse({ status: 201, type: DispensacionRegistradaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o CANTIDAD_INVALIDA' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'RECETA_NO_ENCONTRADA o ITEM_NO_ENCONTRADO' })
  @ApiResponse({
    status: 409,
    description:
      'RECETA_VENCIDA, RECETA_COMPLETA, ITEM_NO_DISPENSABLE, CANTIDAD_EXCEDE_PENDIENTE o LOTE_NO_VALIDO',
  })
  dispensar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @SedeActiva() sedeId: string,
    @IdDeReceta() recetaId: string,
    @Body() cuerpo: DispensarRecetaDto,
  ) {
    return this.casoDeUso.dispensar(actor, sedeId, recetaId, cuerpo);
  }
}
