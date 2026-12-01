// Feature M1-006
// Doble en memoria de la búsqueda de pacientes: junta los almacenes de mascotas (M1-004), tutores
// (M1-003) y catálogo (M1-001) como lo hace el JOIN de la base: filtra por clínica, busca sin
// tildes ni mayúsculas en nombre de mascota, historia, microchip y en nombre o documento del tutor
// ACTUAL, y ordena por nombre de mascota, historia e id.
import type { ResumenDePaciente } from '../../src/domain/model/registro/ficha-resumida-paciente';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../src/domain/model/shared/paginacion';
import type { PacienteBusquedaPort } from '../../src/domain/ports/out/registro/paciente-busqueda.port';
import type { AlmacenCatalogos } from './catalogos-memoria';
import type { AlmacenMascotas } from './mascotas-memoria';
import { sinTildes, type AlmacenTutores } from './tutores-memoria';

export class PacientesMemoria implements PacienteBusquedaPort {
  /** Cuántas búsquedas llegaron al acceso a datos. */
  llamadas = 0;

  constructor(
    private readonly mascotas: AlmacenMascotas,
    private readonly tutores: AlmacenTutores,
    private readonly catalogos: AlmacenCatalogos,
  ) {}

  async buscar(
    clinicaId: string,
    q: string,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<ResumenDePaciente>> {
    this.llamadas += 1;
    const aguja = sinTildes(q);
    const filas: ResumenDePaciente[] = [];
    for (const m of this.mascotas.mascotas.values()) {
      if (m.clinicaId !== clinicaId) continue;
      const t = this.tutores.tutores.get(m.tutorId);
      const e = this.catalogos.especies.get(m.especieId);
      if (!t || !e || t.clinicaId !== clinicaId || e.clinicaId !== clinicaId) continue;
      const deLaMascota = sinTildes(`${m.nombre} ${m.numeroHistoria} ${m.microchip ?? ''}`);
      const delTutor = sinTildes(`${t.nombres} ${t.apellidos ?? ''} ${t.documento.numero}`);
      if (!deLaMascota.includes(aguja) && !delTutor.includes(aguja)) continue;
      const r = m.razaId === null ? null : (this.catalogos.razas.get(m.razaId) ?? null);
      filas.push({
        mascotaId: m.id,
        numeroHistoria: m.numeroHistoria,
        nombre: m.nombre,
        especie: { codigo: e.codigo, nombre: e.nombre },
        raza: r?.nombre ?? null,
        tamano: m.tamano,
        estado: m.estado,
        tutor: {
          tutorId: t.id,
          nombre: t.nombre,
          tipoDocumento: t.documento.tipo,
          numeroDocumento: t.documento.numero,
          telefono: t.telefono,
        },
      });
    }
    filas.sort(
      (a, b) =>
        a.nombre.localeCompare(b.nombre) ||
        a.numeroHistoria.localeCompare(b.numeroHistoria) ||
        a.mascotaId.localeCompare(b.mascotaId),
    );
    const desde = calcularDesplazamiento(paginacion);
    return crearPagina(
      filas.slice(desde, desde + paginacion.tamanoPagina),
      filas.length,
      paginacion,
    );
  }
}
