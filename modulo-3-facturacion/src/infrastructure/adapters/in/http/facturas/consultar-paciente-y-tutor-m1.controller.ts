// Feature M3-009
import { Controller, Get, Inject, Param } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { DatosAdquiriente } from '../../../../../domain/model/facturas/datos-adquiriente';
import {
  CONSULTAR_PACIENTE_Y_TUTOR_M1,
  type ConsultarPacienteYTutorM1UseCase,
} from '../../../../../domain/ports/in/facturas/consultar-paciente-y-tutor-m1.use-case';
import { Roles } from '../../../../auth/decoradores';

const ejemplo: DatosAdquiriente = {
  tutorId: '69f36280-ace6-4287-a115-4104d8a03712',
  tipoDocumento: 'CC',
  numeroDocumento: '0010823',
  nombre: 'Ana Gómez',
  email: 'ana@example.test',
  telefono: null,
  direccion: 'Calle 20 # 10-40',
  ciudad: 'Bogotá',
  aceptaRecordatorios: false,
};
@ApiTags('Datos para facturación')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'Identificador de seguimiento de la consulta.',
})
@Roles('CAJERO', 'ADMIN_CLINICA')
@Controller('api/pacientes/tutores')
export class ConsultarPacienteYTutorM1Controller {
  constructor(
    @Inject(CONSULTAR_PACIENTE_Y_TUTOR_M1)
    private readonly consulta: ConsultarPacienteYTutorM1UseCase,
  ) {}
  @Get(':tutorId')
  @ApiOperation({
    summary: 'Consulta los datos vigentes del tutor',
    description:
      'CAJERO o ADMIN_CLINICA. No requiere sede activa. El correo, teléfono, dirección y ciudad pueden ser nulos.',
  })
  @ApiParam({ name: 'tutorId', format: 'uuid', example: ejemplo.tutorId })
  @ApiResponse({ status: 200, content: { 'application/json': { example: ejemplo } } })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'TUTOR_NO_ENCONTRADO' })
  @ApiResponse({ status: 424, description: 'PACIENTES_NO_DISPONIBLE' })
  obtener(@Param('tutorId') id: string) {
    return this.consulta.obtenerTutor(id);
  }
}
