// Feature BASE
// Abre el contexto de cada petición: `correlacionId` de `X-Correlacion-Id` (si es un uuid) o
// generado, y lo devuelve en la respuesta.
import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { ZONA_HORARIA_POR_DEFECTO } from '../../../../../domain/model/shared/fechas';
import { PATRON_UUID } from '../../../../../domain/model/shared/sobre-evento';
import { ContextoPeticionService } from './contexto-peticion.service';

export const CABECERA_CORRELACION = 'x-correlacion-id';
export const CABECERA_SEDE = 'x-sede-id';
export const CABECERA_MODULO_CLIENTE = 'x-modulo-cliente';

export function correlacionDeCabecera(valor: unknown): string {
  const candidato = Array.isArray(valor) ? valor[0] : valor;
  return typeof candidato === 'string' && PATRON_UUID.test(candidato.trim())
    ? candidato.trim().toLowerCase()
    : randomUUID();
}

@Injectable()
export class ContextoPeticionMiddleware implements NestMiddleware {
  constructor(private readonly contexto: ContextoPeticionService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const correlacionId = correlacionDeCabecera(req.headers[CABECERA_CORRELACION]);
    res.setHeader('X-Correlacion-Id', correlacionId);
    this.contexto.iniciar(
      {
        correlacionId,
        clinicaId: null,
        roles: [],
        sedes: [],
        zonaHoraria: ZONA_HORARIA_POR_DEFECTO,
      },
      () => next(),
    );
  }
}
