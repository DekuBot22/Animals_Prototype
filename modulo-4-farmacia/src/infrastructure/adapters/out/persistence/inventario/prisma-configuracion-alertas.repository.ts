// Feature M4-011
// Acceso a datos de la configuración de las alertas con Prisma Client tipado, siempre con `clinicaId`
// (es la clave primaria: una fila por clínica). La versión se comprueba y sube en una sola sentencia
// (`updateMany` con `version` en el `where`); la creación concurrente de la primera fila llega como
// violación de la clave primaria y se responde `false`, no como 5xx.
import type { PrismaClient } from '@prisma/client';
import type { ConfiguracionAlertas } from '../../../../../domain/model/inventario/configuracion-alertas';
import type { ConfiguracionAlertasRepositoryPort } from '../../../../../domain/ports/out/inventario/configuracion-alertas.repository.port';
import { errorSinDatos, esViolacionDeUnico } from '../catalogo/traduccion-errores-prisma';

export class PrismaConfiguracionAlertasRepository implements ConfiguracionAlertasRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async buscar(clinicaId: string): Promise<ConfiguracionAlertas | null> {
    try {
      const fila = await this.prisma.configuracionAlertas.findFirst({ where: { clinicaId } });
      return fila
        ? {
            clinicaId: fila.clinicaId,
            diasAvisoVencimiento: fila.diasAvisoVencimiento,
            version: fila.version,
          }
        : null;
    } catch (error) {
      throw errorSinDatos(error, 'configuración de alertas');
    }
  }

  async crear(configuracion: ConfiguracionAlertas): Promise<boolean> {
    try {
      await this.prisma.configuracionAlertas.create({
        data: {
          clinicaId: configuracion.clinicaId,
          diasAvisoVencimiento: configuracion.diasAvisoVencimiento,
          version: configuracion.version,
        },
      });
      return true;
    } catch (error) {
      if (esViolacionDeUnico(error)) return false;
      throw errorSinDatos(error, 'configuración de alertas');
    }
  }

  async actualizar(
    clinicaId: string,
    diasAvisoVencimiento: number,
    versionEsperada: number,
  ): Promise<boolean> {
    try {
      const resultado = await this.prisma.configuracionAlertas.updateMany({
        where: { clinicaId, version: versionEsperada },
        data: { diasAvisoVencimiento, version: { increment: 1 } },
      });
      return resultado.count === 1;
    } catch (error) {
      throw errorSinDatos(error, 'configuración de alertas');
    }
  }
}
