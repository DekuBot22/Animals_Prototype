// Feature M2-001
import {
  applyDecorators,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { DatosInvalidosError } from '../../../../../domain/errors/error-dominio';
import { parsearFechaHoraConOffset } from '../../../../../domain/model/shared/fechas';
import {
  GESTIONAR_HORARIOS_USE_CASE,
  type GestionarHorariosDeVeterinariosUseCase,
} from '../../../../../domain/ports/in/horarios/gestionar-horarios-de-veterinarios.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import {
  FiltroBloqueosDto,
  ParametroBloqueoDto,
  ParametroVeterinarioDto,
  RegistrarBloqueoDto,
  ReemplazarFranjasDto,
  SEDE_EJEMPLO,
  VETERINARIO_EJEMPLO,
} from './horarios.dto';

function documentar(
  summary: string,
  status: number,
  ejemplo?: object,
  errores: Record<number, string> = {},
  requiereSede = false,
) {
  const roles = requiereSede ? 'RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA' : 'ADMIN_CLINICA';
  return applyDecorators(
    ApiOperation({ summary, description: `Roles permitidos: ${roles}.` }),
    ApiResponse({
      status,
      ...(ejemplo ? { content: { 'application/json': { example: ejemplo } } } : {}),
    }),
    ApiResponse({ status: 401, description: 'NO_AUTENTICADO' }),
    ApiResponse({
      status: 403,
      description: requiereSede ? 'PROHIBIDO, SEDE_NO_PERMITIDA' : 'PROHIBIDO',
    }),
    ...Object.entries(errores).map(([estado, description]) =>
      ApiResponse({ status: Number(estado), description }),
    ),
  );
}

const VETERINARIO = { veterinarioId: VETERINARIO_EJEMPLO, nombre: 'Ana Gómez' };
const BLOQUEO_ID = '55555555-5555-4555-8555-555555555555';

@ApiTags('Horarios de veterinarios')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'Identificador para seguir la petición.',
})
@Controller()
export class GestionarHorariosDeVeterinariosController {
  constructor(
    @Inject(GESTIONAR_HORARIOS_USE_CASE)
    private readonly horarios: GestionarHorariosDeVeterinariosUseCase,
  ) {}

  @Get('admin/veterinarios')
  @Roles('ADMIN_CLINICA')
  @documentar(
    'Lista veterinarios y sus franjas',
    200,
    {
      origen: 'PLATAFORMA',
      sincronizadoEn: '2026-12-08T08:00:00-05:00',
      sedes: [{ sedeId: SEDE_EJEMPLO, nombre: 'Centro', activa: true }],
      items: [{ ...VETERINARIO, sedes: [SEDE_EJEMPLO], activoEnM0: true, franjas: [], version: 0 }],
    },
    { 404: 'Error de negocio devuelto por Plataforma con su código original.' },
  )
  listarAdministracion() {
    return this.horarios.listarAdministracion();
  }

  @Put('admin/veterinarios/:veterinarioId/franjas')
  @Roles('ADMIN_CLINICA')
  @ApiParam({ name: 'veterinarioId', format: 'uuid', example: VETERINARIO_EJEMPLO })
  @documentar(
    'Reemplaza las franjas semanales de un veterinario',
    200,
    { version: 2, citasFueraDeHorario: [] },
    {
      400: 'DATOS_INVALIDOS, FRANJA_INVALIDA',
      404: 'VETERINARIO_NO_ENCONTRADO, SEDE_NO_ENCONTRADA',
      409: 'VERSION_EN_CONFLICTO, FRANJA_SUPERPUESTA',
      424: 'PLATAFORMA_NO_DISPONIBLE',
    },
  )
  reemplazarFranjas(
    @Param() params: ParametroVeterinarioDto,
    @Body() cuerpo: ReemplazarFranjasDto,
  ) {
    return this.horarios.reemplazarFranjas(
      params.veterinarioId.toLowerCase(),
      cuerpo.franjas.map((franja) => ({ ...franja, sedeId: franja.sedeId.toLowerCase() })),
      cuerpo.version,
    );
  }

  @Get('api/veterinarios')
  @Roles('RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader({
    name: 'X-Sede-Id',
    required: true,
    schema: { type: 'string', format: 'uuid', example: SEDE_EJEMPLO },
  })
  @documentar(
    'Lista veterinarios con franjas en la sede activa',
    200,
    { items: [VETERINARIO] },
    {},
    true,
  )
  listarSedeActiva() {
    return this.horarios.listarSedeActiva();
  }

  @Get('admin/bloqueos')
  @Roles('ADMIN_CLINICA')
  @documentar('Lista bloqueos de agenda', 200, { items: [] }, { 400: 'DATOS_INVALIDOS' })
  listarBloqueos(@Query() filtros: FiltroBloqueosDto) {
    const desde = filtros.desde === undefined ? undefined : fecha('desde', filtros.desde);
    const hasta = filtros.hasta === undefined ? undefined : fecha('hasta', filtros.hasta);
    if (desde && hasta && desde >= hasta) {
      throw new DatosInvalidosError([{ campo: 'hasta', problema: 'Debe ser posterior a desde.' }]);
    }
    return this.horarios.listarBloqueos({
      veterinarioId: filtros.veterinarioId?.toLowerCase(),
      desde,
      hasta,
    });
  }

  @Post('admin/bloqueos')
  @Roles('ADMIN_CLINICA')
  @documentar(
    'Registra un bloqueo',
    201,
    { bloqueoId: BLOQUEO_ID },
    {
      400: 'DATOS_INVALIDOS, BLOQUEO_INVALIDO',
      404: 'VETERINARIO_NO_ENCONTRADO',
      409: 'CITAS_EN_BLOQUEO (incluye citas con citaId, inicio y mascotaNombre)',
    },
  )
  registrarBloqueo(@Body() cuerpo: RegistrarBloqueoDto) {
    return this.horarios.registrarBloqueo({
      ...cuerpo,
      veterinarioId: cuerpo.veterinarioId.toLowerCase(),
      inicio: fecha('inicio', cuerpo.inicio),
      fin: fecha('fin', cuerpo.fin),
    });
  }

  @Delete('admin/bloqueos/:bloqueoId')
  @HttpCode(204)
  @Roles('ADMIN_CLINICA')
  @ApiParam({ name: 'bloqueoId', format: 'uuid', example: BLOQUEO_ID })
  @documentar('Elimina un bloqueo de agenda', 204, undefined, {
    400: 'DATOS_INVALIDOS',
    404: 'BLOQUEO_NO_ENCONTRADO',
  })
  eliminarBloqueo(@Param() params: ParametroBloqueoDto) {
    return this.horarios.eliminarBloqueo(params.bloqueoId.toLowerCase());
  }

  @Post('admin/plataforma/sincronizar')
  @HttpCode(200)
  @Roles('ADMIN_CLINICA')
  @documentar(
    'Sincroniza los datos de la clínica y sus sedes',
    200,
    {
      clinica: { nombreComercial: 'Patitas', zonaHoraria: 'America/Bogota' },
      sedes: [
        {
          sedeId: SEDE_EJEMPLO,
          nombre: 'Centro',
          direccion: 'Calle 123',
          telefono: null,
          activa: true,
        },
      ],
    },
    { 424: 'PLATAFORMA_NO_DISPONIBLE' },
  )
  sincronizar() {
    return this.horarios.sincronizarPlataforma();
  }
}

function fecha(campo: string, valor: string): Date {
  const resultado = parsearFechaHoraConOffset(valor);
  if (!resultado)
    throw new DatosInvalidosError([
      { campo, problema: 'Indique una fecha y hora válidas con zona horaria.' },
    ]);
  return resultado;
}
