// Feature M2-004
import { ConsultarCatalogoDeServiciosM1Service } from '../../../src/application/services/citas/consultar-catalogo-de-servicios-m1.service';
import { DependenciaNoDisponibleError } from '../../../src/domain/errors/error-dominio';
import { ServicioNoEncontradoError } from '../../../src/domain/errors/servicio-no-encontrado.error';
import { servicioAgendableDesde } from '../../../src/domain/model/citas/servicio-agendable';
import { SERVICIO_AGENDA, SERVICIO_ID, SERVICIO_M1 } from '../../support/pacientes';

const listarServicios = jest.fn();
const obtenerServicio = jest.fn();
const casoDeUso = new ConsultarCatalogoDeServiciosM1Service({ listarServicios, obtenerServicio });

beforeEach(() => jest.resetAllMocks());

it('Agendables aplica el filtro predeterminado y devuelve el listado sin precios', async () => {
  listarServicios.mockResolvedValueOnce({ items: [SERVICIO_M1] });
  await expect(casoDeUso.listarServicios()).resolves.toEqual({
    items: [{ servicioId: SERVICIO_ID, ...SERVICIO_AGENDA }],
  });
  expect(listarServicios).toHaveBeenCalledWith({ agendable: true, q: undefined });
});

it('respeta agendable=false y normaliza q', async () => {
  listarServicios.mockResolvedValueOnce({ items: [] });
  await casoDeUso.listarServicios({ agendable: false, q: '  vacuna  ' });
  expect(listarServicios).toHaveBeenCalledWith({ agendable: false, q: 'vacuna' });
});

it('Archivado conserva el 404 al obtener el servicio', async () => {
  const fallo = new ServicioNoEncontradoError();
  obtenerServicio.mockRejectedValueOnce(fallo);
  await expect(casoDeUso.obtenerServicio(SERVICIO_ID)).rejects.toBe(fallo);
  expect(obtenerServicio).toHaveBeenCalledWith(SERVICIO_ID);
});

it('M1 caído conserva el 424 al consultar el catálogo', async () => {
  const fallo = new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE');
  listarServicios.mockRejectedValueOnce(fallo);
  await expect(casoDeUso.listarServicios()).rejects.toBe(fallo);
});

it('M2 no guarda precios: el mapeo del servicio agendable solo conserva código, nombre y duración', () => {
  expect(servicioAgendableDesde(SERVICIO_M1)).toEqual(SERVICIO_AGENDA);
});

it.each([0, -5, 12.5])('rechaza una duración inválida de %d minutos', (duracionMin) => {
  expect(() => servicioAgendableDesde({ ...SERVICIO_AGENDA, duracionMin })).toThrow();
});
