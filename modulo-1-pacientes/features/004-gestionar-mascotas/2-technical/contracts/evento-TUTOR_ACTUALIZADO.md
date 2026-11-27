<!-- Copia generada de docs/contratos-integracion.md (raíz del repositorio) para M1-004. Si difieren, manda ese archivo. -->

# Contrato del evento `TUTOR_ACTUALIZADO`

## `TUTOR_ACTUALIZADO` (`TutorActualizado`)

- **Routing key**: `pacientes.tutor.actualizado` en el exchange `veterinaria.events`
- **Publica**: `M1-003` Gestionar tutores, `M1-004` Gestionar mascotas (outbox)
- **Cuándo**: Cambian los datos de contacto o la autorización de recordatorios de un tutor (M1-003), o una mascota pasa a otro tutor (M1-004).
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M2-018` | Agenda y Hospitalización | `agenda.tutor-actualizado` | Actualizar contacto del tutor |

### Campos de `datos`

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| motivo | enum | Sí | `DATOS_DE_CONTACTO` (M1-003) o `CAMBIO_DE_TUTOR` (M1-004) |
| mascotaId | uuid | No | Solo con `CAMBIO_DE_TUTOR`: la mascota que ahora es de este tutor |
| tutor.tutorId | uuid | Sí |  |
| tutor.nombre | string | Sí | Nombre o razón social |
| tutor.tipoDocumento | enum | Sí |  |
| tutor.numeroDocumento | string | Sí |  |
| tutor.email | string | No |  |
| tutor.telefono | string | No |  |
| tutor.aceptaRecordatorios | boolean | Sí | Autorización vigente (M1 es su dueño) |
| actualizadoEn | datetime | Sí | M2 descarta un evento más viejo que el último aplicado |

### Ejemplo (sobre completo)

```json
{
  "eventoId": "b7c8d9e0-f1a2-4b3c-8d4e-5f6a7b8c9d0e",
  "tipoEvento": "TUTOR_ACTUALIZADO",
  "version": 1,
  "ocurridoEn": "2026-12-03T10:00:00-05:00",
  "moduloOrigen": "PACIENTES",
  "clinicaId": "0b8f0d7e-5a8e-4c2b-9b1d-2f6a4e1c3b55",
  "zonaHoraria": "America/Bogota",
  "correlacionId": "4e5f6a7b-8c9d-4e0f-9a1b-2c3d4e5f6a7b",
  "datos": {
    "motivo": "DATOS_DE_CONTACTO",
    "mascotaId": null,
    "tutor": {
      "tutorId": "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e",
      "nombre": "Ana Pérez",
      "tipoDocumento": "CC",
      "numeroDocumento": "1082345678",
      "email": "ana.perez@example.com",
      "telefono": "3001234567",
      "aceptaRecordatorios": false
    },
    "actualizadoEn": "2026-12-03T10:00:00-05:00"
  }
}
```
