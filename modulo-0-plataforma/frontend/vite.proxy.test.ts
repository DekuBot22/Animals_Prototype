// Feature M0-001
import { describe, expect, it } from 'vitest';
import { crearProxy, servirAppEnNavegacion } from './vite.proxy';

describe('proxy de desarrollo', () => {
  it('una navegación del navegador a /admin/* sirve la aplicación', () => {
    expect(servirAppEnNavegacion({ headers: { accept: 'text/html,application/xhtml+xml' } })).toBe(
      '/index.html',
    );
  });

  it('una llamada fetch (JSON) a /admin/* sigue al backend', () => {
    expect(servirAppEnNavegacion({ headers: { accept: 'application/json' } })).toBeUndefined();
    expect(servirAppEnNavegacion({ headers: {} })).toBeUndefined();
  });

  it('proxea /api, /admin y /auth al backend; solo /admin tiene bypass', () => {
    const proxy = crearProxy('http://localhost:3000');
    expect(Object.keys(proxy)).toEqual(['/api', '/admin', '/auth']);
    expect(proxy['/api'].target).toBe('http://localhost:3000');
    expect('bypass' in proxy['/auth']).toBe(false);
    expect('bypass' in proxy['/admin']).toBe(true);
  });
});
