// Feature M1-002
// «Servicios y tarifas»: catálogo de servicios clínicos con su precio base. Todo es solo de
// ADMIN_CLINICA y no depende de la sede activa. La clínica sale del token, nunca de la ruta. El
// controller solo traduce HTTP.
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ServicioNoEncontradoError } from '../../../../../domain/errors/servicio-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  GESTIONAR_SERVICIOS_Y_PRECIO_BASE_USE_CASE,
  type GestionarServiciosYPrecioBaseUseCase,
} from '../../../../../domain/ports/in/catalogos/gestionar-servicios-y-precio-base.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  ArchivarServicioDto,
  ConsultaServiciosDto,
  CrearServicioDto,
  EditarServicioDto,
  ListaHistorialDto,
  PaginaServiciosDto,
  ServicioDto,
} from './servicios.dto';

/** Un identificador que no es un UUID no puede ser el de ningún servicio. */
const IdDeServicio = () =>
  Param(
    'servicioId',
    new ParseUUIDPipe({ exceptionFactory: () => new ServicioNoEncontradoError() }),
  );

@ApiTags('Servicios y tarifas')
@ApiBearerAuth()
@Controller('admin/servicios')
export class GestionarServiciosYPrecioBaseController {
  constructor(
    @Inject(GESTIONAR_SERVICIOS_Y_PRECIO_BASE_USE_CASE)
    private readonly casoDeUso: GestionarServiciosYPrecioBaseUseCase,
  ) {}

  @Get()
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Catálogo de servicios',
    description:
      'Rol: ADMIN_CLINICA (no usa la sede activa). Por defecto solo los no archivados; con `incluirArchivados=true` también los archivados. Filtros `q` (código o nombre) y `categoria`. Cada servicio trae su `version`.',
  })
  @ApiResponse({ status: 200, type: PaginaServiciosDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  listar(@UsuarioActual() actor: UsuarioAutenticado, @Query() consulta: ConsultaServiciosDto) {
    return this.casoDeUso.listar(actor, consulta);
  }

  @Post()
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Crea un servicio',
    description:
      'Rol: ADMIN_CLINICA. Nace activo. El código es único entre los servicios no archivados. Los importes van como texto decimal. Un servicio de CIRUGIA nace con `requiereConsentimiento = true` si no se indica otra cosa.',
  })
  @ApiResponse({ status: 201, type: ServicioDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o PRECIO_INVALIDO' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 409, description: 'CODIGO_SERVICIO_DUPLICADO' })
  crear(@UsuarioActual() actor: UsuarioAutenticado, @Body() cuerpo: CrearServicioDto) {
    return this.casoDeUso.crear(actor, cuerpo);
  }

  @Put(':servicioId')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Edita un servicio',
    description:
      'Rol: ADMIN_CLINICA. Reemplaza todos los campos editables (el código no se edita: enviarlo es 400). Si cambia el precio base o algún precio por tamaño, deja una entrada en el historial en la misma transacción. No toca atenciones ya finalizadas.',
  })
  @ApiResponse({ status: 200, type: ServicioDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o PRECIO_INVALIDO' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 404, description: 'SERVICIO_NO_ENCONTRADO (no existe o está archivado)' })
  @ApiResponse({ status: 409, description: 'VERSION_EN_CONFLICTO' })
  editar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeServicio() servicioId: string,
    @Body() cuerpo: EditarServicioDto,
  ) {
    return this.casoDeUso.editar(actor, servicioId, cuerpo);
  }

  @Patch(':servicioId/archivar')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Archiva un servicio',
    description:
      'Rol: ADMIN_CLINICA. Definitivo: no se vuelve a activar; para ofrecerlo otra vez se crea uno nuevo (el código del archivado queda libre). No borra nada: el historial se conserva. Deja de ofrecerse en agenda y atención.',
  })
  @ApiResponse({ status: 200, type: ServicioDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({
    status: 404,
    description: 'SERVICIO_NO_ENCONTRADO (no existe o ya está archivado)',
  })
  @ApiResponse({ status: 409, description: 'VERSION_EN_CONFLICTO' })
  archivar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeServicio() servicioId: string,
    @Body() cuerpo: ArchivarServicioDto,
  ) {
    return this.casoDeUso.archivar(actor, servicioId, cuerpo.version);
  }

  @Get(':servicioId/historial-precios')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Historial de cambios de precio de un servicio',
    description:
      'Rol: ADMIN_CLINICA. Del más reciente al más antiguo: valor anterior y nuevo (precio base y por tamaño), quién y cuándo (hora de la clínica).',
  })
  @ApiResponse({ status: 200, type: ListaHistorialDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 404, description: 'SERVICIO_NO_ENCONTRADO (no existe o está archivado)' })
  historial(@UsuarioActual() actor: UsuarioAutenticado, @IdDeServicio() servicioId: string) {
    return this.casoDeUso.historialDePrecios(actor, servicioId);
  }
}
