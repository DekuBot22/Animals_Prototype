<!-- Copia generada de docs/contratos-integracion.md (raíz del repositorio) para M3-006. Si difieren, manda ese archivo. -->

# Contrato del evento `PRODUCTOS_DISPENSADOS`

## `PRODUCTOS_DISPENSADOS` (`ProductosDispensados`)

- **Routing key**: `farmacia.productos.dispensados` en el exchange `veterinaria.events`
- **Publica**: `M4-009` Dispensar receta (outbox)
- **Cuándo**: El auxiliar de farmacia entrega productos de una receta.
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M3-006` | Facturación y Caja | `facturacion.productos-dispensados` | Registrar cargos de dispensación |

### Campos de `datos`

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| dispensacionId | uuid | Sí |  |
| recetaId | uuid | Sí |  |
| recetaCodigo | string | Sí |  |
| sedeId | uuid | Sí | Sede donde se entregó |
| dispensadaEn | datetime | Sí |  |
| mascota.mascotaId | uuid | Sí |  |
| mascota.nombre | string | Sí | Copia para mostrar |
| tutor.tutorId | uuid | Sí | Tutor responsable (quien paga) |
| tutor.nombre | string | Sí | Nombre o razón social |
| tutor.tipoDocumento | enum | Sí | `CC`, `CE`, `NIT`, `PASAPORTE`, `PPT` |
| tutor.numeroDocumento | string | Sí |  |
| items[] | array | Sí | Al menos uno |
| items[].lineaId | uuid | Sí | Clave de idempotencia de la línea |
| items[].productoId | uuid | Sí |  |
| items[].nombre | string | Sí |  |
| items[].loteId | uuid \| null | Sí si el producto maneja lote; `null` si no | Obligatorio si el producto tiene `manejaLote = true`; `null` si `manejaLote = false` |
| items[].codigoLote | string \| null | Sí si el producto maneja lote; `null` si no | `null` exactamente cuando `loteId` es `null` |
| items[].cantidad | decimal | Sí | > 0, máx. 2 decimales |
| items[].unidad | string | Sí |  |
| items[].precioBase | decimal | Sí | Precio unitario de M4 al dispensar |
| items[].categoriaImpuesto | enum | Sí | `GENERAL`, `REDUCIDA`, `EXENTO`, `EXCLUIDO` |

> **Decisión de diseño (por confirmar con el equipo)**: para productos con `manejaLote = false`, en `ATENCION_FINALIZADA` `insumos[]` y en `PRODUCTOS_DISPENSADOS` `items[]`, `loteId` y `codigoLote` van en `null`; para productos con `manejaLote = true` son obligatorios. Farmacia descuenta las unidades sin lote de su lote técnico «sin lote» de la sede. `VACUNA_APLICADA` no cambia (las vacunas siempre manejan lote).

### Ejemplo (sobre completo)

```json
{
  "eventoId": "a0b1c2d3-e4f5-4a6b-8c7d-9e0f1a2b3c4d",
  "tipoEvento": "PRODUCTOS_DISPENSADOS",
  "version": 1,
  "ocurridoEn": "2026-12-02T08:30:00-05:00",
  "moduloOrigen": "FARMACIA",
  "clinicaId": "0b8f0d7e-5a8e-4c2b-9b1d-2f6a4e1c3b55",
  "zonaHoraria": "America/Bogota",
  "correlacionId": "2c3d4e5f-6a7b-4c8d-9e9f-0a1b2c3d4e5f",
  "datos": {
    "dispensacionId": "b1c2d3e4-f5a6-4b7c-9d8e-0f1a2b3c4d5e",
    "recetaId": "6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e",
    "recetaCodigo": "RX-000045",
    "sedeId": "5d2c1b0a-9f8e-4d7c-6b5a-4f3e2d1c0b9a",
    "dispensadaEn": "2026-12-02T08:30:00-05:00",
    "mascota": {
      "mascotaId": "9a8b7c6d-5e4f-4a3b-2c1d-0e9f8a7b6c5d",
      "nombre": "Luna"
    },
    "tutor": {
      "tutorId": "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e",
      "nombre": "Ana Pérez",
      "tipoDocumento": "CC",
      "numeroDocumento": "1082345678"
    },
    "items": [
      {
        "lineaId": "c2d3e4f5-a6b7-4c8d-8e9f-1a2b3c4d5e6f",
        "productoId": "ff66aa77-bb88-4c99-8d00-e3f4a5b6c7d8",
        "nombre": "Amoxicilina 250 mg tabletas",
        "loteId": "d3e4f5a6-b7c8-4d9e-9f0a-2b3c4d5e6f7a",
        "codigoLote": "AMX0925",
        "cantidad": "14",
        "unidad": "TABLETA",
        "precioBase": "1200.00",
        "categoriaImpuesto": "EXCLUIDO"
      }
    ]
  }
}
```
