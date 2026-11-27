// Feature BASE
import { SobreEventoInvalidoError } from '../../../../src/domain/errors/error-dominio';
import { ContextoPeticionService } from '../../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaSobres } from '../../../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { MODULO_PRUEBA as MODULO } from '../../../support/modulo-prueba';
import { CLINICA_A } from '../../../support/tokens';

const CORRELACION = 'c0ffee00-0000-4000-8000-000000000000';

describe('FabricaSobres', () => {
  const contexto = new ContextoPeticionService();
  const fabrica = new FabricaSobres(contexto, MODULO);
  const dentro = <T>(clinicaId: string | null, trabajo: () => T): T =>
    contexto.iniciar(
      {
        clinicaId,
        roles: [],
        sedes: [],
        zonaHoraria: 'America/Bogota',
        correlacionId: CORRELACION,
      },
      trabajo,
    );

  it('arma el sobre con moduloOrigen de la config y clínica, zona y correlación del contexto', () => {
    const sobre = dentro(CLINICA_A, () =>
      fabrica.crear(
        'ALTA_REGISTRADA',
        { total: '100.00' },
        { ocurridoEn: new Date('2026-12-01T20:30:00Z') },
      ),
    );
    expect(sobre).toMatchObject({
      tipoEvento: 'ALTA_REGISTRADA',
      moduloOrigen: 'AGENDA',
      clinicaId: CLINICA_A,
      zonaHoraria: 'America/Bogota',
      correlacionId: CORRELACION,
      version: 1,
      ocurridoEn: '2026-12-01T15:30:00-05:00',
      datos: { total: '100.00' },
    });
  });

  it('no deja publicar un evento que el servicio no declara', () => {
    expect(() => dentro(CLINICA_A, () => fabrica.crear('ATENCION_FINALIZADA', {}))).toThrow(
      SobreEventoInvalidoError,
    );
  });

  it('exige clínica en el contexto', () => {
    expect(() => dentro(null, () => fabrica.crear('ALTA_REGISTRADA', {}))).toThrow(
      SobreEventoInvalidoError,
    );
  });
});
