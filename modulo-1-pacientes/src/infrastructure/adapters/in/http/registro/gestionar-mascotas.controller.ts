// Feature M1-004
// «Ficha de la mascota»: registrar, editar, listar las de un tutor y cambiar de tutor. Recepción,
// veterinaria y administración registran y editan; cambiar el tutor es de recepción y
// administración. No depende de la sede activa. La clínica sale del token, nunca de la ruta ni del
// cuerpo. El controller solo traduce HTTP.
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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { MascotaNoEncontradaError } from '../../../../../domain/errors/mascota-no-encontrada.error';
import { TutorNoEncontradoError } from '../../../../../domain/errors/tutor-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  GESTIONAR_MASCOTAS_USE_CASE,
  type GestionarMascotasUseCase,
} from '../../../../../domain/ports/in/registro/gestionar-mascotas.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  CambiarTutorDto,
  EditarMascotaDto,
  MascotaConHistorialDto,
  MascotaDto,
  MascotaRegistradaDto,
  MascotasDeTutorDto,
  RegistrarMascotaDto,
} from './mascotas.dto';

/** Un identificador que no es un UUID no puede ser el de ninguna mascota. */
const IdDeMascota = () =>
  Param('mascotaId', new ParseUUIDPipe({ exceptionFactory: () => new MascotaNoEncontradaError() }));
const IdDeTutor = () =>
  Param('tutorId', new ParseUUIDPipe({ exceptionFactory: () => new TutorNoEncontradoError() }));

@ApiTags('Mascotas')
@ApiBearerAuth()
@Controller('api')
export class GestionarMascotasController {
  constructor(
    @Inject(GESTIONAR_MASCOTAS_USE_CASE) private readonly casoDeUso: GestionarMascotasUseCase,
  ) {}

  @Post('mascotas')
  @Roles('RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Registra una mascota',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA (no usa la sede activa). Asigna el siguiente número de historia de la clínica (HC-000123) con el contador transaccional, en la misma transacción del alta. Queda ACTIVA. Un peso se envía como texto decimal ("12.00").',
  })
  @ApiResponse({ status: 201, type: MascotaRegistradaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o RAZA_NO_CORRESPONDE' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'TUTOR_NO_ENCONTRADO o ESPECIE_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'MICROCHIP_DUPLICADO' })
  registrar(@UsuarioActual() actor: UsuarioAutenticado, @Body() cuerpo: RegistrarMascotaDto) {
    return this.casoDeUso.registrar(actor, cuerpo);
  }

  @Put('mascotas/:mascotaId')
  @HttpCode(200)
  @Roles('RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Edita los datos y las alertas de una mascota',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA. Reemplaza todos los datos editables (un dato opcional ausente se borra). El número de historia y el tutor no cambian aquí. Una mascota FALLECIDA no se edita.',
  })
  @ApiResponse({ status: 200, type: MascotaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o RAZA_NO_CORRESPONDE' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'MASCOTA_NO_ENCONTRADA o ESPECIE_NO_ENCONTRADA' })
  @ApiResponse({
    status: 409,
    description: 'MASCOTA_FALLECIDA, MICROCHIP_DUPLICADO o VERSION_EN_CONFLICTO',
  })
  editar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeMascota() mascotaId: string,
    @Body() cuerpo: EditarMascotaDto,
  ) {
    return this.casoDeUso.editar(actor, mascotaId, cuerpo);
  }

  @Get('tutores/:tutorId/mascotas')
  @Roles('RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Mascotas de un tutor',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA. Las mascotas que hoy son del tutor (activas y fallecidas), con edad, alertas y versión.',
  })
  @ApiResponse({ status: 200, type: MascotasDeTutorDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'TUTOR_NO_ENCONTRADO' })
  listarDeTutor(@UsuarioActual() actor: UsuarioAutenticado, @IdDeTutor() tutorId: string) {
    return this.casoDeUso.listarDeTutor(actor, tutorId);
  }

  @Patch('mascotas/:mascotaId/tutor')
  @HttpCode(200)
  @Roles('RECEPCIONISTA', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Cambia el tutor de una mascota',
    description:
      'Roles: RECEPCIONISTA, ADMIN_CLINICA. La mascota conserva su número de historia. Guarda el cambio, lo registra en el historial y publica TUTOR_ACTUALIZADO (pacientes.tutor.actualizado, motivo CAMBIO_DE_TUTOR, con los datos del tutor nuevo y la mascota) por el outbox, todo en la misma transacción. Responde la mascota con su historial de cambios de tutor.',
  })
  @ApiResponse({ status: 200, type: MascotaConHistorialDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (por ejemplo, el mismo tutor)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (el veterinario no cambia el tutor)' })
  @ApiResponse({ status: 404, description: 'MASCOTA_NO_ENCONTRADA o TUTOR_NO_ENCONTRADO' })
  @ApiResponse({ status: 409, description: 'MASCOTA_FALLECIDA o VERSION_EN_CONFLICTO' })
  cambiarTutor(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeMascota() mascotaId: string,
    @Body() cuerpo: CambiarTutorDto,
  ) {
    return this.casoDeUso.cambiarTutor(actor, mascotaId, cuerpo);
  }
}
