// Feature M0-005
// S-M0-01: GET /api/usuarios, GET /api/sedes y GET /api/clinica. Solo lectura. La clínica sale del
// token del usuario (los demás módulos reenvían el token de quien usa su pantalla; no hay
// credencial de servicio). El controller solo traduce HTTP.
import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  CONSULTAR_DATOS_DE_PLATAFORMA_USE_CASE,
  type ConsultarDatosDePlataformaUseCase,
} from '../../../../../domain/ports/in/usuarios/consultar-datos-de-plataforma.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../identidad/usuario-actual.decorator';
import {
  ClinicaDePlataformaDto,
  ConsultaSedesDePlataformaDto,
  ConsultaUsuariosDePlataformaDto,
  ListaSedesDePlataformaDto,
  ListaUsuariosDePlataformaDto,
} from './consultar-datos-de-plataforma.dto';

/** CUALQUIER_ROL: los cinco roles de una clínica (el superadministrador no pertenece a ninguna). */
const ROLES_DE_CLINICA = [
  'ADMIN_CLINICA',
  'RECEPCIONISTA',
  'VETERINARIO',
  'CAJERO',
  'AUX_FARMACIA',
] as const;

const CABECERAS =
  'Cabeceras: Authorization: Bearer <token del usuario>, X-Modulo-Cliente y X-Correlacion-Id (opcionales).';

@ApiTags('Consultar datos de plataforma (S-M0-01)')
@ApiBearerAuth()
@Controller('api')
export class ConsultarDatosDePlataformaController {
  constructor(
    @Inject(CONSULTAR_DATOS_DE_PLATAFORMA_USE_CASE)
    private readonly consulta: ConsultarDatosDePlataformaUseCase,
  ) {}

  @Get('usuarios')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Usuarios de la clínica por rol',
    description: `Rol: ADMIN_CLINICA (M2 reenvía el token del administrador que usa su pantalla). \`rol\` es obligatorio; \`sedeId\` opcional; \`activo\` por defecto true. Ejemplo: GET /api/usuarios?rol=VETERINARIO&sedeId=<uuid>. Nunca incluye contraseñas ni datos de bloqueo. ${CABECERAS}`,
  })
  @ApiResponse({ status: 200, type: ListaUsuariosDePlataformaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (por ejemplo, sin `rol`)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  usuarios(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Query() consulta: ConsultaUsuariosDePlataformaDto,
  ): Promise<ListaUsuariosDePlataformaDto> {
    return this.consulta.consultarUsuarios(actor, {
      rol: consulta.rol,
      sedeId: consulta.sedeId,
      activo: consulta.activo === undefined ? undefined : consulta.activo === 'true',
    });
  }

  @Get('sedes')
  @Roles(...ROLES_DE_CLINICA)
  @ApiOperation({
    summary: 'Sedes de la clínica',
    description: `Rol: cualquier usuario de la clínica. Con nombre, ciudad, dirección y teléfono (nulo si no tiene); \`activa\` filtra. ${CABECERAS}`,
  })
  @ApiResponse({ status: 200, type: ListaSedesDePlataformaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (`activa` no es true ni false)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  sedes(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Query() consulta: ConsultaSedesDePlataformaDto,
  ): Promise<ListaSedesDePlataformaDto> {
    return this.consulta.consultarSedes(actor, {
      activa: consulta.activa === undefined ? undefined : consulta.activa === 'true',
    });
  }

  @Get('clinica')
  @Roles(...ROLES_DE_CLINICA)
  @ApiOperation({
    summary: 'Datos básicos de la clínica',
    description: `Rol: cualquier usuario de la clínica. Nombre comercial, razón social, NIT, zona horaria y plan. ${CABECERAS}`,
  })
  @ApiResponse({ status: 200, type: ClinicaDePlataformaDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  clinica(@UsuarioActual() actor: UsuarioAutenticado): Promise<ClinicaDePlataformaDto> {
    return this.consulta.consultarClinica(actor);
  }
}
