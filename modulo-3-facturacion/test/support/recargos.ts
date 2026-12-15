// Feature M3-002
import type { DatosRegla, ReglaGuardada } from '../../src/domain/model/configuracion/regla-recargo';
import type { CalendarioFestivosPort } from '../../src/domain/ports/out/configuracion/calendario-festivos.port';
import type { ReglaRecargoRepositoryPort } from '../../src/domain/ports/out/configuracion/regla-recargo.repository.port';

export const NOCHE = {
  porcentaje: '30',
  activa: true,
  horaInicio: '19:00',
  horaFin: '07:00',
  categoriasServicio: ['CONSULTA', 'URGENCIA'],
} satisfies DatosRegla;
export const FESTIVO = {
  porcentaje: '25',
  activa: true,
  incluyeDomingos: false,
  categoriasServicio: ['URGENCIA'],
} satisfies DatosRegla;

export function recargosEnMemoria() {
  const filas = new Map<string, ReglaGuardada[]>();
  const reglas: ReglaRecargoRepositoryPort = {
    listar: async (id) => filas.get(id) ?? [],
    crear: async ({ clinicaId }, regla) => {
      const anteriores = filas.get(clinicaId) ?? [];
      if (anteriores.some((r) => r.tipo === regla.tipo)) return false;
      filas.set(clinicaId, [...anteriores, { ...regla, version: 1 }]);
      return true;
    },
    actualizar: async ({ clinicaId }, regla, version) => {
      const anteriores = filas.get(clinicaId) ?? [];
      if (!anteriores.some((r) => r.tipo === regla.tipo && r.version === version)) return false;
      filas.set(
        clinicaId,
        anteriores.map((r) => (r.tipo === regla.tipo ? { ...regla, version: version + 1 } : r)),
      );
      return true;
    },
  };
  const calendario: CalendarioFestivosPort = {
    esFestivo: async (_id, fecha) => fecha === '2026-12-25',
  };
  return { reglas, calendario };
}
