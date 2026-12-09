// Feature M4-012
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { OrdenNoEncontradaError } from '../../../../../domain/errors/orden-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  GENERAR_ORDEN_DE_COMPRA_USE_CASE,
  type GenerarOrdenDeCompraUseCase,
} from '../../../../../domain/ports/in/compras/generar-orden-de-compra.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import { SedeActiva } from '../contexto/sede-activa.decorator';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  BorradorCreadoDto,
  BorradorOrdenDto,
  CancelarOrdenDto,
  ConsultaOrdenesDto,
  EditarOrdenDto,
  EnviarOrdenDto,
  EnvioDeOrdenDto,
  OrdenDeCompraDto,
  PaginaDeOrdenesDto,
  RecepcionDeOrdenDto,
  RecibirOrdenDto,
  SugerenciasDeCompraDto,
  SugerenciaOrdenDto,
} from './ordenes-compra.dto';

const IdDeOrden = () =>
  Param('ordenId', new ParseUUIDPipe({ exceptionFactory: () => new OrdenNoEncontradaError() }));

@ApiTags('Órdenes de compra')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
@ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
@Controller('api/ordenes-compra')
export class GenerarOrdenDeCompraController {
  constructor(
    @Inject(GENERAR_ORDEN_DE_COMPRA_USE_CASE)
    private readonly ordenes: GenerarOrdenDeCompraUseCase,
  ) {}

  @Get('sugerencia')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Sugiere cantidades por proveedor y sede',
    description:
      'Rol ADMIN_CLINICA. Consulta los productos bajo el mínimo de la sede indicada. La consulta no crea un borrador.',
  })
  @ApiResponse({ status: 200, type: SugerenciasDeCompraDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 404, description: 'PROVEEDOR_NO_ENCONTRADO' })
  sugerir(@UsuarioActual() actor: UsuarioAutenticado, @Query() consulta: SugerenciaOrdenDto) {
    return this.ordenes.sugerir(actor, consulta.proveedorId, consulta.sedeId);
  }

  @Post()
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Crea un borrador',
    description: 'Rol ADMIN_CLINICA. La sede del borrador debe estar en el token.',
  })
  @ApiResponse({ status: 201, type: BorradorCreadoDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS, ORDEN_SIN_ITEMS' })
  @ApiResponse({ status: 404, description: 'PROVEEDOR_NO_ENCONTRADO, PRODUCTO_NO_ENCONTRADO' })
  @ApiResponse({ status: 409, description: 'PROVEEDOR_INACTIVO' })
  crear(@UsuarioActual() actor: UsuarioAutenticado, @Body() borrador: BorradorOrdenDto) {
    return this.ordenes.crear(actor, borrador);
  }

  @Put(':ordenId')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Edita un borrador',
    description: 'Rol ADMIN_CLINICA. Requiere la versión actual de la orden.',
  })
  @ApiResponse({ status: 200, type: OrdenDeCompraDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS, ORDEN_SIN_ITEMS' })
  @ApiResponse({
    status: 404,
    description: 'ORDEN_NO_ENCONTRADA, PROVEEDOR_NO_ENCONTRADO, PRODUCTO_NO_ENCONTRADO',
  })
  @ApiResponse({
    status: 409,
    description: 'ORDEN_NO_EDITABLE, VERSION_EN_CONFLICTO, PROVEEDOR_INACTIVO',
  })
  editar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeOrden() ordenId: string,
    @Body() { version, ...borrador }: EditarOrdenDto,
  ) {
    return this.ordenes.editar(actor, ordenId.toLowerCase(), borrador, version);
  }

  @Post(':ordenId/envio')
  @HttpCode(200)
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Envía la orden o reintenta el correo',
    description:
      'Rol ADMIN_CLINICA. Para reenviar el correo pendiente, envíe la versión de la orden y reenviar=true.',
  })
  @ApiResponse({ status: 200, type: EnvioDeOrdenDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 404, description: 'ORDEN_NO_ENCONTRADA' })
  @ApiResponse({
    status: 409,
    description: 'ORDEN_NO_EDITABLE, PROVEEDOR_SIN_EMAIL, VERSION_EN_CONFLICTO',
  })
  enviar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeOrden() ordenId: string,
    @Body() cuerpo: EnviarOrdenDto,
  ) {
    return this.ordenes.enviar(actor, ordenId.toLowerCase(), cuerpo.version, cuerpo.reenviar);
  }

  @Post(':ordenId/cancelacion')
  @HttpCode(200)
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Cancela una orden',
    description: 'Rol ADMIN_CLINICA. Solo desde BORRADOR o ENVIADA. Requiere motivo y versión.',
  })
  @ApiResponse({ status: 200, type: OrdenDeCompraDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 404, description: 'ORDEN_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'ORDEN_NO_EDITABLE, VERSION_EN_CONFLICTO' })
  cancelar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeOrden() ordenId: string,
    @Body() cuerpo: CancelarOrdenDto,
  ) {
    return this.ordenes.cancelar(actor, ordenId.toLowerCase(), cuerpo.motivo, cuerpo.version);
  }

  @Post(':ordenId/recepciones')
  @Roles('AUX_FARMACIA', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader({
    name: 'X-Sede-Id',
    required: true,
    description: 'Sede activa del token, debe corresponder a la orden.',
  })
  @ApiOperation({
    summary: 'Registra una recepción',
    description:
      'Roles AUX_FARMACIA y ADMIN_CLINICA. Crea la entrada y actualiza la orden en una transacción. Admite la recepción si el proveedor se desactivó después del envío. Las cantidades superiores al pedido se devuelven con advertencia.',
  })
  @ApiResponse({
    status: 201,
    type: RecepcionDeOrdenDto,
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS, CANTIDAD_INVALIDA, LOTE_OBLIGATORIO' })
  @ApiResponse({ status: 404, description: 'ORDEN_NO_ENCONTRADA, PRODUCTO_NO_ENCONTRADO' })
  @ApiResponse({
    status: 409,
    description:
      'ORDEN_NO_EDITABLE, PRODUCTO_NO_ESTA_EN_LA_ORDEN, LOTE_VENCIDO, LOTE_CON_OTRO_VENCIMIENTO',
  })
  recibir(
    @UsuarioActual() actor: UsuarioAutenticado,
    @SedeActiva() sedeId: string,
    @IdDeOrden() ordenId: string,
    @Body() cuerpo: RecibirOrdenDto,
  ) {
    return this.ordenes.recibir(actor, sedeId, ordenId.toLowerCase(), cuerpo);
  }

  @Get()
  @Roles('ADMIN_CLINICA', 'AUX_FARMACIA')
  @ApiOperation({
    summary: 'Lista las órdenes accesibles',
    description:
      'Roles ADMIN_CLINICA y AUX_FARMACIA. Incluye ítems, cantidades recibidas y fechas en la zona horaria de la clínica.',
  })
  @ApiResponse({ status: 200, type: PaginaDeOrdenesDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  listar(@UsuarioActual() actor: UsuarioAutenticado, @Query() consulta: ConsultaOrdenesDto) {
    return this.ordenes.listar(actor, consulta);
  }
}
