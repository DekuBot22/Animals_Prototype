// Feature M1-007
// S-M1-02 «Consultar catálogo de servicios»: dos consultas de solo lectura que usa la agenda de M2
// (duración de cada servicio) y las pantallas de M1, con el token del usuario. Roles: recepción,
// veterinaria y administración de la clínica. No depende de la sede activa. La clínica sale del
// token. El controller solo traduce HTTP y cumple el contrato al pie de la letra.
import { Controller, Get, Inject, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ServicioNoEncontradoError } from '../../../../../domain/errors/servicio-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  CONSULTAR_CATALOGO_DE_SERVICIOS_USE_CASE,
  type ConsultarCatalogoDeServiciosUseCase,
} from '../../../../../domain/ports/in/catalogos/consultar-catalogo-de-servicios.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  ConsultaCatalogoDeServiciosDto,
  ListaCatalogoDeServiciosDto,
  ServicioCatalogoDto,
} from './catalogo-servicios.dto';

/** Un identificador que no es un UUID no puede ser el de ningún servicio. */
const IdDeServicio = () =>
  Param(
    'servicioId',
    new ParseUUIDPipe({ exceptionFactory: () => new ServicioNoEncontradoError() }),
  );

const ROLES = ['RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA'] as const;

@ApiTags('Consultar catálogo de servicios (S-M1-02)')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Modulo-Cliente',
  required: false,
  description: 'Módulo que consulta (AGENDA...); informativa.',
  example: 'AGENDA',
})
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'UUID para seguir la petición entre módulos; se devuelve en la respuesta.',
})
@Controller('api/servicios')
export class ConsultarCatalogoDeServiciosController {
  constructor(
    @Inject(CONSULTAR_CATALOGO_DE_SERVICIOS_USE_CASE)
    private readonly casoDeUso: ConsultarCatalogoDeServiciosUseCase,
  ) {}

  @Get()
  @Roles(...ROLES)
  @ApiOperation({
    summary: 'Catálogo de servicios activos (S-M1-02)',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA (no usa la sede activa). Solo servicios activos, por nombre y sin paginar. Filtros opcionales `agendable` (true/false), `categoria` y `q` (código o nombre). La agenda de M2 usa `agendable=true` y `duracionMin`. El precio es informativo: el que se cobra es el congelado al finalizar la atención.',
  })
  @ApiResponse({ status: 200, type: ListaCatalogoDeServiciosDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  listar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Query() consulta: ConsultaCatalogoDeServiciosDto,
  ) {
    return this.casoDeUso.listar(actor, consulta);
  }

  @Get(':servicioId')
  @Roles(...ROLES)
  @ApiOperation({
    summary: 'Un servicio activo del catálogo (S-M1-02)',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA. Los mismos campos de un elemento de la lista. Un servicio archivado, inexistente o de otra clínica responde 404 SERVICIO_NO_ENCONTRADO.',
  })
  @ApiResponse({ status: 200, type: ServicioCatalogoDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'SERVICIO_NO_ENCONTRADO (no existe o está archivado)' })
  obtener(@UsuarioActual() actor: UsuarioAutenticado, @IdDeServicio() servicioId: string) {
    return this.casoDeUso.obtener(actor, servicioId);
  }
}
