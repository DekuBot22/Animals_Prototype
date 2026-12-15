// Feature M3-009
import { ConsultarPacienteYTutorM1Service } from '../../../src/application/services/facturas/consultar-paciente-y-tutor-m1.service';
import { DependenciaNoDisponibleError } from '../../../src/domain/errors/error-dominio';
import { TutorNoEncontradoError } from '../../../src/domain/errors/tutor-no-encontrado.error';
import { datosAdquirienteDesde } from '../../../src/domain/model/facturas/datos-adquiriente';
import { pacientesSimulados, tutor } from '../../support/pacientes';

describe('DatosAdquiriente', () => {
  it.each(['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'])(
    'conserva %s y los campos nulos sin agregar datos',
    (tipoDocumento) => {
      const datos = {
        ...tutor,
        tipoDocumento,
        email: null,
        telefono: null,
        direccion: null,
        ciudad: null,
      };
      expect(datosAdquirienteDesde({ ...datos, extra: 'interno' })).toEqual(datos);
    },
  );
  it.each(Object.keys(tutor))('exige el campo %s aunque admita null', (campo) => {
    expect(() => datosAdquirienteDesde({ ...tutor, [campo]: undefined })).toThrow();
  });
  it.each([
    { tutorId: 'x' },
    { tipoDocumento: 'OTRO' },
    { numeroDocumento: 10823 },
    { nombre: null },
    { email: [] },
    { telefono: 123 },
    { direccion: false },
    { ciudad: {} },
    { aceptaRecordatorios: 'true' },
  ])('rechaza %j', (cambio) => {
    expect(() => datosAdquirienteDesde({ ...tutor, ...cambio })).toThrow();
  });
});
describe('ConsultarPacienteYTutorM1', () => {
  const pacientes = pacientesSimulados();
  const servicio = new ConsultarPacienteYTutorM1Service(pacientes);
  const obtener = () => servicio.obtenerTutor(tutor.tutorId);
  beforeEach(() => {
    pacientes.obtenerTutor.mockClear();
  });
  it('Datos', async () => {
    await expect(obtener()).resolves.toEqual(tutor);
    expect(pacientes.obtenerTutor).toHaveBeenCalledWith(tutor.tutorId);
  });
  it('No existe', async () => {
    pacientes.obtenerTutor.mockRejectedValueOnce(new TutorNoEncontradoError());
    await expect(obtener()).rejects.toBeInstanceOf(TutorNoEncontradoError);
  });
  it('M1 caído', async () => {
    await obtener();
    pacientes.obtenerTutor.mockRejectedValueOnce(
      new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE'),
    );
    await expect(obtener()).rejects.toMatchObject({ http: 424, codigo: 'PACIENTES_NO_DISPONIBLE' });
    const actualizado = { ...tutor, email: 'nuevo@example.test' };
    pacientes.obtenerTutor.mockResolvedValueOnce(actualizado);
    await expect(obtener()).resolves.toEqual(actualizado);
    expect(pacientes.obtenerTutor).toHaveBeenCalledTimes(3);
  });
  it('no llama a M1 con un id inválido', async () => {
    await expect(servicio.obtenerTutor('invalido')).rejects.toBeInstanceOf(TutorNoEncontradoError);
    expect(pacientes.obtenerTutor).not.toHaveBeenCalled();
  });
});
