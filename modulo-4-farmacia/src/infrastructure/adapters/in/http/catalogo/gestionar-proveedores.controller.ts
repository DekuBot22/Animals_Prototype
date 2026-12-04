// Feature M4-001
// «Proveedores»: listar (auxiliar de farmacia y administrador) y crear, editar, inactivar y
// reactivar (solo el administrador). No depende de la sede activa. La clínica sale del token,
// nunca de la ruta. El controller solo traduce HTTP.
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
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ProveedorNoEncontradoError } from '../../../../../domain/errors/proveedor-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  GESTIONAR_PROVEEDORES_USE_CASE,
  type GestionarProveedoresUseCase,
} from '../../../../../domain/ports/in/catalogo/gestionar-proveedores.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  ConsultaProveedoresDto,
  CrearProveedorDto,
  EditarProveedorDto,
  PaginaProveedoresDto,
  ProveedorCreadoDto,
  ProveedorDto,
} from './proveedores.dto';

/** Un identificador que no es un UUID no puede ser el de ningún proveedor. */
const IdDeProveedor = () =>
  Param(
    'proveedorId',
    new ParseUUIDPipe({ exceptionFactory: () => new ProveedorNoEncontradoError() }),
  );

@ApiTags('Proveedores')
@ApiBearerAuth()
@Controller()
export class GestionarProveedoresController {
  constructor(
    @Inject(GESTIONAR_PROVEEDORES_USE_CASE) private readonly casoDeUso: GestionarProveedoresUseCase,
  ) {}

  @Get('api/proveedores')
  @Roles('AUX_FARMACIA', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Lista proveedores',
    description:
      'Roles: AUX_FARMACIA, ADMIN_CLINICA (no usa la sede activa). Filtros `q` (razón social, contacto o NIT) y `activo`. El auxiliar de farmacia solo recibe los proveedores activos (los que se ofrecen para entradas y órdenes); el administrador recibe todos o filtra. Cada proveedor trae su `version`.',
  })
  @ApiResponse({ status: 200, type: PaginaProveedoresDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (filtros o paginación)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  listar(@UsuarioActual() actor: UsuarioAutenticado, @Query() consulta: ConsultaProveedoresDto) {
    return this.casoDeUso.listar(actor, consulta);
  }

  @Post('admin/proveedores')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Crea proveedor',
    description:
      'Rol: ADMIN_CLINICA. El NIT se envía sin puntos y con su dígito de verificación aparte; es único en la clínica. El proveedor nace activo. Con correo, queda listo para recibir órdenes de compra.',
  })
  @ApiResponse({ status: 201, type: ProveedorCreadoDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o NIT_INVALIDO' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 409, description: 'PROVEEDOR_DUPLICADO' })
  crear(@UsuarioActual() actor: UsuarioAutenticado, @Body() cuerpo: CrearProveedorDto) {
    return this.casoDeUso.crear(actor, cuerpo);
  }

  @Put('admin/proveedores/:proveedorId')
  @HttpCode(200)
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Edita, inactiva o reactiva un proveedor',
    description:
      'Rol: ADMIN_CLINICA. Reemplaza los datos; `activo` falso inactiva (no se ofrece para entradas ni órdenes nuevas, su historial se conserva) y verdadero reactiva. Un proveedor no se borra. Exige la `version` leída.',
  })
  @ApiResponse({ status: 200, type: ProveedorDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o NIT_INVALIDO' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'PROVEEDOR_NO_ENCONTRADO' })
  @ApiResponse({ status: 409, description: 'PROVEEDOR_DUPLICADO o VERSION_EN_CONFLICTO' })
  editar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeProveedor() proveedorId: string,
    @Body() cuerpo: EditarProveedorDto,
  ) {
    return this.casoDeUso.editar(actor, proveedorId, cuerpo);
  }
}
