// Feature BASE
import { describe, expect, it } from 'vitest';
import { crearProxy, servirAppEnNavegacion } from './vite.proxy';

describe('proxy de desarrollo', () => {
  it('una navegación del navegador sirve la aplicación', () => {
    expect(servirAppEnNavegacion({ headers: { accept: 'text/html,application/xhtml+xml' } })).toBe(
      '/index.html',
    );
  });

  it('una llamada fetch (JSON) sigue al backend', () => {
    expect(servirAppEnNavegacion({ headers: { accept: 'application/json' } })).toBeUndefined();
    expect(servirAppEnNavegacion({ headers: {} })).toBeUndefined();
  });

  it('proxea /api y /admin al backend de M4 (3004) y no proxea /auth (el login es de M0)', () => {
    const proxy = crearProxy('http://localhost:3004');
    expect(Object.keys(proxy)).toEqual(['/api', '/admin']);
    expect(proxy['/api'].target).toBe('http://localhost:3004');
    expect(proxy['/admin'].target).toBe('http://localhost:3004');
    expect('bypass' in proxy['/api']).toBe(false);
    expect('bypass' in proxy['/admin']).toBe(true);
  });
});
