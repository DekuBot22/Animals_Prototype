// Feature M0-001
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configurarHttp, ErrorApi, peticion } from './http';
import { error, instalarFetch } from '../test/helpers';

afterEach(() => configurarHttp({ obtenerToken: () => null, alNoAutenticado: () => undefined }));

describe('cliente HTTP', () => {
  it('agrega Authorization, X-Correlacion-Id y arma la consulta sin vacíos', async () => {
    configurarHttp({ obtenerToken: () => 'tok', alNoAutenticado: () => undefined });
    const llamadas = instalarFetch({ 'GET /admin/x': { status: 200, body: { ok: true } } });
    const r = await peticion<{ ok: boolean }>('/admin/x', {
      consulta: { q: 'a', estado: '', pagina: 2 },
      sedeId: 's-1',
    });
    expect(r.ok).toBe(true);
    expect(llamadas[0].headers.Authorization).toBe('Bearer tok');
    expect(llamadas[0].headers['X-Correlacion-Id']).toMatch(/[0-9a-f-]{36}/);
    expect(llamadas[0].headers['X-Sede-Id']).toBe('s-1');
    expect(llamadas[0].query.get('q')).toBe('a');
    expect(llamadas[0].query.has('estado')).toBe(false);
  });

  it('una petición pública no manda la sesión', async () => {
    configurarHttp({ obtenerToken: () => 'tok', alNoAutenticado: () => undefined });
    const llamadas = instalarFetch({ 'POST /auth/login': { status: 200, body: {} } });
    await peticion('/auth/login', { method: 'POST', body: {}, sinSesion: true });
    expect(llamadas[0].headers.Authorization).toBeUndefined();
  });

  it('lee ErrorApi y conserva el mensaje tal cual, con detalles', async () => {
    instalarFetch({
      'POST /x': error(400, 'DATOS_INVALIDOS', 'Revise los campos marcados.', [
        { campo: 'nit', problema: 'Obligatorio' },
      ]),
    });
    const causa = await peticion('/x', { method: 'POST', body: {} }).catch((e) => e);
    expect(causa).toBeInstanceOf(ErrorApi);
    expect(causa.message).toBe('Revise los campos marcados.');
    expect(causa.codigoError).toBe('DATOS_INVALIDOS');
    expect(causa.detalles).toEqual([{ campo: 'nit', problema: 'Obligatorio' }]);
    expect(causa.correlacionId).toBe('c-1');
  });

  it('marca el conflicto de versión', async () => {
    instalarFetch({ 'PUT /x': error(409, 'VERSION_EN_CONFLICTO', 'Recargue.') });
    const causa = await peticion('/x', { method: 'PUT', body: {} }).catch((e) => e);
    expect(causa.esConflictoDeVersion).toBe(true);
  });

  it('204 devuelve undefined', async () => {
    instalarFetch({ 'POST /auth/cerrar-sesion': { status: 204 } });
    await expect(peticion('/auth/cerrar-sesion', { method: 'POST' })).resolves.toBeUndefined();
  });

  it('sin red o con 5xx de proxy: SIN_CONEXION sin romperse', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('fallo'));
    expect(await peticion('/x').catch((e) => e)).toMatchObject({
      status: 0,
      codigoError: 'SIN_CONEXION',
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Bad gateway', { status: 502 }),
    );
    expect(await peticion('/x').catch((e) => e)).toMatchObject({ codigoError: 'SIN_CONEXION' });
  });

  it('NO_AUTENTICADO con token avisa una vez; sin token no avisa', async () => {
    const aviso = vi.fn();
    configurarHttp({ obtenerToken: () => 'tok', alNoAutenticado: aviso });
    instalarFetch({ 'GET /x': error(401, 'NO_AUTENTICADO', 'Su sesión venció.') });
    await expect(peticion('/x')).rejects.toBeInstanceOf(ErrorApi);
    expect(aviso).toHaveBeenCalledTimes(1);
    configurarHttp({ obtenerToken: () => null, alNoAutenticado: aviso });
    await peticion('/x').catch(() => undefined);
    expect(aviso).toHaveBeenCalledTimes(1);
  });
});
