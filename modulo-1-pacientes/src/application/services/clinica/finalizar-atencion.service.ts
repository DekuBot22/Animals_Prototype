// Feature M1-009
// Feature M1-010
// Finalizar una atención (FR-004, FR-005, BR-001 a BR-004, NFR-001). Todo ocurre dentro de la
// transacción que abre quien lo llama, en este orden:
//   1. la atención existe, sigue en BORRADOR, es del autor y la versión es la leída; se bloquea la
//      fila del borrador (M1-010) para que las líneas no cambien mientras se finaliza;
//   2. reglas de finalización (la propia «al menos un servicio» y las que registren M1-010 a M1-012);
//   3. congela el precio de cada servicio según el tamaño de la mascota (BR-002);
//   4. pasa la atención a FINALIZADA (un `UPDATE … WHERE estado = 'BORRADOR' AND version`);
//   5. actualiza el peso de la ficha con el del examen físico;
//   6. efectos de finalización (los registrados por las extensiones y, al final, publicar
//      `ATENCION_FINALIZADA` en el outbox).
// Si cualquier paso falla, todo se revierte: el aviso sale si y solo si la atención quedó finalizada.
import { VersionEnConflictoError } from '../../../domain/errors/error-dominio';
import { AtencionNoEditableError } from '../../../domain/errors/atencion-no-editable.error';
import { AtencionNoEncontradaError } from '../../../domain/errors/atencion-no-encontrada.error';
import { EspecieNoEncontradaError } from '../../../domain/errors/especie-no-encontrada.error';
import { MascotaNoEncontradaError } from '../../../domain/errors/mascota-no-encontrada.error';
import { ServicioNoEncontradoError } from '../../../domain/errors/servicio-no-encontrado.error';
import { TutorNoEncontradoError } from '../../../domain/errors/tutor-no-encontrado.error';
import type { Atencion } from '../../../domain/model/clinica/atencion';
import { exigirTopesDeLinea } from '../../../domain/model/clinica/insumo-aplicado';
import type { ContextoFinalizacionAtencion } from '../../../domain/model/clinica/contexto-finalizacion-atencion';
import type { LineaServicio } from '../../../domain/model/clinica/linea-servicio-insumo';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import type { EspecieRepositoryPort } from '../../../domain/ports/out/catalogos/especie.repository.port';
import type { ServicioRepositoryPort } from '../../../domain/ports/out/catalogos/servicio.repository.port';
import type { AtencionEventosPort } from '../../../domain/ports/out/clinica/atencion-eventos.port';
import type { AtencionInsumoRepositoryPort } from '../../../domain/ports/out/clinica/atencion-insumo.repository.port';
import type { AtencionServicioRepositoryPort } from '../../../domain/ports/out/clinica/atencion-servicio.repository.port';
import type { AtencionRepositoryPort } from '../../../domain/ports/out/clinica/atencion.repository.port';
import type { ExtensionesFinalizacionAtencionPort } from '../../../domain/ports/out/clinica/extensiones-finalizacion-atencion.port';
import type { MascotaRepositoryPort } from '../../../domain/ports/out/registro/mascota.repository.port';
import type { TutorRepositoryPort } from '../../../domain/ports/out/registro/tutor.repository.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';
import {
  EfectoPublicarAtencionFinalizada,
  ReglaAlMenosUnServicio,
} from './reglas-base-finalizacion-atencion';

export class FinalizarAtencionService {
  private readonly reglaBase = new ReglaAlMenosUnServicio();
  private readonly efectoBase: EfectoPublicarAtencionFinalizada;

  constructor(
    private readonly atenciones: AtencionRepositoryPort,
    private readonly lineasDeServicio: AtencionServicioRepositoryPort,
    private readonly lineasDeInsumo: AtencionInsumoRepositoryPort,
    private readonly catalogo: ServicioRepositoryPort,
    private readonly mascotas: MascotaRepositoryPort,
    private readonly tutores: TutorRepositoryPort,
    private readonly especies: EspecieRepositoryPort,
    eventos: AtencionEventosPort,
    private readonly extensiones: ExtensionesFinalizacionAtencionPort,
  ) {
    this.efectoBase = new EfectoPublicarAtencionFinalizada(eventos);
  }

  async finalizar(
    actor: UsuarioAutenticado,
    clinicaId: string,
    atencionId: string,
    version: number,
    ahora: Date,
    tx: ContextoTransaccion,
  ): Promise<Atencion> {
    const atencion = await this.atenciones.buscar(clinicaId, atencionId, tx);
    if (!atencion) throw new AtencionNoEncontradaError();
    // BR-001, FR-003: primero si ya está finalizada, luego de quién es, luego la versión.
    atencion.exigirBorrador();
    atencion.exigirAutor(actor.usuarioId);
    if (atencion.version !== version) throw new VersionEnConflictoError();
    // M1-010: se toma el bloqueo del borrador ANTES de leer las líneas. Una línea que se agrega o se
    // quita a la vez espera a que esta transacción termine (y entonces la atención ya no es editable),
    // así el aviso lleva exactamente las líneas que quedaron.
    if (!(await this.atenciones.bloquearBorrador(clinicaId, atencionId, tx))) {
      throw new AtencionNoEditableError();
    }

    const mascota = await this.mascotas.buscar(clinicaId, atencion.mascotaId, tx);
    if (!mascota) throw new MascotaNoEncontradaError();
    const tutor = await this.tutores.buscar(clinicaId, atencion.tutorId, tx);
    if (!tutor) throw new TutorNoEncontradoError();
    const especie = await this.especies.buscar(clinicaId, mascota.especieId, tx);
    if (!especie) throw new EspecieNoEncontradaError();
    const servicios = await this.lineasDeServicio.listarPorAtencion(clinicaId, atencionId, tx);
    const insumos = await this.lineasDeInsumo.listarPorAtencion(clinicaId, atencionId, tx);

    // 2. Reglas: la base primero, después las de las extensiones, en el orden en que se registraron.
    const antes: ContextoFinalizacionAtencion = {
      atencion,
      mascota,
      tutor,
      especieCodigo: especie.codigo,
      servicios,
      insumos,
      actor,
      ahora,
    };
    for (const regla of [this.reglaBase, ...this.extensiones.reglas()]) {
      await regla.verificar(antes, tx);
    }

    // Los borradores anteriores al tope pueden contener insumos con un total fuera de rango.
    for (const linea of insumos) {
      exigirTopesDeLinea(linea.cantidad, linea.precioBase, 'insumos');
    }
    // 3. BR-002: el precio se congela ahora, con el vigente del catálogo y el tamaño de la mascota.
    const congeladas = await this.congelarPrecios(
      clinicaId,
      atencionId,
      servicios,
      mascota.tamano,
      tx,
    );

    // 4. FINALIZADA: solo si sigue en BORRADOR y con la versión leída.
    const finalizada = atencion.finalizar(ahora);
    if (!(await this.atenciones.guardar(finalizada, actor.usuarioId, tx))) {
      throw new VersionEnConflictoError();
    }

    // 5. La ficha toma el peso del examen físico (si no cambió, no se toca).
    const peso = atencion.examenFisico?.pesoKg ?? null;
    let fichaDespues = mascota;
    if (peso !== null && peso !== mascota.pesoKg) {
      fichaDespues = mascota.conPeso(peso, ahora);
      if (!(await this.mascotas.guardar(fichaDespues, actor.usuarioId, tx))) {
        throw new VersionEnConflictoError();
      }
    }

    // 6. Efectos: los de las extensiones y, al final, el aviso (ya con los precios congelados).
    const despues: ContextoFinalizacionAtencion = {
      ...antes,
      atencion: finalizada,
      mascota: fichaDespues,
      servicios: congeladas,
    };
    for (const efecto of [...this.extensiones.efectos(), this.efectoBase]) {
      await efecto.aplicar(despues, tx);
    }
    return finalizada;
  }

  private async congelarPrecios(
    clinicaId: string,
    atencionId: string,
    lineas: readonly LineaServicio[],
    tamano: string,
    tx: ContextoTransaccion,
  ): Promise<LineaServicio[]> {
    const precios = new Map<string, string>();
    const enCatalogo = new Map<string, string>();
    for (const linea of lineas) {
      let precio = enCatalogo.get(linea.servicioId);
      if (precio === undefined) {
        // Un servicio archivado después de agregarlo sigue en el catálogo: se cobra su precio vigente.
        const servicio = await this.catalogo.buscar(clinicaId, linea.servicioId, tx);
        if (!servicio) throw new ServicioNoEncontradoError();
        precio = servicio.resolverPrecio(tamano).valor;
        enCatalogo.set(linea.servicioId, precio);
      }
      // El precio de hoy pudo cambiar desde que se agregó la línea: el tope del contrato se vuelve a comprobar.
      exigirTopesDeLinea(linea.cantidad, precio, 'servicios');
      precios.set(linea.id, precio);
    }
    await this.lineasDeServicio.congelarPrecios(clinicaId, atencionId, precios, tx);
    return lineas.map((linea) => linea.conPrecioCongelado(precios.get(linea.id) as string));
  }
}
