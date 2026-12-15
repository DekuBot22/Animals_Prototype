// Feature M3-003
import { randomUUID } from 'node:crypto';
import type { Festivo } from '../../src/domain/model/configuracion/festivo';
import type { FestivoRepositoryPort } from '../../src/domain/ports/out/configuracion/festivo.repository.port';
import type { CalendarioFestivosPort } from '../../src/domain/ports/out/configuracion/calendario-festivos.port';

export function festivosEnMemoria(): FestivoRepositoryPort & CalendarioFestivosPort {
  const filas = new Map<string, Map<string, Festivo>>();
  function calendario(clinicaId: string) {
    if (!filas.has(clinicaId)) filas.set(clinicaId, new Map());
    return filas.get(clinicaId)!;
  }
  return {
    listar: async (id, anio) =>
      [...calendario(id).values()]
        .filter((f) => f.fecha.startsWith(String(anio)))
        .sort((a, b) => a.fecha.localeCompare(b.fecha)),
    cargar: async ({ clinicaId }, fechas) => {
      const dias = calendario(clinicaId);
      const antes = dias.size;
      for (const f of fechas) {
        if (!dias.has(f.fecha)) dias.set(f.fecha, { ...f, id: randomUUID(), origen: 'CALCULADO' });
      }
      return dias.size - antes;
    },
    agregar: async ({ clinicaId }, datos) => {
      const dias = calendario(clinicaId);
      if (dias.has(datos.fecha)) return null;
      const festivo: Festivo = { ...datos, id: randomUUID(), origen: 'MANUAL' };
      dias.set(datos.fecha, festivo);
      return festivo;
    },
    quitar: async (clinicaId, id) => {
      const dias = calendario(clinicaId);
      const fila = [...dias.values()].find((f) => f.id === id);
      return fila ? dias.delete(fila.fecha) : false;
    },
    esFestivo: async (id, fecha) => calendario(id).has(fecha),
  };
}
