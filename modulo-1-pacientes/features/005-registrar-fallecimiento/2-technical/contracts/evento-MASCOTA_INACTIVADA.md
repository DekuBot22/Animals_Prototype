<!-- Copia generada de docs/contratos-integracion.md (raíz del repositorio) para M1-005. Si difieren, manda ese archivo. -->

# Contrato del evento `MASCOTA_INACTIVADA`

## `MASCOTA_INACTIVADA` (`MascotaInactivada`)

- **Routing key**: `pacientes.mascota.inactivada` en el exchange `veterinaria.events`
- **Publica**: `M1-005` Registrar fallecimiento (outbox)
- **Cuándo**: Se registra el fallecimiento de una mascota.
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M2-011` | Agenda y Hospitalización | `agenda.mascota-inactivada` | Cancelar citas de mascota inactiva |

### Campos de `datos`

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| mascotaId | uuid | Sí | Clave de idempotencia junto con `motivo` |
| nombre | string | Sí |  |
| motivo | enum | Sí | `FALLECIMIENTO` (otros motivos en versiones futuras) |
| fecha | date | Sí | Fecha del fallecimiento |
| registradaEn | datetime | Sí |  |

### Ejemplo (sobre completo)

```json
{
  "eventoId": "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f1a",
  "tipoEvento": "MASCOTA_INACTIVADA",
  "version": 1,
  "ocurridoEn": "2026-12-05T09:00:00-05:00",
  "moduloOrigen": "PACIENTES",
  "clinicaId": "0b8f0d7e-5a8e-4c2b-9b1d-2f6a4e1c3b55",
  "zonaHoraria": "America/Bogota",
  "correlacionId": "0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d",
  "datos": {
    "mascotaId": "9a8b7c6d-5e4f-4a3b-2c1d-0e9f8a7b6c5d",
    "nombre": "Luna",
    "motivo": "FALLECIMIENTO",
    "fecha": "2026-12-04",
    "registradaEn": "2026-12-05T09:00:00-05:00"
  }
}
```
