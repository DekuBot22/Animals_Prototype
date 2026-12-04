// Feature M4-003
// «Entradas de mercancía»: registrar y listar (en la sede activa) y ver el detalle. Roles:
// auxiliar de farmacia y administrador de clínica. La clínica sale del token, nunca de la ruta. El
// controller solo traduce HTTP.
import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { EntradaNoEncontradaError } from '../../../../../domain/errors/entrada-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  REGISTRAR_ENTRADA_DE_MERCANCIA_USE_CASE,
  type RegistrarEntradaDeMercanciaUseCase,
} from '../../../../../domain/ports/in/inventario/registrar-entrada-de-mercancia.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import { SedeActiva } from '../contexto/sede-activa.decorator';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  ConsultaEntradasDto,
  EntradaDetalleDto,
  EntradaRegistradaDto,
  PaginaEntradasDto,
  RegistrarEntradaDto,
} from './entradas.dto';

/** Un identificador que no es un UUID no puede ser el de ninguna entrada. */
const IdDeEntrada = () =>
  Param('entradaId', new ParseUUIDPipe({ exceptionFactory: () => new EntradaNoEncontradaError() }));

const CABECERA_SEDE = {
  name: 'X-Sede-Id',
  required: true,
  description: 'Sede activa (debe estar en el token).',
};

@ApiTags('Entradas de mercancía')
@ApiBearerAuth()
@Controller()
export class RegistrarEntradaDeMercanciaController {
  constructor(
    @Inject(REGISTRAR_ENTRADA_DE_MERCANCIA_USE_CASE)
    private readonly casoDeUso: RegistrarEntradaDeMercanciaUseCase,
  ) {}

  @Post('api/entradas')
  @Roles('AUX_FARMACIA', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader(CABECERA_SEDE)
  @ApiOperation({
    summary: 'Registra una entrada de mercancía',
    description:
      'Roles: AUX_FARMACIA, ADMIN_CLINICA. Requiere `X-Sede-Id`. Por cada ítem crea o aumenta el lote de la sede y deja un movimiento `ENTRADA` en el kardex con su costo y el saldo resultante, todo en una sola transacción (si un ítem se rechaza, no queda nada). Los productos que no manejan lote van al lote técnico `SIN-LOTE`. Una entrada no se edita: un error se corrige con un ajuste.',
  })
  @ApiResponse({ status: 201, type: EntradaRegistradaDto })
  @ApiResponse({
    status: 400,
    description: 'DATOS_INVALIDOS, CANTIDAD_INVALIDA o LOTE_OBLIGATORIO',
  })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'PROVEEDOR_NO_ENCONTRADO o PRODUCTO_NO_ENCONTRADO' })
  @ApiResponse({
    status: 409,
    description: 'PROVEEDOR_INACTIVO, LOTE_VENCIDO o LOTE_CON_OTRO_VENCIMIENTO',
  })
  registrar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @SedeActiva() sedeId: string,
    @Body() cuerpo: RegistrarEntradaDto,
  ) {
    return this.casoDeUso.registrar(actor, sedeId, cuerpo);
  }

  @Get('api/entradas')
  @Roles('AUX_FARMACIA', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader(CABECERA_SEDE)
  @ApiOperation({
    summary: 'Lista las entradas de la sede',
    description:
      'Roles: AUX_FARMACIA, ADMIN_CLINICA. Requiere `X-Sede-Id`. Filtros `desde` y `hasta` (días locales de la clínica, ambos incluidos) y `proveedorId`. Más recientes primero.',
  })
  @ApiResponse({ status: 200, type: PaginaEntradasDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (filtros o paginación)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  listar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @SedeActiva() sedeId: string,
    @Query() consulta: ConsultaEntradasDto,
  ) {
    return this.casoDeUso.listar(actor, sedeId, consulta);
  }

  @Get('api/entradas/:entradaId')
  @Roles('AUX_FARMACIA', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Detalle de una entrada',
    description:
      'Roles: AUX_FARMACIA, ADMIN_CLINICA. No usa la sede activa; solo se ven las entradas de las sedes del token. Trae los ítems con su lote, cantidad, costo y subtotal.',
  })
  @ApiResponse({ status: 200, type: EntradaDetalleDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'ENTRADA_NO_ENCONTRADA' })
  detalle(@UsuarioActual() actor: UsuarioAutenticado, @IdDeEntrada() entradaId: string) {
    return this.casoDeUso.detalle(actor, entradaId);
  }
}
