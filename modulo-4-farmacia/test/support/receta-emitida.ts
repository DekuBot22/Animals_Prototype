// Feature M4-008
// Datos de ejemplo de `RECETA_EMITIDA` (los del contrato de la raíz) y constructores para las pruebas
// de M4-008. Cada prueba cambia solo lo que necesita.
export const RECETA_ID = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e';
export const ITEM_1 = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
export const ITEM_2 = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e10';
export const ITEM_3 = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e11';
export const AMOXICILINA = 'ff66aa77-bb88-4c99-8d00-e3f4a5b6c7d8';
export const IBUPROFENO = 'ff66aa77-bb88-4c99-8d00-e3f4a5b6c7d9';
export const SEDE_EMISION = '5d2c1b0a-9f8e-4d7c-8b5a-4f3e2d1c0b9a';

export const itemDeReceta = (cambios: Record<string, unknown> = {}): Record<string, unknown> => ({
  itemId: ITEM_1,
  productoId: AMOXICILINA,
  descripcion: 'Amoxicilina 250 mg tabletas',
  cantidad: '14',
  unidad: 'TABLETA',
  indicaciones: '1 tableta cada 12 horas por 7 días',
  ...cambios,
});

export const datosDeReceta = (cambios: Record<string, unknown> = {}): Record<string, unknown> => ({
  recetaId: RECETA_ID,
  codigo: 'RX-000045',
  atencionId: 'a1f9c7d2-3b4e-4f5a-8c6d-7e8f9a0b1c2d',
  sedeId: SEDE_EMISION,
  emitidaEn: '2026-12-01T23:40:00-05:00',
  venceEn: '2026-12-31',
  mascota: {
    mascotaId: '9a8b7c6d-5e4f-4a3b-8c1d-0e9f8a7b6c5d',
    nombre: 'Luna',
    especieCodigo: 'CANINO',
  },
  tutor: {
    tutorId: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
    nombre: 'Ana Pérez',
    tipoDocumento: 'CC',
    numeroDocumento: '1082345678',
  },
  veterinario: {
    usuarioId: '7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2910',
    nombre: 'Dra. Laura Gómez',
    tarjetaProfesional: 'MV-12345',
  },
  items: [itemDeReceta()],
  ...cambios,
});

/** Generador de PK de ítems determinista (el servicio real usa `GeneradorIdPort`). */
export function generadorSecuencial(prefijo = 'aa800000'): { nuevoId: () => string } {
  let n = 0;
  return { nuevoId: () => `${prefijo}-0000-4000-8000-${String(++n).padStart(12, '0')}` };
}
