// Feature M3-013
// Feature M3-014
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ConfiguracionFiscalIncompletaError } from '../../../../../domain/errors/configuracion-fiscal-incompleta.error';
import { FacturaNoEncontradaError } from '../../../../../domain/errors/factura-no-encontrada.error';
import type { EstadoDian } from '../../../../../domain/model/facturas/factura';
import type {
  ContenidoDocumento,
  DatosParaTransmision,
  Documento,
  EstadoTransmision,
  FilaPanel,
  FiltroTransmisiones,
  Reclamada,
  Transmision,
} from '../../../../../domain/model/facturas/transmision';
import {
  calcularDesplazamiento,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type { TransmisionDocumentoRepositoryPort } from '../../../../../domain/ports/out/facturas/transmision-documento.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';
import { PrismaFacturaRepository } from './prisma-factura.repository';
import { PrismaFacturaLineaRepository } from './prisma-factura-linea.repository';

@Injectable()
export class PrismaTransmisionDocumentoRepository implements TransmisionDocumentoRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async datosFactura(
    clinicaId: string,
    facturaId: string,
    tx: ContextoTransaccion,
  ): Promise<DatosParaTransmision> {
    const db = clienteDe(tx);
    // Los lectores de M3-010 solo usan $queryRaw. Se enlazan al cliente de la emisión
    // para ver las filas aún sin confirmar, sin abrir otra conexión.
    const factura = await new PrismaFacturaRepository(db as PrismaService).buscarPorId(
      clinicaId,
      facturaId,
    );
    if (!factura) throw new FacturaNoEncontradaError();
    const [resolucion] = await db.$queryRaw<
      Array<{ numeroFiscal: string; claveTecnica: string | null }>
    >`
 SELECT r.prefijo || f.consecutivo::text AS "numeroFiscal",r.clave_tecnica AS "claveTecnica"
 FROM factura f JOIN resolucion_numeracion r ON r.id=f.resolucion_id AND r.clinica_id=f.clinica_id
 WHERE f.clinica_id=${clinicaId}::uuid AND f.id=${facturaId}::uuid`;
    if (!resolucion) throw new ConfiguracionFiscalIncompletaError();
    const lineas = await new PrismaFacturaLineaRepository(db as PrismaService).listar(
      clinicaId,
      facturaId,
    );
    const {
      numero,
      emitidaEn,
      emisor,
      adquiriente,
      subtotal,
      totalRecargos,
      totalImpuestos,
      total,
    } = factura;
    return {
      ...resolucion,
      numero,
      emitidaEn,
      emisor,
      adquiriente,
      subtotal,
      totalRecargos,
      totalImpuestos,
      total,
      lineas,
    };
  }

  async crear(
    clinicaId: string,
    facturaId: string,
    contenido: ContenidoDocumento,
    tx: ContextoTransaccion,
  ) {
    const db = clienteDe(tx);
    await db.$executeRaw`
 INSERT INTO transmision_documento (clinica_id,tipo_documento,documento_id,cufe,contenido)
 VALUES (${clinicaId}::uuid,'FACTURA',${facturaId}::uuid,${contenido.cufe},${JSON.stringify(contenido)}::jsonb)`;
    await db.factura.update({
      where: { clinicaId, id: facturaId },
      data: { cufe: contenido.cufe, estadoDian: 'PENDIENTE' },
    });
  }

  async datosNotaCredito(
    clinicaId: string,
    notaCreditoId: string,
    tx: ContextoTransaccion,
  ): Promise<DatosParaTransmision> {
    const db = clienteDe(tx);
    const [nota] = await db.$queryRaw<
      Array<{
        facturaId: string;
        numero: string;
        emitidaEn: Date;
        numeroFiscal: string;
        facturaAnulada: string;
      }>
    >`
 SELECT n.factura_id AS "facturaId",n.numero,n.emitida_en AS "emitidaEn",
 r.prefijo || n.consecutivo::text AS "numeroFiscal",f.numero AS "facturaAnulada"
 FROM nota_credito n
 JOIN resolucion_numeracion r ON r.id=n.resolucion_id AND r.clinica_id=n.clinica_id
 JOIN factura f ON f.id=n.factura_id AND f.clinica_id=n.clinica_id
 WHERE n.clinica_id=${clinicaId}::uuid AND n.id=${notaCreditoId}::uuid`;
    if (!nota) throw new FacturaNoEncontradaError();
    const factura = await new PrismaFacturaRepository(db as PrismaService).buscarPorId(
      clinicaId,
      nota.facturaId,
    );
    if (!factura) throw new FacturaNoEncontradaError();
    const lineas = await new PrismaFacturaLineaRepository(db as PrismaService).listar(
      clinicaId,
      nota.facturaId,
    );
    // La anulación es total: la nota crédito lleva los valores, el emisor y el adquiriente de la
    // factura anulada, con su propio número y su propia fecha.
    return {
      numero: nota.numero,
      numeroFiscal: nota.numeroFiscal,
      emitidaEn: nota.emitidaEn,
      claveTecnica: null,
      facturaAnulada: nota.facturaAnulada,
      emisor: factura.emisor,
      adquiriente: factura.adquiriente,
      subtotal: factura.subtotal,
      totalRecargos: factura.totalRecargos,
      totalImpuestos: factura.totalImpuestos,
      total: factura.total,
      lineas,
    };
  }

  async crearNotaCredito(
    clinicaId: string,
    notaCreditoId: string,
    contenido: ContenidoDocumento,
    tx: ContextoTransaccion,
  ) {
    const db = clienteDe(tx);
    await db.$executeRaw`
 INSERT INTO transmision_documento (clinica_id,tipo_documento,documento_id,cufe,contenido)
 VALUES (${clinicaId}::uuid,'NOTA_CREDITO',${notaCreditoId}::uuid,${contenido.cufe},${JSON.stringify(contenido)}::jsonb)`;
    await db.$executeRaw`
 UPDATE nota_credito SET cude=${contenido.cufe},estado_dian='PENDIENTE'
 WHERE clinica_id=${clinicaId}::uuid AND id=${notaCreditoId}::uuid`;
  }

  reclamar(): Promise<Reclamada[]> {
    // Única operación global del proceso. La sentencia termina antes de contactar al proveedor.
    return this.prisma.$queryRaw<Reclamada[]>`
 UPDATE transmision_documento SET proximo_intento_en = now() + interval '5 minutes'
 WHERE id IN (
 SELECT id FROM transmision_documento
 WHERE estado = 'PENDIENTE' AND proximo_intento_en <= now()
 ORDER BY proximo_intento_en, id LIMIT 50
 FOR UPDATE SKIP LOCKED
 )
 RETURNING id AS "transmisionId",clinica_id AS "clinicaId",tipo_documento AS "tipoDocumento",
 documento_id AS "documentoId",contenido,intentos`;
  }

  async guardar(fila: Reclamada, resultado: Transmision, tx: ContextoTransaccion) {
    const { estado, intentos, mensajes, esperaMinutos } = resultado;
    const filas = await clienteDe(tx).$executeRaw`
 UPDATE transmision_documento SET estado=${estado},intentos=${intentos}::int,
 respuesta=${JSON.stringify({ mensajes })}::jsonb,
 aceptada_en=CASE WHEN ${estado}::text='ACEPTADA' THEN now() ELSE NULL END,
 proximo_intento_en=CASE WHEN ${esperaMinutos}::int IS NULL THEN proximo_intento_en
 ELSE now()+${esperaMinutos}::int * interval '1 minute' END
 WHERE clinica_id=${fila.clinicaId}::uuid AND id=${fila.transmisionId}::uuid AND estado='PENDIENTE'
 AND intentos=${fila.intentos}::int`;
    if (!filas) return false;
    if (estado !== 'PENDIENTE') await this.reflejar(fila.clinicaId, fila, estado, tx);
    return true;
  }

  async reintentar(clinicaId: string, id: string, tx: ContextoTransaccion) {
    const [fila] = await clienteDe(tx).$queryRaw<Documento[]>`
 UPDATE transmision_documento
 SET estado='PENDIENTE',intentos=0,proximo_intento_en=now(),respuesta=NULL
 WHERE clinica_id = ${clinicaId}::uuid AND id = ${id}::uuid AND estado = 'FALLIDA'
 RETURNING tipo_documento AS "tipoDocumento", documento_id AS "documentoId"`;
    if (!fila) return false;
    await this.reflejar(clinicaId, fila, 'PENDIENTE', tx);
    return true;
  }
  private async reflejar(
    clinicaId: string,
    documento: Documento,
    estadoDian: EstadoDian,
    tx: ContextoTransaccion,
  ) {
    if (documento.tipoDocumento === 'FACTURA')
      await clienteDe(tx).factura.update({
        where: { clinicaId, id: documento.documentoId },
        data: { estadoDian },
      });
    else
      await clienteDe(tx).$executeRaw`
 UPDATE nota_credito SET estado_dian=${estadoDian}
 WHERE clinica_id=${clinicaId}::uuid AND id=${documento.documentoId}::uuid`;
  }

  async consultar(clinicaId: string, facturaId: string) {
    const [fila] = await this.prisma.$queryRaw<
      Array<(EstadoTransmision & { cufe: string }) | { estado: null }>
    >`
 SELECT t.estado,t.cufe,t.intentos,CASE WHEN t.estado='PENDIENTE' THEN t.proximo_intento_en END AS "proximoIntentoEn",
 COALESCE(t.respuesta->'mensajes','[]'::jsonb) AS mensajes
 FROM factura f LEFT JOIN transmision_documento t ON t.clinica_id=f.clinica_id
 AND t.documento_id=f.id AND t.tipo_documento='FACTURA'
 WHERE f.clinica_id=${clinicaId}::uuid AND f.id=${facturaId}::uuid`;
    if (!fila) return null;
    return fila.estado === null ? ('NO_APLICA' as const) : fila;
  }

  async listar(clinicaId: string, filtro: FiltroTransmisiones, pagina: ParametrosPaginacion) {
    const condiciones = [Prisma.sql`clinica_id=${clinicaId}::uuid`];
    if (filtro.estado) condiciones.push(Prisma.sql`estado=${filtro.estado}`);
    if (filtro.desde) condiciones.push(Prisma.sql`creada_en>=${filtro.desde}::timestamptz`);
    if (filtro.hastaExclusivo)
      condiciones.push(Prisma.sql`creada_en<${filtro.hastaExclusivo}::timestamptz`);
    const donde = Prisma.join(condiciones, ' AND ');
    const items = await this.prisma.$queryRaw<FilaPanel[]>(Prisma.sql`
 SELECT id AS "transmisionId",tipo_documento AS "tipoDocumento",documento_id AS "documentoId",
 contenido->>'numero' AS numero,estado,intentos,
 CASE WHEN estado='PENDIENTE' THEN proximo_intento_en END AS "proximoIntentoEn",
 COALESCE(respuesta->'mensajes','[]'::jsonb) AS mensajes,creada_en AS "creadaEn",aceptada_en AS "aceptadaEn"
 FROM transmision_documento WHERE ${donde} ORDER BY creada_en DESC,id
 LIMIT ${pagina.tamanoPagina} OFFSET ${calcularDesplazamiento(pagina)}`);
    const [{ total }] = await this.prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
 SELECT count(*)::int AS total FROM transmision_documento WHERE ${donde}`);
    return { items, total };
  }
}
