// Feature M3-009
import type { DatosAdquiriente } from '../../src/domain/model/facturas/datos-adquiriente';
import type { PacientesPort } from '../../src/domain/ports/out/pacientes.port';

export const tutor: DatosAdquiriente = {
  tutorId: '69f36280-ace6-4287-a115-4104d8a03712',
  tipoDocumento: 'CC',
  numeroDocumento: '0010823',
  nombre: 'Ana Gómez',
  email: 'ana@example.test',
  telefono: '3001234567',
  direccion: 'Calle 20 # 10-40',
  ciudad: 'Bogotá',
  aceptaRecordatorios: false,
};
export function pacientesSimulados(): jest.Mocked<PacientesPort> {
  return { obtenerTutor: jest.fn().mockResolvedValue(tutor) };
}
