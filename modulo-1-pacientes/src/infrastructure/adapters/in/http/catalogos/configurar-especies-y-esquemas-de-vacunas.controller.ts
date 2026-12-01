// Feature M1-001
// «Especies y vacunas»: especies, razas y esquemas de vacunación. Las escrituras son solo de
// ADMIN_CLINICA; la lectura también de RECEPCIONISTA y VETERINARIO. La clínica sale del token,
// nunca de la ruta. El controller solo traduce HTTP.
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { EspecieNoEncontradaError } from '../../../../../domain/errors/especie-no-encontrada.error';
import { RazaNoEncontradaError } from '../../../../../domain/errors/raza-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  CONFIGURAR_ESPECIES_Y_ESQUEMAS_DE_VACUNAS_USE_CASE,
  type ConfigurarEspeciesYEsquemasDeVacunasUseCase,
} from '../../../../../domain/ports/in/catalogos/configurar-especies-y-esquemas-de-vacunas.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  ActualizarEspecieDto,
  ActualizarRazaDto,
  ConsultaEspeciesDto,
  CrearEspecieDto,
  CrearRazaDto,
  EspecieDto,
  EsquemaDto,
  ListaEspeciesDto,
  RazaDto,
  ReemplazarEsquemaDto,
} from './catalogos.dto';

/** Un identificador que no es un UUID no puede ser el de ninguna especie. */
const IdDeEspecie = () =>
  Param('especieId', new ParseUUIDPipe({ exceptionFactory: () => new EspecieNoEncontradaError() }));

/** Un identificador que no es un UUID no puede ser el de ninguna raza. */
const IdDeRaza = () =>
  Param('razaId', new ParseUUIDPipe({ exceptionFactory: () => new RazaNoEncontradaError() }));

@ApiTags('Especies y vacunas')
@ApiBearerAuth()
@Controller()
export class ConfigurarEspeciesYEsquemasDeVacunasController {
  constructor(
    @Inject(CONFIGURAR_ESPECIES_Y_ESQUEMAS_DE_VACUNAS_USE_CASE)
    private readonly catalogo: ConfigurarEspeciesYEsquemasDeVacunasUseCase,
  ) {}

  @Get('api/especies')
  @Roles('RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Especies con sus razas',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA. Solo lo activo; con `incluirInactivas=true` (solo ADMIN_CLINICA, si no 403) también lo inactivo. La primera consulta de una clínica siembra Canino, Felino, Ave, Roedor, Reptil y Otro.',
  })
  @ApiResponse({ status: 200, type: ListaEspeciesDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  listarEspecies(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Query() consulta: ConsultaEspeciesDto,
  ): Promise<ListaEspeciesDto> {
    return this.catalogo.listarEspecies(actor, {
      incluirInactivas: consulta.incluirInactivas ?? false,
    });
  }

  @Post('admin/especies')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Crea una especie',
    description: 'Rol: ADMIN_CLINICA. Nace activa y sin razas. El código es único en la clínica.',
  })
  @ApiResponse({ status: 201, type: EspecieDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 409, description: 'ESPECIE_DUPLICADA' })
  crearEspecie(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Body() cuerpo: CrearEspecieDto,
  ): Promise<EspecieDto> {
    return this.catalogo.crearEspecie(actor, cuerpo);
  }

  @Put('admin/especies/:especieId')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Renombra, activa o desactiva una especie',
    description:
      'Rol: ADMIN_CLINICA. El código no cambia. Desactivar no toca las mascotas que ya la tienen; reactivar la vuelve a ofrecer.',
  })
  @ApiResponse({ status: 200, type: EspecieDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 404, description: 'ESPECIE_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'VERSION_EN_CONFLICTO' })
  actualizarEspecie(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeEspecie() especieId: string,
    @Body() cuerpo: ActualizarEspecieDto,
  ): Promise<EspecieDto> {
    return this.catalogo.actualizarEspecie(actor, especieId, cuerpo);
  }

  @Post('admin/especies/:especieId/razas')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Crea una raza',
    description:
      'Rol: ADMIN_CLINICA. Nace activa. El nombre es único por especie sin distinguir mayúsculas.',
  })
  @ApiResponse({ status: 201, type: RazaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 404, description: 'ESPECIE_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'RAZA_DUPLICADA' })
  crearRaza(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeEspecie() especieId: string,
    @Body() cuerpo: CrearRazaDto,
  ): Promise<RazaDto> {
    return this.catalogo.crearRaza(actor, especieId, cuerpo);
  }

  @Put('admin/razas/:razaId')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Renombra, activa o desactiva una raza',
    description:
      'Rol: ADMIN_CLINICA. Una raza desactivada no se ofrece para mascotas nuevas; las que ya la tienen la conservan.',
  })
  @ApiResponse({ status: 200, type: RazaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 404, description: 'RAZA_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'RAZA_DUPLICADA o VERSION_EN_CONFLICTO' })
  actualizarRaza(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeRaza() razaId: string,
    @Body() cuerpo: ActualizarRazaDto,
  ): Promise<RazaDto> {
    return this.catalogo.actualizarRaza(actor, razaId, cuerpo);
  }

  @Get('api/esquemas-vacunacion/:especieId')
  @Roles('RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Esquema de vacunación vigente de la especie',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA. Incluye las dosis inactivas (con `activa: false`). Sin esquema guardado: versión 0 y sin dosis.',
  })
  @ApiResponse({ status: 200, type: EsquemaDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'ESPECIE_NO_ENCONTRADA' })
  obtenerEsquema(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeEspecie() especieId: string,
  ): Promise<EsquemaDto> {
    return this.catalogo.obtenerEsquema(actor, especieId);
  }

  @Put('admin/esquemas-vacunacion/:especieId')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Reemplaza el esquema de vacunación de la especie',
    description:
      'Rol: ADMIN_CLINICA. Reemplazo completo y atómico: la dosis que no viene queda inactiva (no se borra) y las que ya existen conservan su código. No recalcula próximas dosis ya registradas.',
  })
  @ApiResponse({ status: 200, type: EsquemaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 404, description: 'ESPECIE_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'DOSIS_DUPLICADA o VERSION_EN_CONFLICTO' })
  reemplazarEsquema(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeEspecie() especieId: string,
    @Body() cuerpo: ReemplazarEsquemaDto,
  ): Promise<EsquemaDto> {
    return this.catalogo.reemplazarEsquema(actor, especieId, cuerpo);
  }
}
