// Feature M3-004
import { SobreEventoInvalidoError } from '../../../src/domain/errors/error-dominio';
import { leerAtencion } from '../../../src/infrastructure/adapters/in/messaging/cargos/leer-atencion';
import { avisoAtencion } from '../../support/atencion-finalizada';

const HOSPITALIZACION = '2f1e0d9c-8b7a-4c6d-9e5f-4a3b2c1d0e9f';

describe('leerAtencion: hospitalizacionId es opcional en el contrato', () => {
  it('sin la clave se procesa como una atención sin hospitalización', () => {
    const aviso = avisoAtencion();
    Reflect.deleteProperty(aviso.datos, 'hospitalizacionId');
    expect(leerAtencion(aviso).hospitalizacionId).toBeNull();
  });

  it('nulo también es una atención sin hospitalización', () => {
    const aviso = avisoAtencion();
    expect(aviso.datos.hospitalizacionId).toBeNull();
    expect(leerAtencion(aviso).hospitalizacionId).toBeNull();
  });

  it('una evolución sin la clave se rechaza: la evolución exige su hospitalización', () => {
    const aviso = avisoAtencion();
    aviso.datos.tipo = 'EVOLUCION';
    Reflect.deleteProperty(aviso.datos, 'hospitalizacionId');
    expect(() => leerAtencion(aviso)).toThrow(SobreEventoInvalidoError);
  });

  it('una hospitalización en una atención que no es evolución se rechaza, y en una evolución se lee', () => {
    const consulta = avisoAtencion();
    Object.assign(consulta.datos, { hospitalizacionId: HOSPITALIZACION });
    expect(() => leerAtencion(consulta)).toThrow(SobreEventoInvalidoError);
    const evolucion = avisoAtencion();
    Object.assign(evolucion.datos, { tipo: 'EVOLUCION', hospitalizacionId: HOSPITALIZACION });
    expect(leerAtencion(evolucion).hospitalizacionId).toBe(HOSPITALIZACION);
  });
});
