// Feature M3-002
import { VersionEnConflictoError } from '../../../domain/errors/error-dominio';
import {
  validarRegla,
  type CategoriaServicio,
  type DatosRegla,
  type TipoRecargo,
} from '../../../domain/model/configuracion/regla-recargo';
import type { ConfigurarRecargosUseCase } from '../../../domain/ports/in/configuracion/configurar-recargos.use-case';
import type { ReglaRecargoRepositoryPort } from '../../../domain/ports/out/configuracion/regla-recargo.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';
import { cambioFiscal } from './contexto-fiscal';
import type { RecargosService } from './recargos.service';

export class ConfigurarRecargosService implements ConfigurarRecargosUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly reglas: ReglaRecargoRepositoryPort,
    private readonly transaccion: TransaccionPort,
    private readonly recargos: RecargosService,
  ) {}
  async listar() {
    return { items: await this.reglas.listar(this.contexto.clinicaId()) };
  }
  async guardar(tipo: TipoRecargo, datos: DatosRegla, version?: number) {
    const cambio = cambioFiscal(this.contexto);
    const regla = validarRegla(tipo, datos);
    return this.transaccion.ejecutar(async (tx) => {
      const guardada =
        version === undefined
          ? await this.reglas.crear(cambio, regla, tx)
          : await this.reglas.actualizar(cambio, regla, version, tx);
      if (!guardada) throw new VersionEnConflictoError();
      return { ...regla, version: (version ?? 0) + 1 };
    });
  }
  async simular(categoriaServicio: CategoriaServicio, instante: Date) {
    const resultado = await this.recargos.recargo(
      this.contexto.clinicaId(),
      categoriaServicio,
      instante,
      this.contexto.obtener().zonaHoraria,
    );
    return {
      tipo: resultado?.tipo ?? null,
      porcentaje: resultado?.porcentaje.toFixed(2) ?? '0.00',
    };
  }
}
