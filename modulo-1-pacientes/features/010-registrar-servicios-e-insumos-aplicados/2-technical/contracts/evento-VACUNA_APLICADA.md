<!-- Copia generada de docs/contratos-integracion.md (raíz del repositorio) para M1-010. Si difieren, manda ese archivo. -->

# Contrato del evento `VACUNA_APLICADA`

## `VACUNA_APLICADA` (`VacunaAplicada`)

- **Routing key**: `pacientes.vacuna.aplicada` en el exchange `veterinaria.events`
- **Publica**: `M1-010` Registrar servicios e insumos aplicados (outbox)
- **Cuándo**: Al finalizar una atención que incluye la aplicación de una vacuna; se publica un evento por vacuna.
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M2-016` | Agenda y Hospitalización | `agenda.vacuna-aplicada` | Programar aviso de próxima vacuna |

### Campos de `datos`

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| aplicacionId | uuid | Sí | Identidad de la vacuna aplicada (clave de idempotencia) |
| atencionId | uuid | Sí |  |
| sedeId | uuid | Sí |  |
| aplicadaEn | datetime | Sí |  |
| mascota.mascotaId | uuid | Sí |  |
| mascota.nombre | string | Sí | Copia para mostrar |
| mascota.especieCodigo | string | Sí |  |
| tutor.tutorId | uuid | Sí |  |
| tutor.nombre | string | Sí |  |
| tutor.email | string | No | Para el recordatorio |
| tutor.telefono | string | No | Para el recordatorio |
| tutor.aceptaRecordatorios | boolean | Sí | Si es `false`, M2 no programa aviso |
| vacuna.productoId | uuid | Sí | Producto de M4 |
| vacuna.nombre | string | Sí |  |
| vacuna.loteId | uuid | Sí |  |
| vacuna.codigoLote | string | Sí |  |
| vacuna.dosisCodigo | string | Sí | Dosis del esquema de M1 (por ejemplo `RABIA`) |
| vacuna.dosisNombre | string | Sí |  |
| proximaDosisFecha | date | No | Nula si el esquema no prevé otra dosis |

### Ejemplo (sobre completo)

```json
{
  "eventoId": "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a",
  "tipoEvento": "VACUNA_APLICADA",
  "version": 1,
  "ocurridoEn": "2026-12-02T10:15:00-05:00",
  "moduloOrigen": "PACIENTES",
  "clinicaId": "0b8f0d7e-5a8e-4c2b-9b1d-2f6a4e1c3b55",
  "zonaHoraria": "America/Bogota",
  "correlacionId": "f1e2d3c4-b5a6-4978-8a9b-0c1d2e3f4a5b",
  "datos": {
    "aplicacionId": "3e4f5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b",
    "atencionId": "4f5a6b7c-8d9e-4f0a-9b1c-2d3e4f5a6b7c",
    "sedeId": "5d2c1b0a-9f8e-4d7c-6b5a-4f3e2d1c0b9a",
    "aplicadaEn": "2026-12-02T10:10:00-05:00",
    "mascota": {
      "mascotaId": "9a8b7c6d-5e4f-4a3b-2c1d-0e9f8a7b6c5d",
      "nombre": "Luna",
      "especieCodigo": "CANINO"
    },
    "tutor": {
      "tutorId": "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e",
      "nombre": "Ana Pérez",
      "email": "ana@example.com",
      "telefono": "3001234567",
      "aceptaRecordatorios": true
    },
    "vacuna": {
      "productoId": "dd44ee55-ff66-4a77-8b88-c1d2e3f4a5b6",
      "nombre": "Vacuna antirrábica",
      "loteId": "ee55ff66-aa77-4b88-9c99-d2e3f4a5b6c7",
      "codigoLote": "RB2411",
      "dosisCodigo": "RABIA",
      "dosisNombre": "Rabia (refuerzo anual)"
    },
    "proximaDosisFecha": "2027-12-02"
  }
}
```
