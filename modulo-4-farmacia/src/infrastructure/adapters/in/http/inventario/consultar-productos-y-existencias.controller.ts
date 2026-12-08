// Feature M4-006
// Servicio S-M4-01 «Consultar productos y existencias»: dos consultas de solo lectura en la sede
// activa para veterinario, cajero, auxiliar de farmacia y administrador (y para M1-008 y M3-007, que
// llaman con el token del usuario). La clínica sale del token. El controller solo traduce HTTP.
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_USE_CASE,
  type ConsultarProductosYExistenciasUseCase,
} from '../../../../../domain/ports/in/inventario/consultar-productos-y-existencias.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import { SedeActiva } from '../contexto/sede-activa.decorator';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  ConsultaProductosYExistenciasDto,
  PaginaProductosConExistenciaDto,
  ProductoConExistenciaDto,
} from './consultar-productos-y-existencias.dto';

const CABECERA_SEDE = {
  name: 'X-Sede-Id',
  required: true,
  description: 'Sede de la que se informa la existencia (debe estar en el token).',
};

@ApiTags('Productos y existencias (S-M4-01)')
@ApiBearerAuth()
@Controller('api/productos')
export class ConsultarProductosYExistenciasController {
  constructor(
    @Inject(CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_USE_CASE)
    private readonly casoDeUso: ConsultarProductosYExistenciasUseCase,
  ) {}

  @Get()
  @Roles('VETERINARIO', 'CAJERO', 'AUX_FARMACIA', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader(CABECERA_SEDE)
  @ApiOperation({
    summary: 'S-M4-01: consultar productos y existencias',
    description:
      'Roles: VETERINARIO, CAJERO, AUX_FARMACIA, ADMIN_CLINICA. Requiere `X-Sede-Id`. Solo productos activos, por nombre. `existenciaSede` es la suma de los lotes NO vencidos de la sede (puede ser negativa); `lotes` trae los no vencidos en orden FEFO y al final los de cantidad 0 o negativa; nunca incluye vencidos. Filtros: `q`, `categoria`, `soloConExistencia` (por defecto `false`), `pagina`, `tamanoPagina` (máximo 100). Importes y cantidades como texto decimal. Ejemplo: `GET /api/productos?q=amox`.',
  })
  @ApiResponse({ status: 200, type: PaginaProductosConExistenciaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (filtros o paginación)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  consultar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @SedeActiva() sedeId: string,
    @Query() consulta: ConsultaProductosYExistenciasDto,
  ) {
    return this.casoDeUso.consultar(actor, sedeId, consulta);
  }

  @Get(':productoId')
  @Roles('VETERINARIO', 'CAJERO', 'AUX_FARMACIA', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader(CABECERA_SEDE)
  @ApiOperation({
    summary: 'S-M4-01: consultar un producto con su existencia',
    description:
      'Roles: VETERINARIO, CAJERO, AUX_FARMACIA, ADMIN_CLINICA. Requiere `X-Sede-Id`. Mismos campos que un item de la lista. 404 `PRODUCTO_NO_ENCONTRADO` si no existe en la clínica, está archivado o el identificador no es un uuid.',
  })
  @ApiResponse({ status: 200, type: ProductoConExistenciaDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'PRODUCTO_NO_ENCONTRADO' })
  detalle(
    @UsuarioActual() actor: UsuarioAutenticado,
    @SedeActiva() sedeId: string,
    @Param('productoId') productoId: string,
  ) {
    return this.casoDeUso.detalle(actor, sedeId, productoId);
  }
}
