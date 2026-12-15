// Feature M3-009
import { parsearEntorno } from '../../../src/infrastructure/config/entorno';
import { variables } from '../../support/consulta-http';

it('valida PACIENTES_BASE_URL y PACIENTES_TIMEOUT_MS y usa 500 ms por defecto', () => {
  expect(parsearEntorno(variables).clientes).toContainEqual({
    prefijoEnv: 'PACIENTES',
    baseUrl: 'http://localhost:3001',
    timeoutMs: 500,
  });
  expect(parsearEntorno({ ...variables, PACIENTES_TIMEOUT_MS: '350' }).clientes).toContainEqual(
    expect.objectContaining({ prefijoEnv: 'PACIENTES', timeoutMs: 350 }),
  );
  expect(() => parsearEntorno({ ...variables, PACIENTES_BASE_URL: 'x' })).toThrow(
    /PACIENTES_BASE_URL/,
  );
  expect(() => parsearEntorno({ ...variables, PACIENTES_TIMEOUT_MS: 'lento' })).toThrow(
    /PACIENTES_TIMEOUT_MS/,
  );
});
