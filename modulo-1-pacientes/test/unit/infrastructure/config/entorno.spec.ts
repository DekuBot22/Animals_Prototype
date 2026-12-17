// Feature BASE
// Feature M2-012
import {
  configurarAgendaFrontUrl,
  EntornoInvalidoError,
  normalizarPem,
  parsearEntorno as parsearEntornoReal,
} from '../../../../src/infrastructure/config/entorno';
import { MODULO_PRUEBA as MODULO } from '../../../support/modulo-prueba';
import type { ConfiguracionModulo } from '../../../../src/infrastructure/config/modulo.config.tipos';

type Variables = Parameters<typeof parsearEntornoReal>[0];
// Siempre contra la configuración fija de prueba, no contra el módulo instanciado.
const parsearEntorno = (env: Variables, modulo: ConfiguracionModulo = MODULO) =>
  parsearEntornoReal(env, modulo);

const PEM = '-----BEGIN PUBLIC KEY-----\\nABC\\n-----END PUBLIC KEY-----';

const valido = {
  DATABASE_URL: 'postgresql://vet:vet@localhost:5432/agenda',
  PLATAFORMA_JWKS_URL: 'http://localhost:3000/.well-known/jwks.json',
  PLATAFORMA_BASE_URL: 'http://localhost:3000/',
  PACIENTES_BASE_URL: 'http://localhost:3001',
};

function problemasDe(env: Record<string, string>): string {
  try {
    parsearEntorno(env);
  } catch (error) {
    expect(error).toBeInstanceOf(EntornoInvalidoError);
    return (error as Error).message;
  }
  throw new Error('debía fallar');
}

// Feature M2-012
describe('configurarAgendaFrontUrl', () => {
  it('usa la dirección local por defecto', () => {
    expect(configurarAgendaFrontUrl({})).toBe('http://localhost:5172');
    expect(configurarAgendaFrontUrl({ AGENDA_FRONT_URL: ' ' })).toBe('http://localhost:5172');
  });

  it('acepta la dirección de Agenda con una ruta base', () => {
    expect(configurarAgendaFrontUrl({ AGENDA_FRONT_URL: ' https://agenda.test/m2/ ' })).toBe(
      'https://agenda.test/m2/',
    );
  });

  it.each(['agenda', 'ftp://agenda.test', 'https://agenda.test/?a=1', 'http://agenda.test/#x'])(
    'rechaza %s',
    (url) => {
      expect(() => configurarAgendaFrontUrl({ AGENDA_FRONT_URL: url })).toThrow(
        'AGENDA_FRONT_URL debe ser una URL http(s) sin consulta ni fragmento',
      );
    },
  );
});

describe('validación de variables de entorno', () => {
  it('con lo mínimo toma los valores por defecto del módulo', () => {
    const entorno = parsearEntorno(valido);
    expect(entorno).toMatchObject({
      puerto: MODULO.puerto,
      rabbitmqUrl: '',
      corsOrigenes: [],
      plataformaJwksUrl: valido.PLATAFORMA_JWKS_URL,
    });
    expect(entorno.clientes).toEqual([
      { prefijoEnv: 'PLATAFORMA', baseUrl: 'http://localhost:3000', timeoutMs: 500 },
      { prefijoEnv: 'PACIENTES', baseUrl: 'http://localhost:3001', timeoutMs: 500 },
    ]);
  });

  it('lee PORT, CORS_ORIGIN (varios), RABBITMQ_URL y los timeouts por cliente', () => {
    const entorno = parsearEntorno({
      ...valido,
      PORT: '4000',
      CORS_ORIGIN: 'http://localhost:5172, https://app.vet.co',
      RABBITMQ_URL: 'amqp://vet:vet@localhost:5672',
      PACIENTES_TIMEOUT_MS: '800',
    });
    expect(entorno.puerto).toBe(4000);
    expect(entorno.corsOrigenes).toEqual(['http://localhost:5172', 'https://app.vet.co']);
    expect(entorno.rabbitmqUrl).toBe('amqp://vet:vet@localhost:5672');
    expect(entorno.clientes[1].timeoutMs).toBe(800);
  });

  it('acepta la clave pública PEM con \\n literales en vez del JWKS', () => {
    const { PLATAFORMA_JWKS_URL: _omitida, ...sinJwks } = valido;
    const entorno = parsearEntorno({ ...sinJwks, PLATAFORMA_PUBLIC_KEY_PEM: PEM });
    expect(entorno.plataformaPublicKeyPem).toBe(
      '-----BEGIN PUBLIC KEY-----\nABC\n-----END PUBLIC KEY-----',
    );
    expect(entorno.plataformaJwksUrl).toBeUndefined();
    expect(normalizarPem(PEM)).toContain('\nABC\n');
  });

  it('falla con todos los problemas juntos y un mensaje claro', () => {
    const mensaje = problemasDe({
      PORT: '99999',
      RABBITMQ_URL: 'http://x',
      PACIENTES_TIMEOUT_MS: 'rápido',
    });
    expect(mensaje).toContain('PORT');
    expect(mensaje).toContain('DATABASE_URL');
    expect(mensaje).toContain('RABBITMQ_URL');
    expect(mensaje).toContain('PLATAFORMA_JWKS_URL');
    expect(mensaje).toContain('PLATAFORMA_BASE_URL');
    expect(mensaje).toContain('PACIENTES_BASE_URL');
    expect(mensaje).toContain('PACIENTES_TIMEOUT_MS');
  });

  it.each([
    ['DATABASE_URL no postgres', { DATABASE_URL: 'mysql://x' }],
    ['JWKS no es URL http', { PLATAFORMA_JWKS_URL: 'ftp://x' }],
    ['PEM sin cabecera', { PLATAFORMA_PUBLIC_KEY_PEM: 'basura' }],
    ['timeout 0', { PLATAFORMA_TIMEOUT_MS: '0' }],
    ['URL de cliente inválida', { PACIENTES_BASE_URL: 'localhost:3001' }],
  ])('rechaza: %s', (_nombre, cambio) => {
    expect(() => parsearEntorno({ ...valido, ...cambio })).toThrow(EntornoInvalidoError);
  });

  it('un servicio sin clientes REST no pide variables de clientes', () => {
    const sinClientes: ConfiguracionModulo = { ...MODULO, clientesRest: [] };
    const entorno = parsearEntorno(
      { DATABASE_URL: valido.DATABASE_URL, PLATAFORMA_JWKS_URL: valido.PLATAFORMA_JWKS_URL },
      sinClientes,
    );
    expect(entorno.clientes).toEqual([]);
  });
});
