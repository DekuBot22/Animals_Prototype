// Feature BASE
import {
  ArgumentsHost,
  BadRequestException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  DatosInvalidosError,
  DependenciaNoDisponibleError,
  ErrorDominio,
} from '../../../../src/domain/errors/error-dominio';
import { ContextoPeticionService } from '../../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { correlacionDeCabecera } from '../../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.middleware';
import { FiltroExcepciones } from '../../../../src/infrastructure/adapters/in/http/errores/filtro-excepciones';
import { usuarioDesdeClaims } from '../../../../src/domain/model/shared/claims-token';
import { claimsBase, CLINICA_A, SEDE_1 } from '../../../support/tokens';

const datosBase = () => ({
  correlacionId: 'c0ffee00-0000-4000-8000-000000000000',
  clinicaId: null,
  roles: [],
  sedes: [],
  zonaHoraria: 'America/Bogota',
});

describe('ContextoPeticionService (AsyncLocalStorage)', () => {
  it('sin contexto activo obtener() falla y obtenerOpcional() es undefined', () => {
    const servicio = new ContextoPeticionService();
    expect(servicio.obtenerOpcional()).toBeUndefined();
    expect(() => servicio.obtener()).toThrow('contexto de petición');
  });

  it('el contexto sobrevive a esperas asíncronas y no se mezcla entre peticiones concurrentes', async () => {
    const servicio = new ContextoPeticionService();
    const leer = async (id: string, espera: number): Promise<string> =>
      servicio.iniciar({ ...datosBase(), correlacionId: id }, async () => {
        await new Promise((r) => setTimeout(r, espera));
        await Promise.resolve();
        return servicio.obtener().correlacionId;
      });
    const [a, b] = await Promise.all([leer('A', 20), leer('B', 1)]);
    expect([a, b]).toEqual(['A', 'B']);
  });

  it('establecerUsuario llena clinicaId, usuarioId, nombre, roles, sedes y zona', () => {
    const servicio = new ContextoPeticionService();
    servicio.iniciar(datosBase(), () => {
      servicio.establecerUsuario(
        usuarioDesdeClaims(claimsBase({ roles: ['CAJERO', 'RECEPCIONISTA'] })),
        'Bearer t',
      );
      servicio.establecerSedeActiva(SEDE_1);
      expect(servicio.obtener()).toMatchObject({
        clinicaId: CLINICA_A,
        nombre: 'Ana Pérez',
        roles: ['CAJERO', 'RECEPCIONISTA'],
        sedes: [SEDE_1],
        sedeActiva: SEDE_1,
        zonaHoraria: 'America/Bogota',
        authorization: 'Bearer t',
      });
      expect(servicio.clinicaId()).toBe(CLINICA_A);
    });
  });

  it('clinicaId() prohíbe operar a un usuario sin clínica (SUPERADMIN)', () => {
    const servicio = new ContextoPeticionService();
    servicio.iniciar(datosBase(), () => {
      expect(() => servicio.clinicaId()).toThrow(ErrorDominio);
    });
  });

  it('correlacionDeCabecera conserva un uuid válido y genera otro si no llega o es basura', () => {
    const valido = 'ABCDEF01-0000-4000-8000-000000000000';
    expect(correlacionDeCabecera(valido)).toBe(valido.toLowerCase());
    expect(correlacionDeCabecera([valido])).toBe(valido.toLowerCase());
    const generado = correlacionDeCabecera('<script>');
    expect(generado).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(correlacionDeCabecera(undefined)).not.toBe(generado);
  });
});

function ejecutar(excepcion: unknown, opciones: { zona?: string; sinContexto?: boolean } = {}) {
  const contexto = new ContextoPeticionService();
  const filtro = new FiltroExcepciones(contexto);
  const respuesta = {
    statusCode: 0,
    cuerpo: undefined as Record<string, unknown> | undefined,
    cabeceras: {} as Record<string, string>,
    headersSent: false,
  };
  const res = {
    headersSent: false,
    setHeader: (k: string, v: string) => void (respuesta.cabeceras[k] = v),
    status: (c: number) => {
      respuesta.statusCode = c;
      return { json: (b: Record<string, unknown>) => void (respuesta.cuerpo = b) };
    },
  };
  const req = { originalUrl: '/api/mascotas/123?x=1', url: '/api/mascotas/123?x=1', headers: {} };
  const host = {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ArgumentsHost;
  const correr = () => filtro.catch(excepcion, host);
  if (opciones.sinContexto) correr();
  else contexto.iniciar({ ...datosBase(), zonaHoraria: opciones.zona ?? 'America/Bogota' }, correr);
  return respuesta;
}

describe('FiltroExcepciones → ErrorApi', () => {
  it('ErrorDominio: su código, HTTP y mensaje; ruta sin query; correlación; fecha con offset', () => {
    class MascotaNoEncontradaError extends ErrorDominio {
      constructor() {
        super('MASCOTA_NO_ENCONTRADA', 404, 'No existe la mascota en la clínica');
      }
    }
    const r = ejecutar(new MascotaNoEncontradaError());
    expect(r.statusCode).toBe(404);
    expect(r.cuerpo).toEqual({
      codigoError: 'MASCOTA_NO_ENCONTRADA',
      mensaje: 'No existe la mascota en la clínica',
      fecha: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-05:00$/),
      ruta: '/api/mascotas/123',
      correlacionId: 'c0ffee00-0000-4000-8000-000000000000',
    });
    expect(r.cabeceras['X-Correlacion-Id']).toBe('c0ffee00-0000-4000-8000-000000000000');
  });

  it('usa el offset de la zona de la clínica del token', () => {
    const r = ejecutar(new DatosInvalidosError(), { zona: 'Asia/Kolkata' });
    expect(r.cuerpo?.fecha).toMatch(/\+05:30$/);
  });

  it('DATOS_INVALIDOS lleva detalles', () => {
    const r = ejecutar(
      new DatosInvalidosError([{ campo: 'pesoKg', problema: 'Debe ser mayor que 0' }]),
    );
    expect(r.statusCode).toBe(400);
    expect(r.cuerpo?.detalles).toEqual([{ campo: 'pesoKg', problema: 'Debe ser mayor que 0' }]);
  });

  it('incluye los extras de dominio y reserva todos los campos estándar', () => {
    const detalles = [{ campo: 'pesoKg', problema: 'Debe ser mayor que 0' }];
    const extras = {
      recurso: { id: 'r1' },
      codigoError: 'OTRO_CODIGO',
      mensaje: 'Otro mensaje',
      fecha: 'Otra fecha',
      ruta: '/otra-ruta',
      correlacionId: 'otra-correlacion',
      detalles: [{ campo: 'otroCampo', problema: 'Otro problema' }],
    };
    const respuesta = ejecutar(
      new ErrorDominio('PESO_INVALIDO', 400, 'Peso inválido', detalles, extras),
    );
    expect(respuesta.statusCode).toBe(400);
    expect(respuesta.cuerpo).toEqual({
      recurso: { id: 'r1' },
      codigoError: 'PESO_INVALIDO',
      mensaje: 'Peso inválido',
      fecha: expect.stringMatching(/-05:00$/),
      ruta: '/api/mascotas/123',
      correlacionId: 'c0ffee00-0000-4000-8000-000000000000',
      detalles,
    });
    expect(
      ejecutar(new ErrorDominio('PESO_INVALIDO', 400, 'Peso inválido', undefined, extras)).cuerpo,
    ).not.toHaveProperty('detalles');
  });

  it('424 de dependencia caída conserva su código', () => {
    const r = ejecutar(new DependenciaNoDisponibleError('FARMACIA_NO_DISPONIBLE'));
    expect(r.statusCode).toBe(424);
    expect(r.cuerpo?.codigoError).toBe('FARMACIA_NO_DISPONIBLE');
  });

  it.each([
    ['400', new BadRequestException('mal'), 400, 'DATOS_INVALIDOS'],
    ['401', new UnauthorizedException(), 401, 'NO_AUTENTICADO'],
    ['403', new ForbiddenException(), 403, 'PROHIBIDO'],
    ['404 (ruta inexistente)', new NotFoundException('Cannot GET /x'), 404, 'RUTA_NO_ENCONTRADA'],
    ['413', new HttpException('grande', 413), 400, 'DATOS_INVALIDOS'],
  ])('HttpException %s', (_n, excepcion, http, codigo) => {
    const r = ejecutar(excepcion);
    expect([r.statusCode, r.cuerpo?.codigoError]).toEqual([http, codigo]);
  });

  it('error de body-parser (JSON ilegible) → 400 DATOS_INVALIDOS', () => {
    const r = ejecutar(
      Object.assign(new SyntaxError('Unexpected token'), {
        type: 'entity.parse.failed',
        status: 400,
      }),
    );
    expect([r.statusCode, r.cuerpo?.codigoError]).toEqual([400, 'DATOS_INVALIDOS']);
  });

  it.each([
    ['Error genérico', new Error('boom: password=secreto')],
    ['TypeError', new TypeError('x is undefined')],
    ['valor no Error', 'cadena'],
    ['undefined', undefined],
    ['HttpException 500', new HttpException('x', 500)],
    ['HttpException 503', new HttpException('x', 503)],
    ['HttpException 409 sin mapa', new HttpException('x', 409)],
    ['ErrorDominio con HTTP 5xx', new ErrorDominio('X', 500, 'mal')],
  ])(
    'nunca 5xx: %s → 422 ERROR_INESPERADO con correlación y sin filtrar el detalle',
    (_n, excepcion) => {
      const r = ejecutar(excepcion);
      expect(r.statusCode).toBe(422);
      expect(r.cuerpo?.codigoError).toBe('ERROR_INESPERADO');
      expect(r.cuerpo?.mensaje).toContain('c0ffee00-0000-4000-8000-000000000000');
      expect(JSON.stringify(r.cuerpo)).not.toContain('secreto');
    },
  );

  it('funciona aun sin contexto (genera la correlación)', () => {
    const r = ejecutar(new Error('x'), { sinContexto: true });
    expect(r.statusCode).toBe(422);
    expect(r.cuerpo?.correlacionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.cuerpo?.fecha).toMatch(/-05:00$/);
  });
});
