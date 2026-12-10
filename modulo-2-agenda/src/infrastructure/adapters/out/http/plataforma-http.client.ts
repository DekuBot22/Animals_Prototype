// Feature M2-001
import { isUUID } from 'class-validator';
import { esZonaHorariaValida } from '../../../../domain/model/shared/fechas';
import { ROLES } from '../../../../domain/model/shared/roles';
import type { PlataformaPort } from '../../../../domain/ports/out/plataforma.port';
import type { ClienteHttpBase } from './cliente-http-base';

export class PlataformaHttpClient implements PlataformaPort {
  constructor(private readonly cliente: ClienteHttpBase) {}

  veterinariosActivos() {
    return this.cliente.get('/api/usuarios', {
      query: { rol: 'VETERINARIO', activo: true },
      validar: (cuerpo) =>
        lista(cuerpo).map((item) => {
          const usuarioId = uuid(item.usuarioId);
          const nombre = texto(item.nombre);
          texto(item.email);
          textoONulo(item.tarjetaProfesional);
          if (
            item.activo !== true ||
            !Array.isArray(item.roles) ||
            !item.roles.includes('VETERINARIO') ||
            !item.roles.every((rol: unknown) => ROLES.some((valido) => valido === rol)) ||
            !Array.isArray(item.sedes)
          ) {
            throw contratoInvalido();
          }
          return { veterinarioId: usuarioId, nombre, sedes: item.sedes.map(uuid) };
        }),
    });
  }

  sedes() {
    return this.cliente.get('/api/sedes', {
      validar: (cuerpo) =>
        lista(cuerpo).map((item) => {
          texto(item.ciudad);
          if (typeof item.activa !== 'boolean') throw contratoInvalido();
          return {
            sedeId: uuid(item.sedeId),
            nombre: texto(item.nombre),
            direccion: texto(item.direccion),
            telefono: textoONulo(item.telefono),
            activa: item.activa,
          };
        }),
    });
  }

  clinica(clinicaId: string) {
    return this.cliente.get('/api/clinica', {
      validar: (cuerpo) => {
        const item = objeto(cuerpo);
        if (
          uuid(item.clinicaId) !== clinicaId.toLowerCase() ||
          !esZonaHorariaValida(item.zonaHoraria) ||
          (item.plan !== 'BASICO' && item.plan !== 'PRO')
        )
          throw contratoInvalido();
        texto(item.razonSocial);
        texto(item.nit);
        return { nombreComercial: texto(item.nombreComercial), zonaHoraria: item.zonaHoraria };
      },
    });
  }
}

function contratoInvalido(): Error {
  return new Error('La respuesta de Plataforma no cumple el contrato S-M0-01.');
}

function objeto(valor: unknown): Record<string, unknown> {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) throw contratoInvalido();
  return valor as Record<string, unknown>;
}

function lista(valor: unknown) {
  const { items } = objeto(valor);
  if (!Array.isArray(items)) throw contratoInvalido();
  return items.map(objeto);
}

function texto(valor: unknown): string {
  if (typeof valor !== 'string') throw contratoInvalido();
  return valor;
}

function textoONulo(valor: unknown): string | null {
  return valor === null ? null : texto(valor);
}

function uuid(valor: unknown): string {
  const id = texto(valor);
  if (!isUUID(id)) throw contratoInvalido();
  return id.toLowerCase();
}
