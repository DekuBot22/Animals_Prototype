// Feature M3-007
import { parsearEntorno } from '../../../src/infrastructure/config/entorno';
import { variables } from '../../support/consulta-http';

it('valida FARMACIA_BASE_URL y FARMACIA_TIMEOUT_MS y usa 500 ms por defecto', () => {
  expect(parsearEntorno(variables).clientes).toContainEqual({
    prefijoEnv: 'FARMACIA',
    baseUrl: 'http://localhost:3004',
    timeoutMs: 500,
  });
  expect(parsearEntorno({ ...variables, FARMACIA_TIMEOUT_MS: '350' }).clientes).toContainEqual(
    expect.objectContaining({ prefijoEnv: 'FARMACIA', timeoutMs: 350 }),
  );
  expect(() => parsearEntorno({ ...variables, FARMACIA_BASE_URL: '' })).toThrow(
    /FARMACIA_BASE_URL/,
  );
  expect(() => parsearEntorno({ ...variables, FARMACIA_TIMEOUT_MS: '0' })).toThrow(
    /FARMACIA_TIMEOUT_MS/,
  );
});
