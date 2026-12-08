<!-- Copia generada de docs/contratos-integracion.md (raíz del repositorio) para M4-008. Si difieren, manda ese archivo. -->

# Contrato del evento `RECETA_EMITIDA`

## `RECETA_EMITIDA` (`RecetaEmitida`)

- **Routing key**: `pacientes.receta.emitida` en el exchange `veterinaria.events`
- **Publica**: `M1-011` Emitir receta (outbox)
- **Cuándo**: Al finalizar una atención que tiene receta; la receta queda emitida y no se edita.
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M4-008` | Farmacia e Inventario | `farmacia.receta-emitida` | Registrar receta por dispensar |

### Campos de `datos`

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| recetaId | uuid | Sí | Clave de idempotencia |
| codigo | string | Sí | Consecutivo `RX-000123` |
| atencionId | uuid | Sí |  |
| sedeId | uuid | Sí | Sede donde se emitió |
| emitidaEn | datetime | Sí |  |
| venceEn | date | Sí | Después de esta fecha no se dispensa |
| mascota.mascotaId | uuid | Sí |  |
| mascota.nombre | string | Sí | Copia para mostrar |
| mascota.especieCodigo | string | Sí |  |
| tutor.tutorId | uuid | Sí | Tutor responsable (quien paga) |
| tutor.nombre | string | Sí | Nombre o razón social |
| tutor.tipoDocumento | enum | Sí | `CC`, `CE`, `NIT`, `PASAPORTE`, `PPT` |
| tutor.numeroDocumento | string | Sí |  |
| veterinario.usuarioId | uuid | Sí |  |
| veterinario.nombre | string | Sí |  |
| veterinario.tarjetaProfesional | string | Sí | Del token de M0 |
| items[] | array | Sí | Al menos uno |
| items[].itemId | uuid | Sí |  |
| items[].productoId | uuid | No | Nulo si el medicamento no está en el catálogo de M4 (se compra afuera) |
| items[].descripcion | string | Sí | Nombre y concentración |
| items[].cantidad | decimal | Sí | > 0, máx. 2 decimales |
| items[].unidad | string | Sí |  |
| items[].indicaciones | string | Sí | Dosis, frecuencia y duración |

### Ejemplo (sobre completo)

```json
{
  "eventoId": "5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d",
  "tipoEvento": "RECETA_EMITIDA",
  "version": 1,
  "ocurridoEn": "2026-12-01T23:40:00-05:00",
  "moduloOrigen": "PACIENTES",
  "clinicaId": "0b8f0d7e-5a8e-4c2b-9b1d-2f6a4e1c3b55",
  "zonaHoraria": "America/Bogota",
  "correlacionId": "e7a1b2c3-d4e5-4f60-8a9b-0c1d2e3f4a5b",
  "datos": {
    "recetaId": "6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e",
    "codigo": "RX-000045",
    "atencionId": "a1f9c7d2-3b4e-4f5a-8c6d-7e8f9a0b1c2d",
    "sedeId": "5d2c1b0a-9f8e-4d7c-6b5a-4f3e2d1c0b9a",
    "emitidaEn": "2026-12-01T23:40:00-05:00",
    "venceEn": "2026-12-31",
    "mascota": {
      "mascotaId": "9a8b7c6d-5e4f-4a3b-2c1d-0e9f8a7b6c5d",
      "nombre": "Luna",
      "especieCodigo": "CANINO"
    },
    "tutor": {
      "tutorId": "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e",
      "nombre": "Ana Pérez",
      "tipoDocumento": "CC",
      "numeroDocumento": "1082345678"
    },
    "veterinario": {
      "usuarioId": "7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2910",
      "nombre": "Dra. Laura Gómez",
      "tarjetaProfesional": "MV-12345"
    },
    "items": [
      {
        "itemId": "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f",
        "productoId": "ff66aa77-bb88-4c99-8d00-e3f4a5b6c7d8",
        "descripcion": "Amoxicilina 250 mg tabletas",
        "cantidad": "14",
        "unidad": "TABLETA",
        "indicaciones": "1 tableta cada 12 horas por 7 días"
      }
    ]
  }
}
```
