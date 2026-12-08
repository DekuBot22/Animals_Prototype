// Feature M4-005
// «Existencias · Ajustar»: registra un ajuste (o un conteo físico) de un lote de la sede activa.
// Roles: auxiliar de farmacia y administrador de clínica. La clínica sale del token. El controller solo
// traduce HTTP. No hay rutas para editar ni borrar un ajuste: se compensa con otro.
import { Body, Controller, Get, Inject, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  REGISTRAR_AJUSTE_DE_INVENTARIO_USE_CASE,
  type RegistrarAjusteDeInventarioUseCase,
} from '../../../../../domain/ports/in/inventario/registrar-ajuste-de-inventario.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import { SedeActiva } from '../contexto/sede-activa.decorator';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  AjusteRegistradoDto,
  ConsultaLotesDeAjusteDto,
  LoteParaAjusteDto,
  RegistrarAjusteDto,
} from './ajustes.dto';

@ApiTags('Ajustes de inventario')
@ApiBearerAuth()
@Controller()
export class RegistrarAjusteDeInventarioController {
  constructor(
    @Inject(REGISTRAR_AJUSTE_DE_INVENTARIO_USE_CASE)
    private readonly casoDeUso: RegistrarAjusteDeInventarioUseCase,
  ) {}

  @Get('api/ajustes/lotes')
  @Roles('AUX_FARMACIA', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader({
    name: 'X-Sede-Id',
    required: true,
    description: 'Sede activa (debe estar en el token).',
  })
  @ApiOperation({
    summary: 'Lotes de un producto en la sede activa, incluidos los que están en 0',
    description:
      'Roles: AUX_FARMACIA, ADMIN_CLINICA. Requiere `X-Sede-Id`. Sirve a la ventana «Ajustar»: un conteo físico puede encontrar mercancía en un lote que el sistema tiene en 0 y la consulta de existencias (M4-004) no lo lista.',
  })
  @ApiResponse({ status: 200, type: [LoteParaAjusteDto] })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'PRODUCTO_NO_ENCONTRADO' })
  async lotes(
    @UsuarioActual() actor: UsuarioAutenticado,
    @SedeActiva() sedeId: string,
    @Query() consulta: ConsultaLotesDeAjusteDto,
  ) {
    return { items: await this.casoDeUso.lotesDelProducto(actor, sedeId, consulta.productoId) };
  }

  @Post('api/ajustes')
  @Roles('AUX_FARMACIA', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader({
    name: 'X-Sede-Id',
    required: true,
    description: 'Sede activa (debe estar en el token).',
  })
  @ApiOperation({
    summary: 'Registra un ajuste de inventario o un conteo físico',
    description:
      'Roles: AUX_FARMACIA, ADMIN_CLINICA. Requiere `X-Sede-Id`. Ajusta la existencia de un lote de la sede: `tipo` (POSITIVO o NEGATIVO) con `cantidad` > 0, o `cantidadContada` (conteo físico, el sistema calcula la diferencia). El motivo es obligatorio (CONTEO_FISICO, VENCIMIENTO, DANO, PERDIDA, DEVOLUCION_CLIENTE, CORRECCION, OTRO) y OTRO exige `observacion`. Un ajuste negativo no puede dejar el lote por debajo de cero. Deja un movimiento AJUSTE_POSITIVO o AJUSTE_NEGATIVO en el kardex con el motivo y el autor, en la misma transacción. Un ajuste no se edita ni se borra: se compensa con otro.',
  })
  @ApiResponse({ status: 201, type: AjusteRegistradoDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o CANTIDAD_INVALIDA' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'PRODUCTO_NO_ENCONTRADO o LOTE_NO_ENCONTRADO' })
  @ApiResponse({ status: 409, description: 'AJUSTE_EXCEDE_EXISTENCIA' })
  registrar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @SedeActiva() sedeId: string,
    @Body() cuerpo: RegistrarAjusteDto,
  ) {
    return this.casoDeUso.registrar(actor, sedeId, cuerpo);
  }
}
