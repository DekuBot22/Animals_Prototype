// Feature M3-013
// Feature M3-014
import { randomUUID } from 'node:crypto';
import type { EstadoDian } from '../../src/domain/model/facturas/factura';
import type { FilaPanel, Reclamada } from '../../src/domain/model/facturas/transmision';
import { calcularDesplazamiento } from '../../src/domain/model/shared/paginacion';
import type { TransmisionDocumentoRepositoryPort } from '../../src/domain/ports/out/facturas/transmision-documento.repository.port';
import type { RelojPort } from '../../src/domain/ports/out/reloj.port';
import type { AlmacenFacturas, datosEnMemoria } from './facturar-cuenta';

type Fila = FilaPanel & Reclamada;
export function transmisionesEnMemoria(
  almacen: AlmacenFacturas,
  fiscal: ReturnType<typeof datosEnMemoria>['fiscal'],
  reloj: RelojPort,
) {
  const filas: Fila[] = [];
  const factura = (clinicaId: string, id: string) =>
    almacen.facturas.find((f) => f.clinicaId === clinicaId && f.facturaId === id);
  const nota = (clinicaId: string, id: string) =>
    almacen.notas.find((n) => n.clinicaId === clinicaId && n.notaCreditoId === id);
  const reflejar = (fila: Fila, estado: EstadoDian) => {
    fila.estado = estado;
    if (fila.tipoDocumento === 'FACTURA')
      factura(fila.clinicaId, fila.documentoId)!.estadoDian = estado;
    else {
      const n = nota(fila.clinicaId, fila.documentoId);
      if (n) n.estadoDian = estado;
    }
  };
  const agregar = (
    clinicaId: string,
    documentoId: string,
    tipoDocumento: Fila['tipoDocumento'],
    contenido: Fila['contenido'],
  ) => {
    const fecha = reloj.ahora();
    const fila: Fila = {
      clinicaId,
      documentoId,
      contenido,
      tipoDocumento,
      transmisionId: randomUUID(),
      numero: contenido.numero,
      estado: 'PENDIENTE',
      intentos: 0,
      mensajes: [],
      creadaEn: fecha,
      aceptadaEn: null,
      proximoIntentoEn: fecha,
    };
    filas.push(fila);
    return fila;
  };
  const acceso: TransmisionDocumentoRepositoryPort = {
    async datosFactura(clinicaId, id) {
      const f = factura(clinicaId, id)!;
      const [resolucion] = await fiscal.accesoNumeracion.listar(clinicaId);
      const {
        numero,
        emitidaEn,
        emisor,
        adquiriente,
        subtotal,
        totalRecargos,
        totalImpuestos,
        total,
      } = f;
      return {
        numero,
        numeroFiscal: resolucion.prefijo + f.consecutivo,
        emitidaEn,
        emisor,
        adquiriente,
        subtotal,
        totalRecargos,
        totalImpuestos,
        total,
        claveTecnica: resolucion.tieneClaveTecnica ? 'clave-de-prueba' : null,
        lineas: await almacen.accesoLineas().listar(clinicaId, id),
      };
    },
    async crear(clinicaId, documentoId, contenido) {
      const fila = agregar(clinicaId, documentoId, 'FACTURA', contenido);
      factura(clinicaId, documentoId)!.cufe = contenido.cufe;
      reflejar(fila, 'PENDIENTE');
    },
    async datosNotaCredito(clinicaId, notaCreditoId) {
      const n = nota(clinicaId, notaCreditoId)!;
      const f = factura(clinicaId, n.facturaId)!;
      const resolucion = (await fiscal.accesoNumeracion.listar(clinicaId)).find(
        (r) => r.resolucionId === n.resolucionId,
      )!;
      const { emisor, adquiriente, subtotal, totalRecargos, totalImpuestos, total } = f;
      return {
        numero: n.numero,
        numeroFiscal: resolucion.prefijo + n.consecutivo,
        emitidaEn: n.emitidaEn,
        claveTecnica: null,
        facturaAnulada: f.numero,
        emisor,
        adquiriente,
        subtotal,
        totalRecargos,
        totalImpuestos,
        total,
        lineas: await almacen.accesoLineas().listar(clinicaId, n.facturaId),
      };
    },
    async crearNotaCredito(clinicaId, notaCreditoId, contenido) {
      const fila = agregar(clinicaId, notaCreditoId, 'NOTA_CREDITO', contenido);
      const n = nota(clinicaId, notaCreditoId)!;
      n.cude = contenido.cufe;
      reflejar(fila, 'PENDIENTE');
    },
    async reclamar() {
      const ahora = reloj.ahora();
      return filas
        .filter((f) => f.estado === 'PENDIENTE' && f.proximoIntentoEn! <= ahora)
        .slice(0, 50)
        .map((f) => {
          f.proximoIntentoEn = new Date(ahora.getTime() + 300000);
          return { ...f };
        });
    },
    async guardar(reclamo, resultado) {
      const f = filas.find(
        (f) =>
          f.clinicaId === reclamo.clinicaId &&
          f.transmisionId === reclamo.transmisionId &&
          f.estado === 'PENDIENTE' &&
          // Igual que el SQL: solo guarda quien reclamó con los mismos intentos.
          f.intentos === reclamo.intentos,
      );
      if (!f) return false;
      reflejar(f, resultado.estado);
      f.intentos = resultado.intentos;
      f.mensajes = resultado.mensajes;
      f.aceptadaEn = resultado.estado === 'ACEPTADA' ? reloj.ahora() : null;
      f.proximoIntentoEn =
        resultado.esperaMinutos === null
          ? null
          : new Date(reloj.ahora().getTime() + resultado.esperaMinutos * 60000);
      return true;
    },
    async consultar(clinicaId, id) {
      if (!factura(clinicaId, id)) return null;
      const f = filas.find(
        (f) => f.clinicaId === clinicaId && f.documentoId === id && f.tipoDocumento === 'FACTURA',
      );
      if (!f) return 'NO_APLICA';
      const { estado, intentos, proximoIntentoEn, mensajes, contenido } = f;
      return { estado, intentos, proximoIntentoEn, mensajes, cufe: contenido.cufe };
    },
    async listar(clinicaId, filtro, pagina) {
      const visibles = filas
        .filter(
          (f) =>
            f.clinicaId === clinicaId &&
            (!filtro.estado || f.estado === filtro.estado) &&
            (!filtro.desde || f.creadaEn >= filtro.desde) &&
            (!filtro.hastaExclusivo || f.creadaEn < filtro.hastaExclusivo),
        )
        .sort(
          (a, b) =>
            b.creadaEn.getTime() - a.creadaEn.getTime() ||
            a.transmisionId.localeCompare(b.transmisionId),
        );
      const inicio = calcularDesplazamiento(pagina);
      return {
        total: visibles.length,
        items: visibles
          .slice(inicio, inicio + pagina.tamanoPagina)
          .map(({ clinicaId: _id, contenido: _contenido, ...fila }) => fila),
      };
    },
    async reintentar(clinicaId, id) {
      const f = filas.find(
        (f) => f.clinicaId === clinicaId && f.transmisionId === id && f.estado === 'FALLIDA',
      );
      if (!f) return false;
      reflejar(f, 'PENDIENTE');
      f.intentos = 0;
      f.proximoIntentoEn = reloj.ahora();
      f.mensajes = [];
      return true;
    },
  };
  return {
    filas,
    acceso,
    guardar() {
      const copia = filas.map((f) => ({ ...f }));
      return () => filas.splice(0, filas.length, ...copia);
    },
  };
}
