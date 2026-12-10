// Feature M2-003
import { ConsultarPacienteYTutorM1Service } from '../../../src/application/services/citas/consultar-paciente-y-tutor-m1.service';
import { DependenciaNoDisponibleError } from '../../../src/domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../../src/domain/errors/mascota-no-encontrada.error';
import { MascotaAtendible } from '../../../src/domain/model/citas/mascota-atendible';
import { FICHA_PACIENTE, MASCOTA_ID, PAGINA_PACIENTES } from '../../support/pacientes';

const buscarMascotas = jest.fn();
const obtenerFicha = jest.fn();
const casoDeUso = new ConsultarPacienteYTutorM1Service({ buscarMascotas, obtenerFicha });

beforeEach(() => jest.resetAllMocks());

it('Búsqueda normaliza q y solicita la página con sus tamaños predeterminados', async () => {
  buscarMascotas.mockResolvedValueOnce(PAGINA_PACIENTES);
  await expect(casoDeUso.buscarMascotas('  lun  ')).resolves.toEqual(PAGINA_PACIENTES);
  expect(buscarMascotas).toHaveBeenCalledWith({ q: 'lun', pagina: 1, tamanoPagina: 20 });
});

it('una búsqueda de menos de dos caracteres no consulta M1', async () => {
  await expect(casoDeUso.buscarMascotas(' a ')).rejects.toMatchObject({
    codigo: 'DATOS_INVALIDOS',
    http: 400,
    detalles: [{ campo: 'q', problema: 'Escriba al menos dos caracteres.' }],
  });
  expect(buscarMascotas).not.toHaveBeenCalled();
});

it('Ficha consulta de nuevo cada vez y devuelve el estado fallecida con la alerta y el tutor vigentes', async () => {
  const fichaActualizada = {
    mascota: { ...FICHA_PACIENTE.mascota, estado: 'FALLECIDA' },
    tutor: { ...FICHA_PACIENTE.tutor, aceptaRecordatorios: false },
  };
  obtenerFicha.mockResolvedValueOnce(FICHA_PACIENTE).mockResolvedValueOnce(fichaActualizada);
  await expect(casoDeUso.obtenerFicha(MASCOTA_ID)).resolves.toEqual(FICHA_PACIENTE);
  await expect(casoDeUso.obtenerFicha(MASCOTA_ID)).resolves.toEqual(fichaActualizada);
  expect(obtenerFicha.mock.calls).toEqual([[MASCOTA_ID], [MASCOTA_ID]]);
});

it('No existe conserva el error de negocio del puerto', async () => {
  const fallo = new MascotaNoEncontradaError();
  obtenerFicha.mockRejectedValueOnce(fallo);
  await expect(casoDeUso.obtenerFicha(MASCOTA_ID)).rejects.toBe(fallo);
  expect(obtenerFicha).toHaveBeenCalledTimes(1);
});

it('M1 caído conserva el 424 al buscar', async () => {
  const fallo = new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE');
  buscarMascotas.mockRejectedValueOnce(fallo);
  await expect(casoDeUso.buscarMascotas('lun')).rejects.toBe(fallo);
  expect(buscarMascotas).toHaveBeenCalledTimes(1);
});

it('MascotaAtendible rechaza una fallecida con MASCOTA_FALLECIDA', () => {
  expect(() => MascotaAtendible({ estado: 'FALLECIDA' })).toThrow(
    expect.objectContaining({
      codigo: 'MASCOTA_FALLECIDA',
      http: 409,
      message: 'La mascota está registrada como fallecida.',
    }),
  );
});

it('MascotaAtendible acepta una mascota activa', () => {
  expect(() => MascotaAtendible({ estado: 'ACTIVA' })).not.toThrow();
});
