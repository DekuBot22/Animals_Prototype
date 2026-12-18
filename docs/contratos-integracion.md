# Contratos de integración entre módulos

**Creado**: 2026-11-26  
**Alcance**: única fuente de verdad de los servicios REST y los eventos entre M0 y M4. Es uno solo para los cinco módulos, en `docs/` de la raíz del repositorio. Un cambio se acuerda entre los equipos y se copia a todos el mismo día; un cambio incompatible publica una `version` nueva en paralelo.

## Índice

| Código | Tipo | Nombre | Dueño | Consumidores |
|---|---|---|---|---|
| `ATENCION_FINALIZADA` | Evento | AtencionFinalizada | M1-009 | M2-010, M3-004, M4-007 |
| `VACUNA_APLICADA` | Evento | VacunaAplicada | M1-010 | M2-016 |
| `RECETA_EMITIDA` | Evento | RecetaEmitida | M1-011 | M4-008 |
| `MASCOTA_INACTIVADA` | Evento | MascotaInactivada | M1-005 | M2-011 |
| `TUTOR_ACTUALIZADO` | Evento | TutorActualizado | M1-003, M1-004 | M2-018 |
| `ALTA_REGISTRADA` | Evento | AltaRegistrada | M2-015 | M3-005 |
| `PRODUCTOS_DISPENSADOS` | Evento | ProductosDispensados | M4-009 | M3-006 |
| `VENTA_MOSTRADOR_REGISTRADA` | Evento | VentaMostradorRegistrada | M3-008 | M4-010 |
| `S-M0-01` | REST | Consultar datos de plataforma | M0-005 | M2-001 |
| `S-M1-01` | REST | Consultar paciente y tutor | M1-006 | M2-003, M3-009 |
| `S-M1-02` | REST | Consultar catálogo de servicios | M1-007 | M2-004 |
| `S-M4-01` | REST | Consultar productos y existencias | M4-006 | M1-008, M3-007 |

## Convenciones comunes

- Sobre estándar `SobreEvento<T>` (plan de plataforma): `eventoId`, `tipoEvento`, `version`, `ocurridoEn`, `moduloOrigen`, `clinicaId`, `zonaHoraria`, `correlacionId`, `datos`.
- Importes y cantidades como texto decimal (`"60000.00"`); fechas `YYYY-MM-DD`; fechas-hora ISO 8601 con offset.
- Topes de las líneas con importe que consume Facturación: el precio, la tarifa y el total de la línea (cantidad por precio) no pasan de `9999999999.99`, lo que cabe en `numeric(12,2)`; la cantidad no pasa de `99999999.99`. M3 rechaza (`RECHAZADO`) el evento que traiga una línea fuera de esos topes. Acordado el 16-dic-2026 (pendiente 16). El total de la línea más el recargo que le aplique M3 (M3-002) tampoco puede pasar de `9999999999.99`; si lo pasa, M3 rechaza el evento igual. El publicador no conoce los recargos, así que una línea dentro de los topes puede quedar fuera con el recargo, aunque solo con importes muy cercanos al tope. Documentado el 17-dic-2026 (pendiente 20).
- Entrega al menos una vez: cada consumidor es idempotente (`evento_procesado` + clave natural).
- REST solo en el sentido M2→M1, M3→M1, M1→M4, M3→M4 y M2→M0, siempre con el token del usuario; ningún consumidor de eventos ni proceso llama por REST.
- Errores con `ErrorApi`; las fallas del proveedor llegan al usuario como `424 <MODULO>_NO_DISPONIBLE`.

## Eventos

### `ATENCION_FINALIZADA` (`AtencionFinalizada`)

- **Routing key**: `pacientes.atencion.finalizada` en el exchange `veterinaria.events`
- **Publica**: `M1-009` Registrar atención clínica (outbox)
- **Cuándo**: El veterinario finaliza una atención (consulta, control, vacunación, urgencia o evolución de un hospitalizado).
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M2-010` | Agenda y Hospitalización | `agenda.atencion-finalizada` | Marcar cita como atendida |
| `M3-004` | Facturación y Caja | `facturacion.atencion-finalizada` | Registrar cargos de la atención |
| `M4-007` | Farmacia e Inventario | `farmacia.atencion-finalizada` | Descontar insumos aplicados |

#### Campos de `datos`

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

#### Ejemplo (sobre completo)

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

### `VACUNA_APLICADA` (`VacunaAplicada`)

- **Routing key**: `pacientes.vacuna.aplicada` en el exchange `veterinaria.events`
- **Publica**: `M1-010` Registrar servicios e insumos aplicados (outbox)
- **Cuándo**: Al finalizar una atención que incluye la aplicación de una vacuna; se publica un evento por vacuna.
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M2-016` | Agenda y Hospitalización | `agenda.vacuna-aplicada` | Programar aviso de próxima vacuna |

#### Campos de `datos`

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

#### Ejemplo (sobre completo)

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

### `RECETA_EMITIDA` (`RecetaEmitida`)

- **Routing key**: `pacientes.receta.emitida` en el exchange `veterinaria.events`
- **Publica**: `M1-011` Emitir receta (outbox)
- **Cuándo**: Al finalizar una atención que tiene receta; la receta queda emitida y no se edita.
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M4-008` | Farmacia e Inventario | `farmacia.receta-emitida` | Registrar receta por dispensar |

#### Campos de `datos`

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

#### Ejemplo (sobre completo)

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

### `MASCOTA_INACTIVADA` (`MascotaInactivada`)

- **Routing key**: `pacientes.mascota.inactivada` en el exchange `veterinaria.events`
- **Publica**: `M1-005` Registrar fallecimiento (outbox)
- **Cuándo**: Se registra el fallecimiento de una mascota.
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M2-011` | Agenda y Hospitalización | `agenda.mascota-inactivada` | Cancelar citas de mascota inactiva |

#### Campos de `datos`

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| mascotaId | uuid | Sí | Clave de idempotencia junto con `motivo` |
| nombre | string | Sí |  |
| motivo | enum | Sí | `FALLECIMIENTO` (otros motivos en versiones futuras) |
| fecha | date | Sí | Fecha del fallecimiento |
| registradaEn | datetime | Sí |  |

#### Ejemplo (sobre completo)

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

### `TUTOR_ACTUALIZADO` (`TutorActualizado`)

- **Routing key**: `pacientes.tutor.actualizado` en el exchange `veterinaria.events`
- **Publica**: `M1-003` Gestionar tutores, `M1-004` Gestionar mascotas (outbox)
- **Cuándo**: Cambian los datos de contacto o la autorización de recordatorios de un tutor (M1-003), o una mascota pasa a otro tutor (M1-004).
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M2-018` | Agenda y Hospitalización | `agenda.tutor-actualizado` | Actualizar contacto del tutor |

#### Campos de `datos`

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

#### Ejemplo (sobre completo)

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

### `ALTA_REGISTRADA` (`AltaRegistrada`)

- **Routing key**: `agenda.alta.registrada` en el exchange `veterinaria.events`
- **Publica**: `M2-015` Registrar alta hospitalaria (outbox)
- **Cuándo**: El veterinario registra el alta de una hospitalización.
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M3-005` | Facturación y Caja | `facturacion.alta-registrada` | Liquidar estancia hospitalaria |

#### Campos de `datos`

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

#### Ejemplo (sobre completo)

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

### `PRODUCTOS_DISPENSADOS` (`ProductosDispensados`)

- **Routing key**: `farmacia.productos.dispensados` en el exchange `veterinaria.events`
- **Publica**: `M4-009` Dispensar receta (outbox)
- **Cuándo**: El auxiliar de farmacia entrega productos de una receta.
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M3-006` | Facturación y Caja | `facturacion.productos-dispensados` | Registrar cargos de dispensación |

#### Campos de `datos`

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

#### Ejemplo (sobre completo)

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

### `VENTA_MOSTRADOR_REGISTRADA` (`VentaMostradorRegistrada`)

- **Routing key**: `facturacion.venta-mostrador.registrada` en el exchange `veterinaria.events`
- **Publica**: `M3-008` Registrar venta de mostrador (outbox)
- **Cuándo**: El cajero registra una venta de mostrador (productos sin receta).
- **Consumidores**:

| Feature | Módulo | Cola | Qué hace |
|---|---|---|---|
| `M4-010` | Farmacia e Inventario | `farmacia.venta-mostrador-registrada` | Descontar productos vendidos |

#### Campos de `datos`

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

#### Ejemplo (sobre completo)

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

## Servicios REST

### `S-M0-01` Consultar datos de plataforma

- **Expone**: `M0-005` Consultar datos de plataforma (servicio `plataforma`, `PLATAFORMA_BASE_URL`)
- **Consumen**: `M2-001` Gestionar horarios de veterinarios; además, las pantallas de las apps de M1 a M4 (nombre de la clínica y lista de sedes)
- **Cabeceras**: `Authorization: Bearer <token del usuario>`, `X-Modulo-Cliente`, `X-Correlacion-Id`

#### `GET /api/usuarios`

- **Roles**: `ADMIN_CLINICA`
- **Parámetros**: `rol` (obligatorio, por ejemplo `VETERINARIO`), `sedeId` (opcional), `activo` (por defecto `true`)

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| items[].usuarioId | uuid |
| items[].nombre | string |
| items[].email | string |
| items[].roles[] | enum |
| items[].sedes[] | uuid |
| items[].tarjetaProfesional | string\|null |
| items[].activo | boolean |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

#### `GET /api/sedes`

- **Roles**: `CUALQUIER_ROL`
- **Parámetros**: `activa` (opcional)

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| items[].sedeId | uuid |
| items[].nombre | string |
| items[].ciudad | string |
| items[].direccion | string |
| items[].telefono | string\|null |
| items[].activa | boolean |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |

#### `GET /api/clinica`

- **Roles**: `CUALQUIER_ROL`
- **Parámetros**: —

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| clinicaId | uuid |
| nombreComercial | string |
| razonSocial | string |
| nit | string |
| zonaHoraria | string IANA |
| plan | enum `BASICO` \| `PRO` |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |

#### Traducción en el cliente

| Respuesta del proveedor | El consumidor |
|---|---|
| 200 con cuerpo válido | Usa los datos |
| 404 con `ErrorApi` | Error de negocio con el mismo código |
| Timeout (500 ms), 5xx, error de red, cuerpo malformado u otro 4xx | `424 PLATAFORMA_NO_DISPONIBLE` |

### `S-M1-01` Consultar paciente y tutor

- **Expone**: `M1-006` Consultar paciente y tutor (servicio `pacientes`, `PACIENTES_BASE_URL`)
- **Consumen**: `M2-003` Consultar paciente y tutor (M1), `M3-009` Consultar paciente y tutor (M1); además, las pantallas de la app de M1
- **Cabeceras**: `Authorization: Bearer <token del usuario>`, `X-Modulo-Cliente`, `X-Correlacion-Id`

#### `GET /api/pacientes`

- **Roles**: `RECEPCIONISTA`, `VETERINARIO`, `CAJERO`, `ADMIN_CLINICA`
- **Parámetros**: `q` (mín. 2 caracteres: nombre de mascota, nombre o documento del tutor, microchip o número de historia), `pagina`, `tamanoPagina`

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| items[].mascotaId | uuid |
| items[].numeroHistoria | string |
| items[].nombre | string |
| items[].especie.codigo | string |
| items[].especie.nombre | string |
| items[].raza | string\|null |
| items[].tamano | enum |
| items[].estado | enum `ACTIVA` \| `FALLECIDA` |
| items[].tutor.tutorId | uuid |
| items[].tutor.nombre | string |
| items[].tutor.tipoDocumento | enum |
| items[].tutor.numeroDocumento | string |
| items[].tutor.telefono | string\|null |
| pagina, tamanoPagina, total | int |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

#### `GET /api/pacientes/{mascotaId}`

- **Roles**: `RECEPCIONISTA`, `VETERINARIO`, `CAJERO`, `ADMIN_CLINICA`
- **Parámetros**: —

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| mascota.mascotaId | uuid |
| mascota.numeroHistoria | string |
| mascota.nombre | string |
| mascota.especie | {codigo, nombre} |
| mascota.raza | string\|null |
| mascota.sexo | enum |
| mascota.fechaNacimiento | date\|null |
| mascota.tamano | enum |
| mascota.pesoKg | decimal\|null |
| mascota.esterilizado | boolean |
| mascota.estado | enum |
| mascota.alertas[] | {tipo: ALERGIA\|CONDICION_CRONICA\|COMPORTAMIENTO, texto} |
| tutor.tutorId | uuid |
| tutor.nombre | string |
| tutor.tipoDocumento | enum |
| tutor.numeroDocumento | string |
| tutor.telefono | string\|null |
| tutor.email | string\|null |
| tutor.aceptaRecordatorios | boolean |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `MASCOTA_NO_ENCONTRADA` | La mascota no existe en la clínica. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

#### `GET /api/tutores/{tutorId}`

- **Roles**: `RECEPCIONISTA`, `VETERINARIO`, `CAJERO`, `ADMIN_CLINICA`
- **Parámetros**: —

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| tutorId | uuid |
| tipoDocumento | enum |
| numeroDocumento | string |
| nombre | string |
| email | string\|null |
| telefono | string\|null |
| direccion | string\|null |
| ciudad | string\|null |
| aceptaRecordatorios | boolean |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `TUTOR_NO_ENCONTRADO` | El tutor no existe en la clínica. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

#### Traducción en el cliente

| Respuesta del proveedor | El consumidor |
|---|---|
| 200 con cuerpo válido | Usa los datos |
| 404 con `ErrorApi` | Error de negocio con el mismo código |
| Timeout (500 ms), 5xx, error de red, cuerpo malformado u otro 4xx | `424 PACIENTES_NO_DISPONIBLE` |

### `S-M1-02` Consultar catálogo de servicios

- **Expone**: `M1-007` Consultar catálogo de servicios (servicio `pacientes`, `PACIENTES_BASE_URL`)
- **Consumen**: `M2-004` Consultar catálogo de servicios (M1); además, las pantallas de la app de M1
- **Cabeceras**: `Authorization: Bearer <token del usuario>`, `X-Modulo-Cliente`, `X-Correlacion-Id`

#### `GET /api/servicios`

- **Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA`
- **Parámetros**: `agendable` (opcional), `categoria` (opcional), `q` (opcional); solo servicios activos

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| items[].servicioId | uuid |
| items[].codigo | string |
| items[].nombre | string |
| items[].categoria | enum |
| items[].duracionMin | int |
| items[].agendable | boolean |
| items[].requiereConsentimiento | boolean |
| items[].precioBase | decimal |
| items[].preciosPorTamano | {PEQUENO?, MEDIANO?, GRANDE?, GIGANTE?} |
| items[].categoriaImpuesto | enum |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

#### `GET /api/servicios/{servicioId}`

- **Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA`
- **Parámetros**: —

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| (mismos campos de un item) |  |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `SERVICIO_NO_ENCONTRADO` | El servicio no existe o está archivado. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

#### Traducción en el cliente

| Respuesta del proveedor | El consumidor |
|---|---|
| 200 con cuerpo válido | Usa los datos |
| 404 con `ErrorApi` | Error de negocio con el mismo código |
| Timeout (500 ms), 5xx, error de red, cuerpo malformado u otro 4xx | `424 PACIENTES_NO_DISPONIBLE` |

### `S-M4-01` Consultar productos y existencias

- **Expone**: `M4-006` Consultar productos y existencias (servicio `farmacia`, `FARMACIA_BASE_URL`)
- **Consumen**: `M1-008` Consultar productos y existencias (M4), `M3-007` Consultar productos y existencias (M4); además, las pantallas de la app de M4
- **Cabeceras**: `Authorization: Bearer <token del usuario>`, `X-Modulo-Cliente`, `X-Correlacion-Id`, `X-Sede-Id`

#### `GET /api/productos`

- **Roles**: `VETERINARIO`, `CAJERO`, `AUX_FARMACIA`, `ADMIN_CLINICA`
- **Parámetros**: `q` (máximo 100 caracteres; si pasa, 400 `DATOS_INVALIDOS`), `categoria`, `soloConExistencia` (por defecto `false`), `pagina`, `tamanoPagina`; sede en `X-Sede-Id`

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| items[].productoId | uuid |
| items[].codigo | string |
| items[].nombre | string |
| items[].presentacion | string |
| items[].categoria | enum `MEDICAMENTO` \| `VACUNA` \| `INSUMO` \| `ALIMENTO` \| `ACCESORIO` |
| items[].unidad | string |
| items[].requiereReceta | boolean |
| items[].facturableEnAtencion | boolean |
| items[].manejaLote | boolean |
| items[].precioBase | decimal |
| items[].categoriaImpuesto | enum |
| items[].existenciaSede | decimal (puede ser negativa) |
| items[].lotes[] | {loteId, codigoLote, fechaVencimiento, cantidadDisponible} de la sede en orden FEFO, con loteId uuid, codigoLote string, fechaVencimiento fecha `AAAA-MM-DD` (nunca null) y cantidadDisponible decimal; nunca incluye lotes vencidos ni el lote técnico «sin lote»; incluye lotes con cantidad 0 o negativa al final, para registrar un hecho físico con advertencia; vacío si `manejaLote = false` |

La respuesta es `{ items, pagina, tamanoPagina, total }`.

> **Decisión de diseño (por confirmar con el equipo)**: `lotes[]` nunca incluye el lote técnico «sin lote» (`SIN-LOTE`); para un producto con `manejaLote = false` viene vacío, y quien registra el uso de ese producto (M1 al finalizar la atención, M4 al dispensar) envía `loteId` y `codigoLote` en `null` (ver `ATENCION_FINALIZADA` y `PRODUCTOS_DISPENSADOS`). `lotes[].fechaVencimiento` es una fecha `AAAA-MM-DD`, nunca `null`.

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |
| 403 | `SEDE_NO_PERMITIDA` | No tiene acceso a la sede seleccionada. |

#### `GET /api/productos/{productoId}`

- **Roles**: `VETERINARIO`, `CAJERO`, `AUX_FARMACIA`, `ADMIN_CLINICA`
- **Parámetros**: Sede en `X-Sede-Id`

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| (mismos campos de un item) |  |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en la clínica o está archivado. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |
| 403 | `SEDE_NO_PERMITIDA` | No tiene acceso a la sede seleccionada. |

#### Traducción en el cliente

| Respuesta del proveedor | El consumidor |
|---|---|
| 200 con cuerpo válido | Usa los datos |
| 404 con `ErrorApi` | Error de negocio con el mismo código |
| Timeout (500 ms), 5xx, error de red, cuerpo malformado u otro 4xx | `424 FARMACIA_NO_DISPONIBLE` |
