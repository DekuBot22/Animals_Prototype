// Feature M4-002
// «Productos»: catálogo del administrador (crear, editar, archivar, historial de precios y stock
// mínimo por sede). Solo `ADMIN_CLINICA`; no depende de la sede activa. La clínica y las sedes salen
// del token, nunca de la ruta. El controller solo traduce HTTP.
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ProductoNoEncontradoError } from '../../../../../domain/errors/producto-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  GESTIONAR_PRODUCTOS_USE_CASE,
  type GestionarProductosUseCase,
} from '../../../../../domain/ports/in/catalogo/gestionar-productos.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  ArchivarProductoDto,
  ConsultaProductosDto,
  CrearProductoDto,
  DefinirStockMinimoDto,
  EditarProductoDto,
  HistorialDePreciosDto,
  PaginaProductosDto,
  ProductoCreadoDto,
  ProductoDto,
} from './productos.dto';

/** Un identificador que no es un UUID no puede ser el de ningún producto. */
const IdDeProducto = () =>
  Param(
    'productoId',
    new ParseUUIDPipe({ exceptionFactory: () => new ProductoNoEncontradoError() }),
  );

@ApiTags('Productos')
@ApiBearerAuth()
@Controller('admin/productos')
export class GestionarProductosController {
  constructor(
    @Inject(GESTIONAR_PRODUCTOS_USE_CASE) private readonly casoDeUso: GestionarProductosUseCase,
  ) {}

  @Get()
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Catálogo completo',
    description:
      'Rol: ADMIN_CLINICA (no usa la sede activa). Filtros `q` (código, nombre o presentación), `categoria` e `incluirArchivados` (por defecto solo activos). Cada producto trae su `version` y sus mínimos por sede. Importes como texto decimal.',
  })
  @ApiResponse({ status: 200, type: PaginaProductosDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (filtros o paginación)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  listar(@UsuarioActual() actor: UsuarioAutenticado, @Query() consulta: ConsultaProductosDto) {
    return this.casoDeUso.listar(actor, consulta);
  }

  @Post()
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Crea producto',
    description:
      'Rol: ADMIN_CLINICA. El código es único en la clínica. Medicamento y vacuna siempre manejan lote; el medicamento requiere receta por defecto. El producto nace activo y su precio queda como primera fila del historial.',
  })
  @ApiResponse({ status: 201, type: ProductoCreadoDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o PRECIO_INVALIDO' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'PROVEEDOR_NO_ENCONTRADO' })
  @ApiResponse({ status: 409, description: 'CODIGO_PRODUCTO_DUPLICADO' })
  crear(@UsuarioActual() actor: UsuarioAutenticado, @Body() cuerpo: CrearProductoDto) {
    return this.casoDeUso.crear(actor, cuerpo);
  }

  @Put(':productoId')
  @HttpCode(200)
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Edita producto (el código no se edita)',
    description:
      'Rol: ADMIN_CLINICA. Reemplaza los datos editables. Un cambio de precio o de categoría de impuesto queda en el historial; lo ya informado no cambia. Con movimientos no se cambia el manejo de lote ni la unidad. Exige la `version` leída.',
  })
  @ApiResponse({ status: 200, type: ProductoDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o PRECIO_INVALIDO' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'PRODUCTO_NO_ENCONTRADO o PROVEEDOR_NO_ENCONTRADO' })
  @ApiResponse({ status: 409, description: 'CAMBIO_NO_PERMITIDO o VERSION_EN_CONFLICTO' })
  editar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeProducto() productoId: string,
    @Body() cuerpo: EditarProductoDto,
  ) {
    return this.casoDeUso.editar(actor, productoId, cuerpo);
  }

  @Patch(':productoId/archivar')
  @HttpCode(200)
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Archiva el producto',
    description:
      'Rol: ADMIN_CLINICA. Archivar no borra: el producto deja de ofrecerse y su kardex se conserva. Exige la `version` leída.',
  })
  @ApiResponse({ status: 200, type: ProductoDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'PRODUCTO_NO_ENCONTRADO' })
  @ApiResponse({ status: 409, description: 'VERSION_EN_CONFLICTO' })
  archivar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeProducto() productoId: string,
    @Body() cuerpo: ArchivarProductoDto,
  ) {
    return this.casoDeUso.archivar(actor, productoId, cuerpo);
  }

  @Get(':productoId/historial-precios')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Historial de precios',
    description:
      'Rol: ADMIN_CLINICA. Cada cambio de precio o de categoría de impuesto, del más reciente al más antiguo; la primera fila es el alta.',
  })
  @ApiResponse({ status: 200, type: HistorialDePreciosDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'PRODUCTO_NO_ENCONTRADO' })
  historial(@UsuarioActual() actor: UsuarioAutenticado, @IdDeProducto() productoId: string) {
    return this.casoDeUso.historialDePrecios(actor, productoId);
  }

  @Put(':productoId/stock-minimo')
  @HttpCode(200)
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Define el stock mínimo por sede',
    description:
      'Rol: ADMIN_CLINICA. `items` = `{ sedeId, stockMinimo }`; cada sede debe estar entre las sedes del token (si no, 403 SEDE_NO_PERMITIDA). Las sedes no enviadas conservan su mínimo. Guardar sube la versión del producto.',
  })
  @ApiResponse({ status: 200, type: ProductoDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'PRODUCTO_NO_ENCONTRADO' })
  @ApiResponse({ status: 409, description: 'VERSION_EN_CONFLICTO' })
  definirStockMinimo(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeProducto() productoId: string,
    @Body() cuerpo: DefinirStockMinimoDto,
  ) {
    return this.casoDeUso.definirStockMinimo(actor, productoId, cuerpo);
  }
}
