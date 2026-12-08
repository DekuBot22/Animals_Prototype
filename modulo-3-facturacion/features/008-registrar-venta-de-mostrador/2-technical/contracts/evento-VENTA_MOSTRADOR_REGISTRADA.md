<!-- Copia generada de docs/contratos-integracion.md (raíz del repositorio) para M3-008. Si difieren, manda ese archivo. -->

# Contrato del evento `VENTA_MOSTRADOR_REGISTRADA`

## `VENTA_MOSTRADOR_REGISTRADA` (`VentaMostradorRegistrada`)

- **Routing key**: `facturacion.venta-mostrador.registrada` en el exchange `veterinaria.events`
- **Publica**: `M3-008` Registrar venta de mostrador (outbox)
- **Cuándo**: El cajero registra una venta de mostrador (productos sin receta).
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M4-010` | Farmacia e Inventario | `farmacia.venta-mostrador-registrada` | Descontar productos vendidos |

### Campos de `datos`

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| ventaId | uuid | Sí |  |
| sedeId | uuid | Sí | Sede de la venta; M4 descuenta de sus lotes |
| registradaEn | datetime | Sí |  |
| items[] | array | Sí | Al menos uno |
| items[].lineaId | uuid | Sí | Clave de idempotencia de la línea |
| items[].productoId | uuid | Sí |  |
| items[].cantidad | decimal | Sí | > 0, máx. 2 decimales |
| items[].unidad | string | Sí |  |

### Ejemplo (sobre completo)

```json
{
  "eventoId": "e4f5a6b7-c8d9-4e0f-8a1b-3c4d5e6f7a8b",
  "tipoEvento": "VENTA_MOSTRADOR_REGISTRADA",
  "version": 1,
  "ocurridoEn": "2026-12-02T16:05:00-05:00",
  "moduloOrigen": "FACTURACION",
  "clinicaId": "0b8f0d7e-5a8e-4c2b-9b1d-2f6a4e1c3b55",
  "zonaHoraria": "America/Bogota",
  "correlacionId": "3d4e5f6a-7b8c-4d9e-8f0a-1b2c3d4e5f6a",
  "datos": {
    "ventaId": "f5a6b7c8-d9e0-4f1a-9b2c-4d5e6f7a8b9c",
    "sedeId": "5d2c1b0a-9f8e-4d7c-6b5a-4f3e2d1c0b9a",
    "registradaEn": "2026-12-02T16:05:00-05:00",
    "items": [
      {
        "lineaId": "a6b7c8d9-e0f1-4a2b-8c3d-5e6f7a8b9c0d",
        "productoId": "0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d",
        "cantidad": "2",
        "unidad": "BOLSA"
      }
    ]
  }
}
```
