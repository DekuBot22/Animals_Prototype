<!-- Copia generada de docs/contratos-integracion.md (raíz del repositorio) para M2-015. Si difieren, manda ese archivo. -->

# Contrato del evento `ALTA_REGISTRADA`

## `ALTA_REGISTRADA` (`AltaRegistrada`)

- **Routing key**: `agenda.alta.registrada` en el exchange `veterinaria.events`
- **Publica**: `M2-015` Registrar alta hospitalaria (outbox)
- **Cuándo**: El veterinario registra el alta de una hospitalización.
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M3-005` | Facturación y Caja | `facturacion.alta-registrada` | Liquidar estancia hospitalaria |

### Campos de `datos`

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| hospitalizacionId | uuid | Sí | Clave de idempotencia |
| sedeId | uuid | Sí |  |
| ingresoEn | datetime | Sí |  |
| altaEn | datetime | Sí |  |
| motivoAlta | enum | Sí | `MEJORIA`, `REMISION`, `VOLUNTARIA`, `FALLECIMIENTO` |
| mascota.mascotaId | uuid | Sí |  |
| mascota.nombre | string | Sí | Copia para mostrar |
| tutor.tutorId | uuid | Sí | Tutor responsable (quien paga) |
| tutor.nombre | string | Sí | Nombre o razón social |
| tutor.tipoDocumento | enum | Sí | `CC`, `CE`, `NIT`, `PASAPORTE`, `PPT` |
| tutor.numeroDocumento | string | Sí |  |
| noches[] | array | Sí | Al menos una; una entrada por noche cobrable |
| noches[].fecha | date | Sí | Fecha local de la clínica |
| noches[].tramoId | uuid | Sí | Tramo (jaula) al que se cobra la noche |
| noches[].jaulaId | uuid | Sí |  |
| noches[].jaulaCodigo | string | Sí |  |
| noches[].area | enum | Sí | `GENERAL`, `AISLAMIENTO`, `UCI` |
| noches[].tarifaNoche | decimal | Sí | Tarifa congelada del tramo |
| noches[].categoriaImpuesto | enum | Sí | `GENERAL`, `REDUCIDA`, `EXENTO`, `EXCLUIDO` |

### Ejemplo (sobre completo)

```json
{
  "eventoId": "9e0f1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b",
  "tipoEvento": "ALTA_REGISTRADA",
  "version": 1,
  "ocurridoEn": "2026-12-04T11:00:00-05:00",
  "moduloOrigen": "AGENDA",
  "clinicaId": "0b8f0d7e-5a8e-4c2b-9b1d-2f6a4e1c3b55",
  "zonaHoraria": "America/Bogota",
  "correlacionId": "1b2c3d4e-5f6a-4b7c-8d8e-9f0a1b2c3d4e",
  "datos": {
    "hospitalizacionId": "0f1a2b3c-4d5e-4f6a-9b7c-8d9e0f1a2b3c",
    "sedeId": "5d2c1b0a-9f8e-4d7c-6b5a-4f3e2d1c0b9a",
    "ingresoEn": "2026-12-02T00:20:00-05:00",
    "altaEn": "2026-12-04T11:00:00-05:00",
    "motivoAlta": "MEJORIA",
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
    "noches": [
      {
        "fecha": "2026-12-02",
        "tramoId": "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
        "jaulaId": "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
        "jaulaCodigo": "G-03",
        "area": "GENERAL",
        "tarifaNoche": "80000.00",
        "categoriaImpuesto": "GENERAL"
      },
      {
        "fecha": "2026-12-03",
        "tramoId": "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
        "jaulaId": "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
        "jaulaCodigo": "G-03",
        "area": "GENERAL",
        "tarifaNoche": "80000.00",
        "categoriaImpuesto": "GENERAL"
      }
    ]
  }
}
```
