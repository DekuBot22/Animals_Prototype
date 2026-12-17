<!-- Copia generada de docs/contratos-integracion.md (raíz del repositorio) para M2-010. Si difieren, manda ese archivo. -->

# Contrato del evento `ATENCION_FINALIZADA`

## `ATENCION_FINALIZADA` (`AtencionFinalizada`)

- **Routing key**: `pacientes.atencion.finalizada` en el exchange `veterinaria.events`
- **Publica**: `M1-009` Registrar atención clínica (outbox)
- **Cuándo**: El veterinario finaliza una atención (consulta, control, vacunación, urgencia o evolución de un hospitalizado).
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M2-010` | Agenda y Hospitalización | `agenda.atencion-finalizada` | Marcar cita como atendida |
| `M3-004` | Facturación y Caja | `facturacion.atencion-finalizada` | Registrar cargos de la atención |
| `M4-007` | Farmacia e Inventario | `farmacia.atencion-finalizada` | Descontar insumos aplicados |

### Campos de `datos`

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| atencionId | uuid | Sí | Identidad de la atención |
| tipo | enum | Sí | `CONSULTA`, `CONTROL`, `VACUNACION`, `URGENCIA`, `EVOLUCION` |
| sedeId | uuid | Sí | Sede donde se atendió |
| citaId | uuid | No | Cita de M2 que originó la atención; nulo si fue sin cita |
| hospitalizacionId | uuid | No | Hospitalización de M2 cuando `tipo = EVOLUCION` |
| iniciadaEn | datetime | Sí | Inicio de la atención; M3 la usa para los recargos |
| finalizadaEn | datetime | Sí |  |
| mascota.mascotaId | uuid | Sí |  |
| mascota.nombre | string | Sí | Copia para mostrar |
| mascota.especieCodigo | string | Sí | Código de especie de M1 |
| mascota.tamano | enum | Sí | `PEQUENO`, `MEDIANO`, `GRANDE`, `GIGANTE`, `NO_APLICA` |
| tutor.tutorId | uuid | Sí | Tutor responsable (quien paga) |
| tutor.nombre | string | Sí | Nombre o razón social |
| tutor.tipoDocumento | enum | Sí | `CC`, `CE`, `NIT`, `PASAPORTE`, `PPT` |
| tutor.numeroDocumento | string | Sí |  |
| veterinario.usuarioId | uuid | Sí | Usuario de M0 |
| veterinario.nombre | string | Sí |  |
| servicios[] | array | Sí | Al menos uno |
| servicios[].lineaId | uuid | Sí | Clave de idempotencia de la línea |
| servicios[].servicioId | uuid | Sí | Servicio del catálogo de M1 |
| servicios[].codigo | string | Sí |  |
| servicios[].nombre | string | Sí |  |
| servicios[].categoriaServicio | enum | Sí | `CONSULTA`, `URGENCIA`, `VACUNACION`, `PROCEDIMIENTO`, `CIRUGIA`, `LABORATORIO`, `IMAGENES`, `PELUQUERIA`, `OTRO` |
| servicios[].cantidad | decimal | Sí | > 0, máx. 2 decimales |
| servicios[].precioBase | decimal | Sí | Precio unitario congelado al finalizar (ya resuelto por tamaño) |
| servicios[].categoriaImpuesto | enum | Sí | `GENERAL`, `REDUCIDA`, `EXENTO`, `EXCLUIDO` |
| insumos[] | array | Sí | Puede ser vacío |
| insumos[].lineaId | uuid | Sí | Clave de idempotencia de la línea |
| insumos[].productoId | uuid | Sí | Producto de M4 |
| insumos[].loteId | uuid \| null | Sí si el producto maneja lote; `null` si no | Lote de M4 elegido por el veterinario. Obligatorio si el producto tiene `manejaLote = true`; `null` si `manejaLote = false` (no hay lotes que elegir) |
| insumos[].codigoLote | string \| null | Sí si el producto maneja lote; `null` si no | `null` exactamente cuando `loteId` es `null` |
| insumos[].nombre | string | Sí |  |
| insumos[].cantidad | decimal | Sí | > 0, máx. 2 decimales |
| insumos[].unidad | string | Sí |  |
| insumos[].facturable | boolean | Sí | Si es `false`, va incluido en el precio del servicio y M3 lo ignora |
| insumos[].precioBase | decimal | Sí | Precio unitario de M4 al momento de registrarlo |
| insumos[].categoriaImpuesto | enum | Sí | `GENERAL`, `REDUCIDA`, `EXENTO`, `EXCLUIDO` |

> **Decisión de diseño (por confirmar con el equipo)**: para productos con `manejaLote = false`, en `ATENCION_FINALIZADA` `insumos[]` y en `PRODUCTOS_DISPENSADOS` `items[]`, `loteId` y `codigoLote` van en `null`; para productos con `manejaLote = true` son obligatorios. Farmacia descuenta las unidades sin lote de su lote técnico «sin lote» de la sede. `VACUNA_APLICADA` no cambia (las vacunas siempre manejan lote).

### Ejemplo (sobre completo)

```json
{
  "eventoId": "6c1c2f7e-2a3b-4b8e-9a51-0f3e2c1d9a10",
  "tipoEvento": "ATENCION_FINALIZADA",
  "version": 1,
  "ocurridoEn": "2026-12-01T23:40:00-05:00",
  "moduloOrigen": "PACIENTES",
  "clinicaId": "0b8f0d7e-5a8e-4c2b-9b1d-2f6a4e1c3b55",
  "zonaHoraria": "America/Bogota",
  "correlacionId": "e7a1b2c3-d4e5-4f60-8a9b-0c1d2e3f4a5b",
  "datos": {
    "atencionId": "a1f9c7d2-3b4e-4f5a-8c6d-7e8f9a0b1c2d",
    "tipo": "URGENCIA",
    "sedeId": "5d2c1b0a-9f8e-4d7c-6b5a-4f3e2d1c0b9a",
    "citaId": "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f",
    "hospitalizacionId": null,
    "iniciadaEn": "2026-12-01T22:55:00-05:00",
    "finalizadaEn": "2026-12-01T23:40:00-05:00",
    "mascota": {
      "mascotaId": "9a8b7c6d-5e4f-4a3b-2c1d-0e9f8a7b6c5d",
      "nombre": "Luna",
      "especieCodigo": "CANINO",
      "tamano": "MEDIANO"
    },
    "tutor": {
      "tutorId": "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e",
      "nombre": "Ana Pérez",
      "tipoDocumento": "CC",
      "numeroDocumento": "1082345678"
    },
    "veterinario": {
      "usuarioId": "7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2910",
      "nombre": "Dra. Laura Gómez"
    },
    "servicios": [
      {
        "lineaId": "11111111-2222-4333-8444-555555555555",
        "servicioId": "aa11bb22-cc33-4d44-8e55-ff6677889900",
        "codigo": "URG-001",
        "nombre": "Consulta de urgencia",
        "categoriaServicio": "URGENCIA",
        "cantidad": "1",
        "precioBase": "95000.00",
        "categoriaImpuesto": "GENERAL"
      }
    ],
    "insumos": [
      {
        "lineaId": "66666666-7777-4888-9999-000000000000",
        "productoId": "bb22cc33-dd44-4e55-8f66-a0b1c2d3e4f5",
        "loteId": "cc33dd44-ee55-4f66-8a77-b1c2d3e4f5a6",
        "codigoLote": "L2309A",
        "nombre": "Meloxicam inyectable 2 ml",
        "cantidad": "1",
        "unidad": "AMPOLLA",
        "facturable": true,
        "precioBase": "18000.00",
        "categoriaImpuesto": "EXCLUIDO"
      }
    ]
  }
}
```
