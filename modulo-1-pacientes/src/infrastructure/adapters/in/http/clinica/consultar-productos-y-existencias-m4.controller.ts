// Feature M1-008
// Proxy de M1 hacia Farmacia (S-M4-01) para las pantallas de atención: busca productos y trae un
// producto con sus lotes de la sede, en nombre del veterinario. El controller solo traduce HTTP;
// el token y la sede los reenvía el cliente HTTP desde el contexto de la petición.
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4_USE_CASE,
  type ConsultarProductosYExistenciasM4UseCase,
} from '../../../../../domain/ports/in/clinica/consultar-productos-y-existencias-m4.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import {
  ConsultaDeProductosDto,
  ListaDeProductosDto,
  ProductoDisponibleDto,
} from './productos-farmacia.dto';

@ApiTags('Productos y existencias de Farmacia (M4)')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Sede-Id',
  required: true,
  description: 'Sede en la que trabaja el veterinario; se reenvía a Farmacia.',
})
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'UUID para seguir la petición entre módulos; se reenvía a Farmacia.',
})
@Controller('api/farmacia/productos')
export class ConsultarProductosYExistenciasM4Controller {
  constructor(
    @Inject(CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4_USE_CASE)
    private readonly casoDeUso: ConsultarProductosYExistenciasM4UseCase,
  ) {}

  @Get()
  @Roles('VETERINARIO')
  @RequiereSede()
  @ApiOperation({
    summary: 'Busca productos de Farmacia para la pantalla de atención (llama a S-M4-01)',
    description:
      'Rol: VETERINARIO; exige `X-Sede-Id`. `q` de al menos 2 caracteres; `categoria` opcional (MEDICAMENTO, VACUNA, INSUMO). Devuelve los campos de S-M4-01 con los lotes de la sede en orden FEFO. Farmacia es la dueña del precio. Si Farmacia no responde a tiempo, falla o responde algo fuera del contrato: 424 FARMACIA_NO_DISPONIBLE.',
  })
  @ApiResponse({ status: 200, type: ListaDeProductosDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 424, description: 'FARMACIA_NO_DISPONIBLE' })
  buscar(@Query() consulta: ConsultaDeProductosDto) {
    return this.casoDeUso.buscar(consulta);
  }

  @Get(':productoId')
  @Roles('VETERINARIO')
  @RequiereSede()
  @ApiOperation({
    summary: 'Producto de Farmacia con sus lotes de la sede (llama a S-M4-01)',
    description:
      'Rol: VETERINARIO; exige `X-Sede-Id`. Los mismos campos de un elemento de la búsqueda. Un producto que no existe en Farmacia responde 404 PRODUCTO_NO_ENCONTRADO (sin reintentar); una falla de Farmacia, 424 FARMACIA_NO_DISPONIBLE.',
  })
  @ApiResponse({ status: 200, type: ProductoDisponibleDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'PRODUCTO_NO_ENCONTRADO' })
  @ApiResponse({ status: 424, description: 'FARMACIA_NO_DISPONIBLE' })
  obtener(@Param('productoId') productoId: string) {
    return this.casoDeUso.obtener(productoId);
  }
}
