// Feature M4-011
// Caso de uso «Consultar alertas de stock y vencimiento» (US1 y US2, FR-001 a FR-003, BR-001). Las
// alertas se calculan en cada consulta con las reglas del dominio y nada se guarda. La clínica sale del
// token y la sede debe ser una de las del actor. «Hoy» es el día local de la clínica con el puerto de
// reloj. Los días de aviso son de la clínica (60 por defecto).
import {
  DatosInvalidosError,
  ProhibidoError,
  SedeNoPermitidaError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import {
  alertaDeLote,
  alertaDeStockBajo,
  clasificarLote,
  ordenarAlertas,
  resumirAlertas,
  sumarDias,
  TIPOS_DE_ALERTA,
  type Alerta,
  type ResumenDeAlertas,
  type TipoDeAlerta,
} from '../../../domain/model/inventario/alerta';
import {
  configuracionPorDefecto,
  validarCambioDeConfiguracion,
} from '../../../domain/model/inventario/configuracion-alertas';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaLocal } from '../../../domain/model/shared/fechas';
import type {
  CambioDeConfiguracionDeAlertas,
  ConfiguracionDeAlertasVista,
  ConsultaDeAlertas,
  ConsultarAlertasDeStockYVencimientoUseCase,
} from '../../../domain/ports/in/inventario/consultar-alertas-de-stock-y-vencimiento.use-case';
import type { AlertasRepositoryPort } from '../../../domain/ports/out/inventario/alertas.repository.port';
import type { ConfiguracionAlertasRepositoryPort } from '../../../domain/ports/out/inventario/configuracion-alertas.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';

export class ConsultarAlertasDeStockYVencimientoService
  implements ConsultarAlertasDeStockYVencimientoUseCase
{
  constructor(
    private readonly alertas: AlertasRepositoryPort,
    private readonly configuraciones: ConfiguracionAlertasRepositoryPort,
    private readonly reloj: RelojPort,
  ) {}

  async listar(
    actor: UsuarioAutenticado,
    sedeId: string,
    consulta: ConsultaDeAlertas,
  ): Promise<{ items: Alerta[] }> {
    const clinicaId = this.clinicaDe(actor);
    this.sedeDe(actor, sedeId);
    const tipo = this.tipoDe(consulta);
    const alertas = await this.calcular(actor, clinicaId, sedeId, tipo ? [tipo] : TIPOS_DE_ALERTA);
    return { items: ordenarAlertas(alertas) };
  }

  async resumen(actor: UsuarioAutenticado, sedeId: string): Promise<ResumenDeAlertas> {
    const clinicaId = this.clinicaDe(actor);
    this.sedeDe(actor, sedeId);
    return resumirAlertas(await this.calcular(actor, clinicaId, sedeId, TIPOS_DE_ALERTA));
  }

  async obtenerConfiguracion(actor: UsuarioAutenticado): Promise<ConfiguracionDeAlertasVista> {
    const clinicaId = this.clinicaDe(actor);
    return vista(await this.configuracionDe(clinicaId));
  }

  async cambiarConfiguracion(
    actor: UsuarioAutenticado,
    cambio: CambioDeConfiguracionDeAlertas,
  ): Promise<ConfiguracionDeAlertasVista> {
    const clinicaId = this.clinicaDe(actor);
    const { diasAvisoVencimiento, version } = validarCambioDeConfiguracion(
      cambio.diasAvisoVencimiento,
      cambio.version,
    );
    const actual = await this.configuraciones.buscar(clinicaId);
    if (!actual) {
      // Aún no existe: se acepta sin versión (o 0, la que informó el GET); otra distinta es de un
      // recurso que ya no está como lo leyó la persona.
      if (version !== undefined && version !== 0) throw new VersionEnConflictoError();
      if (!(await this.configuraciones.crear({ clinicaId, diasAvisoVencimiento, version: 1 }))) {
        throw new VersionEnConflictoError();
      }
      return { diasAvisoVencimiento, version: 1 };
    }
    if (version === undefined) {
      throw new DatosInvalidosError([
        { campo: 'version', problema: 'Indique la versión de la configuración que leyó' },
      ]);
    }
    if (version !== actual.version) throw new VersionEnConflictoError();
    if (!(await this.configuraciones.actualizar(clinicaId, diasAvisoVencimiento, version))) {
      throw new VersionEnConflictoError();
    }
    return { diasAvisoVencimiento, version: version + 1 };
  }

  /** Calcula solo los tipos pedidos; una sola lectura de lotes sirve a los tres tipos de lote. */
  private async calcular(
    actor: UsuarioAutenticado,
    clinicaId: string,
    sedeId: string,
    tipos: readonly TipoDeAlerta[],
  ): Promise<Alerta[]> {
    const hoy = fechaLocal(this.reloj.ahora(), actor.zonaHoraria);
    const resultado: Alerta[] = [];
    if (tipos.includes('STOCK_BAJO')) {
      const productos = await this.alertas.candidatosStockBajo(clinicaId, sedeId, hoy);
      for (const p of productos) {
        const alerta = alertaDeStockBajo(
          { productoId: p.productoId, codigo: p.codigo, nombre: p.nombre, unidad: p.unidad },
          p.stockMinimo,
          p.lotes,
          hoy,
        );
        if (alerta) resultado.push(alerta);
      }
    }
    if (tipos.some((t) => t !== 'STOCK_BAJO')) {
      const { diasAvisoVencimiento } = await this.configuracionDe(clinicaId);
      const candidatos = await this.alertas.lotesConAlerta(
        clinicaId,
        sedeId,
        sumarDias(hoy, diasAvisoVencimiento),
      );
      for (const { lote, producto } of candidatos) {
        const clase = clasificarLote(lote, hoy, diasAvisoVencimiento);
        if (clase && tipos.includes(clase))
          resultado.push(alertaDeLote(clase, lote, producto, hoy));
      }
    }
    return resultado;
  }

  private async configuracionDe(clinicaId: string) {
    return (await this.configuraciones.buscar(clinicaId)) ?? configuracionPorDefecto(clinicaId);
  }

  private tipoDe(consulta: ConsultaDeAlertas): TipoDeAlerta | undefined {
    const t = consulta.tipo;
    if (t === undefined || t === null || t === '') return undefined;
    if (typeof t === 'string' && (TIPOS_DE_ALERTA as readonly string[]).includes(t)) {
      return t as TipoDeAlerta;
    }
    throw new DatosInvalidosError([
      { campo: 'tipo', problema: `Debe ser uno de: ${TIPOS_DE_ALERTA.join(', ')}` },
    ]);
  }

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }

  /** La sede debe ser una de las del token (el guard ya lo comprueba; el servicio no se fía). */
  private sedeDe(actor: UsuarioAutenticado, sedeId: string): void {
    if (!actor.sedes.some((s) => s.toLowerCase() === sedeId.toLowerCase())) {
      throw new SedeNoPermitidaError();
    }
  }
}

const vista = (c: {
  diasAvisoVencimiento: number;
  version: number;
}): ConfiguracionDeAlertasVista => ({
  diasAvisoVencimiento: c.diasAvisoVencimiento,
  version: c.version,
});
