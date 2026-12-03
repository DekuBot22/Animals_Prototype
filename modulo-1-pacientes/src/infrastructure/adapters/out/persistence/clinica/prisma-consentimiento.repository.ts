// Feature M1-012
// Acceso a datos de los consentimientos firmados. Prisma Client tipado, sin SQL crudo. Todo filtra por
// `clinicaId`. FR-003: solo crea y lee; no hay `update` ni `delete` aquí (un consentimiento firmado no
// se cambia; solo se va con el borrador de su atención por la cascada de la base). La lista de la
// atención no trae la imagen de la firma (`select` sin `firmaPng`); `buscar` sí, para imprimir.
import { Prisma, type PrismaClient } from '@prisma/client';
import {
  ConsentimientoInformado,
  type ResumenDeConsentimiento,
  type TipoDeConsentimiento,
  type TipoDeFirmante,
} from '../../../../../domain/model/clinica/consentimiento-informado';
import type { ConsentimientoRepositoryPort } from '../../../../../domain/ports/out/clinica/consentimiento.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

const SIN_FIRMA = {
  id: true,
  clinicaId: true,
  atencionId: true,
  servicioLineaId: true,
  tipo: true,
  texto: true,
  firmanteNombre: true,
  firmanteTipoDocumento: true,
  firmanteNumeroDocumento: true,
  firmanteTipo: true,
  relacionConTutor: true,
  firmadoEn: true,
  registradoPor: true,
} satisfies Prisma.ConsentimientoSelect;

type FilaSinFirma = Prisma.ConsentimientoGetPayload<{ select: typeof SIN_FIRMA }>;
type FilaConsentimiento = Prisma.ConsentimientoGetPayload<object>;

function resumenDeFila(fila: FilaSinFirma): ResumenDeConsentimiento {
  return {
    id: fila.id,
    clinicaId: fila.clinicaId,
    atencionId: fila.atencionId,
    servicioLineaId: fila.servicioLineaId,
    tipo: fila.tipo as TipoDeConsentimiento,
    texto: fila.texto,
    firmante: {
      tipo: fila.firmanteTipo as TipoDeFirmante,
      nombre: fila.firmanteNombre,
      tipoDocumento: fila.firmanteTipoDocumento,
      numeroDocumento: fila.firmanteNumeroDocumento,
      relacionConTutor: fila.relacionConTutor,
    },
    firmadoEn: fila.firmadoEn,
    registradoPor: fila.registradoPor,
  };
}

export function consentimientoDeFila(fila: FilaConsentimiento): ConsentimientoInformado {
  return new ConsentimientoInformado({
    ...resumenDeFila(fila),
    firmaPng: new Uint8Array(fila.firmaPng),
  });
}

export class PrismaConsentimientoRepository implements ConsentimientoRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async crear(consentimiento: ConsentimientoInformado, tx: ContextoTransaccion): Promise<void> {
    await this.ejecutar(() =>
      this.db(tx).consentimiento.create({
        data: {
          id: consentimiento.id,
          clinicaId: consentimiento.clinicaId,
          atencionId: consentimiento.atencionId,
          servicioLineaId: consentimiento.servicioLineaId,
          tipo: consentimiento.tipo,
          texto: consentimiento.texto,
          firmanteNombre: consentimiento.firmante.nombre,
          firmanteTipoDocumento: consentimiento.firmante.tipoDocumento,
          firmanteNumeroDocumento: consentimiento.firmante.numeroDocumento,
          firmanteTipo: consentimiento.firmante.tipo,
          relacionConTutor: consentimiento.firmante.relacionConTutor,
          firmaPng: Buffer.from(consentimiento.firmaPng),
          firmadoEn: consentimiento.firmadoEn,
          registradoPor: consentimiento.registradoPor,
        },
      }),
    );
  }

  async buscar(
    clinicaId: string,
    consentimientoId: string,
    tx?: ContextoTransaccion,
  ): Promise<ConsentimientoInformado | null> {
    const fila = await this.ejecutar(() =>
      this.db(tx).consentimiento.findFirst({ where: { id: consentimientoId, clinicaId } }),
    );
    return fila ? consentimientoDeFila(fila) : null;
  }

  async listarPorAtencion(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<ResumenDeConsentimiento[]> {
    const filas = await this.ejecutar(() =>
      this.db(tx).consentimiento.findMany({
        where: { clinicaId, atencionId },
        select: SIN_FIRMA,
        orderBy: [{ firmadoEn: 'asc' }, { id: 'asc' }],
      }),
    );
    return filas.map(resumenDeFila);
  }

  async contarPorAtencion(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<number> {
    return this.ejecutar(() =>
      this.db(tx).consentimiento.count({ where: { clinicaId, atencionId } }),
    );
  }

  private async ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (error) {
      // Los fallos de Prisma traen los datos de la consulta (aquí, la firma): se reemplazan por uno sin ellos.
      const motivo =
        error instanceof Prisma.PrismaClientKnownRequestError
          ? error.code
          : error instanceof Error
            ? error.name
            : 'desconocido';
      throw new Error(`Falló el acceso a datos de los consentimientos (${motivo})`);
    }
  }
}
