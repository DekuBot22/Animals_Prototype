// Feature M4-004
// «Existencias y kardex»: dos consultas de la sede activa para el auxiliar de farmacia y el
// administrador. La clínica sale del token. El controller solo traduce HTTP.
import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  CONSULTAR_EXISTENCIAS_Y_KARDEX_USE_CASE,
  type ConsultarExistenciasYKardexUseCase,
} from '../../../../../domain/ports/in/inventario/consultar-existencias-y-kardex.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import { SedeActiva } from '../contexto/sede-activa.decorator';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  ConsultaExistenciasDto,
  ConsultaKardexDto,
  PaginaExistenciasDto,
  PaginaKardexDto,
} from './existencias-kardex.dto';

const CABECERA_SEDE = {
  name: 'X-Sede-Id',
  required: true,
  description: 'Sede activa (debe estar en el token).',
};

@ApiTags('Existencias y kardex')
@ApiBearerAuth()
@Controller()
export class ConsultarExistenciasYKardexController {
  constructor(
    @Inject(CONSULTAR_EXISTENCIAS_Y_KARDEX_USE_CASE)
    private readonly casoDeUso: ConsultarExistenciasYKardexUseCase,
  ) {}

  @Get('api/existencias')
  @Roles('AUX_FARMACIA', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader(CABECERA_SEDE)
  @ApiOperation({
    summary: 'Existencias de la sede por producto y lote',
    description:
      'Roles: AUX_FARMACIA, ADMIN_CLINICA. Requiere `X-Sede-Id`. `existencia` es la suma de los lotes NO vencidos de la sede, incluidos los negativos y el lote técnico `SIN-LOTE`. `lotes` trae primero los vigentes en orden FEFO y al final los vencidos (`vencido: true`), que no suman; un lote con saldo negativo lleva `negativo: true`. Vencido = fecha anterior a hoy en la zona de la clínica (el día del vencimiento todavía sirve). Los lotes en 0 no se listan. Filtros: `q`, `categoria`, `soloBajoMinimo`. Ejemplo: `GET /api/existencias?q=amox&soloBajoMinimo=true`.',
  })
  @ApiResponse({ status: 200, type: PaginaExistenciasDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (filtros o paginación)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  existencias(
    @UsuarioActual() actor: UsuarioAutenticado,
    @SedeActiva() sedeId: string,
    @Query() consulta: ConsultaExistenciasDto,
  ) {
    return this.casoDeUso.existencias(actor, sedeId, consulta);
  }

  @Get('api/kardex')
  @Roles('AUX_FARMACIA', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader(CABECERA_SEDE)
  @ApiOperation({
    summary: 'Kardex de un producto en la sede',
    description:
      'Roles: AUX_FARMACIA, ADMIN_CLINICA. Requiere `X-Sede-Id`. `productoId`, `desde` y `hasta` (días locales de la clínica, ambos incluidos; como máximo 365 días de diferencia) son obligatorios; `loteId` es opcional. Del más antiguo al más reciente: tipo, origen, cantidad con signo y saldo del lote. Ejemplo: `GET /api/kardex?productoId=…&desde=2026-12-01&hasta=2026-12-31`.',
  })
  @ApiResponse({ status: 200, type: PaginaKardexDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (filtros, rango mayor de un año)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'PRODUCTO_NO_ENCONTRADO' })
  kardex(
    @UsuarioActual() actor: UsuarioAutenticado,
    @SedeActiva() sedeId: string,
    @Query() consulta: ConsultaKardexDto,
  ) {
    return this.casoDeUso.kardex(actor, sedeId, consulta);
  }
}
