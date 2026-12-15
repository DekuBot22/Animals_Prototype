// Feature BASE
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  codigoDeBusqueda,
  intentoReciente,
  irAIniciarSesion,
  limpiarIntento,
  navegador,
  recordarDestino,
  rutaInternaValida,
  tomarDestino,
  urlAutorizar,
  urlDeRetorno,
} from './sso';

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('inicio de sesión único con M0', () => {
  it('arma GET /auth/autorizar con volverA codificado', () => {
    expect(urlAutorizar('http://localhost:5173/acceso', 'http://localhost:3000')).toBe(
      'http://localhost:3000/auth/autorizar?volverA=http%3A%2F%2Flocalhost%3A5173%2Facceso',
    );
  });

  it('el retorno es la ruta /acceso de esta app', () => {
    expect(urlDeRetorno('http://localhost:5173')).toBe('http://localhost:5173/acceso');
  });

  it('lee el código de la búsqueda', () => {
    expect(codigoDeBusqueda('?codigo=abc')).toBe('abc');
    expect(codigoDeBusqueda('')).toBeNull();
    expect(codigoDeBusqueda('?codigo=')).toBeNull();
  });

  it('solo recuerda rutas internas', () => {
    expect(rutaInternaValida('/?origen=prueba')).toBe('/?origen=prueba');
    expect(rutaInternaValida('//malo.com')).toBeNull();
    expect(rutaInternaValida('https://malo.com')).toBeNull();
    expect(rutaInternaValida('/acceso')).toBeNull();
    recordarDestino('//malo.com');
    expect(tomarDestino()).toBe('/');
    recordarDestino('/?origen=prueba');
    expect(tomarDestino()).toBe('/?origen=prueba');
    expect(tomarDestino()).toBe('/');
  });

  it('guarda y consume el destino en la clave de Facturación', () => {
    recordarDestino('/?origen=prueba');
    expect(sessionStorage.getItem('vet.m3.sso.destino')).toBe('/?origen=prueba');
    expect(tomarDestino()).toBe('/?origen=prueba');
    expect(sessionStorage.getItem('vet.m3.sso.destino')).toBeNull();
  });

  it('irAIniciarSesion redirige a M0 y marca el intento para evitar el bucle', () => {
    const ir = vi.spyOn(navegador, 'ir').mockImplementation(() => undefined);
    expect(intentoReciente()).toBe(false);
    irAIniciarSesion(1000);
    expect(ir).toHaveBeenCalledTimes(1);
    expect(String(ir.mock.calls[0][0])).toContain('/auth/autorizar?volverA=');
    expect(intentoReciente(2000)).toBe(true);
    expect(intentoReciente(1000 + 60_000)).toBe(false);
    limpiarIntento();
    expect(intentoReciente(2000)).toBe(false);
  });
});
