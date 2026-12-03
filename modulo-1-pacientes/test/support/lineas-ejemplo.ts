// Feature M1-009
// Líneas de atención de ejemplo para las pruebas (las agrega M1-010 en producción): un servicio y un
// insumo con los datos del ejemplo de `docs/contratos-integracion.md`.
import {
  LineaInsumo,
  LineaServicio,
  type DatosLineaInsumo,
  type DatosLineaServicio,
} from '../../src/domain/model/clinica/linea-servicio-insumo';

export function unaLineaDeServicio(cambios: Partial<DatosLineaServicio> = {}): LineaServicio {
  return new LineaServicio({
    id: '11111111-2222-4333-8444-555555555555',
    clinicaId: 'c-1',
    atencionId: 'a-1',
    servicioId: 'aa11bb22-cc33-4d44-8e55-ff6677889900',
    codigo: 'URG-001',
    nombre: 'Consulta de urgencia',
    categoriaServicio: 'URGENCIA',
    cantidad: 1,
    precioBase: null,
    categoriaImpuesto: 'GENERAL',
    requiereConsentimiento: false,
    ...cambios,
  });
}

export function unaLineaDeInsumo(cambios: Partial<DatosLineaInsumo> = {}): LineaInsumo {
  return new LineaInsumo({
    id: '66666666-7777-4888-9999-000000000000',
    clinicaId: 'c-1',
    atencionId: 'a-1',
    productoId: 'bb22cc33-dd44-4e55-8f66-a0b1c2d3e4f5',
    loteId: 'cc33dd44-ee55-4f66-8a77-b1c2d3e4f5a6',
    codigoLote: 'L2309A',
    nombre: 'Meloxicam inyectable 2 ml',
    categoriaProducto: 'MEDICAMENTO',
    unidad: 'AMPOLLA',
    cantidad: '1.00',
    facturable: true,
    precioBase: '18000.00',
    categoriaImpuesto: 'EXCLUIDO',
    dosisCodigo: null,
    proximaDosisFecha: null,
    ...cambios,
  });
}
