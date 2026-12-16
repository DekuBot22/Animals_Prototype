<!-- Feature M3-009 -->
# Implementation Plan: Consultar paciente y tutor (M1)

**Date**: 2026-11-26  
**Spec**: [consultar_paciente_y_tutor_m1.md](../1-functional/consultar_paciente_y_tutor_m1.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `facturas` · **Feature**: `M3-009` · **Tipo**: Cliente REST: consulta que este módulo hace a otro módulo · **Fase global**: 2  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

Consulta que hace M3 a M1 (S-M1-01) para traer los datos vigentes del tutor (documento, dirección, ciudad y correo) en el momento de facturar a su nombre.

- Expone 1 endpoint(s) REST propios con guard de rol.
- Consulta `S-M1-01` con un cliente HTTP con timeout de 500 ms y circuit breaker (`opossum`).

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-001** — El sistema DEBE consultar a M1 (S-M1-01) los datos del tutor en nombre del usuario, con espera limitada y protección ante caídas repetidas. — *técnico*: `GET /api/tutores/{tutorId}` reenviando el token, `X-Modulo-Cliente: FACTURACION` y `X-Correlacion-Id`, con timeout y circuit breaker

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `@nestjs/axios`, `opossum`  
**Storage**: PostgreSQL 16, base `facturacion`; no crea tablas  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: M1 es el dueño de los datos del tutor; la factura guarda una copia al emitirse.  
**Scale/Scope**: 1 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/009-consultar-paciente-y-tutor-m1/
├── 1-functional/consultar_paciente_y_tutor_m1.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── S-M1-01-consultar-paciente-y-tutor.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-009-consultar-paciente-y-tutor-m1.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── facturas/
│   │       └── datos-adquiriente.ts
│   ├── errors/
│   │   └── tutor-no-encontrado.error.ts
│   └── ports/
│       ├── in/
│       │   └── facturas/
│       │       └── consultar-paciente-y-tutor-m1.use-case.ts
│       └── out/
│           └── pacientes.port.ts
├── application/
│   └── services/
│       └── facturas/
│           └── consultar-paciente-y-tutor-m1.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── facturas/
    │   │           └── consultar-paciente-y-tutor-m1.controller.ts
    │   └── out/
    │       └── http/
    │           └── pacientes-http.client.ts
    └── config/
        └── facturas.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── facturas/
│       └── consultar-paciente-y-tutor-m1.service.spec.ts
└── contract/
    └── s-m1-01.client.contract.spec.ts
```

**Structure Decision**: Cliente de otro módulo: puerto de salida en `domain/ports/out` y adaptador HTTP en `infrastructure/adapters/out/http`; el resto del módulo usa solo el puerto. Todo archivo nuevo empieza con `// Feature M3-009`.

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/pacientes/tutores/{tutorId}` | CAJERO, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/pacientes/tutores/{tutorId}` — Datos vigentes del tutor en M1

**Roles**: `CAJERO`, `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 con los campos de S-M1-01

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `TUTOR_NO_ENCONTRADO` | El tutor no existe en la clínica. |
| 424 | `PACIENTES_NO_DISPONIBLE` | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |

## Integración REST saliente

### `S-M1-01` Consultar paciente y tutor (`M1-006`)

- Base: `PACIENTES_BASE_URL`; timeout `PACIENTES_TIMEOUT_MS` (500 ms); circuit breaker de 5 fallos y 30 s.
- Cabeceras: `Authorization` (token del usuario), `X-Modulo-Cliente: FACTURACION`, `X-Correlacion-Id`.
- Endpoints: `GET /api/pacientes`, `GET /api/pacientes/{mascotaId}`, `GET /api/tutores/{tutorId}`.

| Respuesta del proveedor | Qué hace este módulo |
|---|---|
| 200 con cuerpo válido (importes como texto) | Usa los datos |
| 404 con `ErrorApi` estructurado | Error de negocio con el mismo código (no cuenta para el circuito) |
| Timeout, 5xx, error de red, cuerpo malformado u otro 4xx | `424 PACIENTES_NO_DISPONIBLE`; nunca un valor supuesto |
| Circuito abierto | `424 PACIENTES_NO_DISPONIBLE` sin llamar |

Contrato: [contracts/S-M1-01-consultar-paciente-y-tutor.md](contracts/S-M1-01-consultar-paciente-y-tutor.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `PACIENTES_NO_DISPONIBLE` | 424 | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |
| `TUTOR_NO_ENCONTRADO` | 404 | El tutor no existe en la clínica. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M3-009-consultar-paciente-y-tutor-m1` desde `develop` — a cargo de Jorge.
- [x] T002 Registrar en `src/infrastructure/config/facturas.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T003 Agregar `PACIENTES_BASE_URL` y `PACIENTES_TIMEOUT_MS` a `.env.example` y a la validación de configuración

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/facturas/`: `DatosAdquiriente` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `TUTOR_NO_ENCONTRADO` → 404
- [x] T006 Puerto de entrada `ConsultarPacienteYTutorM1UseCase` y puertos de salida
- [x] T007 Puerto y adaptador HTTP para `S-M1-01` con la tabla de traducción de [Integración REST saliente](#integración-rest-saliente)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La factura usa los datos vigentes del tutor (Prioridad: P1)

**Goal**: Como cajero, quiero que la factura tome los datos actuales del tutor, para no facturar con una dirección o un correo viejos.

**Independent Test**: Se puede facturar con un stub de M1 y ver sus datos en la factura.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Datos»: dado M1 responde el tutor con correo y dirección, cuando se factura a nombre del tutor, entonces la factura copia esos datos (`test/contract/s-m1-01.client.contract.spec.ts`) — la copia en la factura y la ausencia de emisión se verifican con M3-010: «M3-009 T008: el adquiriente es el tutor y copia los datos vigentes de M1» en `test/unit/facturas/facturar-cuenta.service.spec.ts` y en `test/e2e/facturar-cuenta.e2e-spec.ts`.
- [x] T009 [P] [US1] Prueba «No existe»: dado M1 responde `404 TUTOR_NO_ENCONTRADO`, cuando se factura, entonces se rechaza con `TUTOR_NO_ENCONTRADO` (`test/contract/s-m1-01.client.contract.spec.ts`)
- [x] T010 [P] [US1] Prueba «M1 caído»: dado M1 no responde, cuando se factura, entonces responde `424 PACIENTES_NO_DISPONIBLE` y no se emite nada (`test/contract/s-m1-01.client.contract.spec.ts`) — la copia en la factura y la ausencia de emisión se verifican con M3-010: «M3-009 T010: con M1 caído sale 424…» en `test/unit/facturas/facturar-cuenta.service.spec.ts` y en `test/e2e/facturar-cuenta.e2e-spec.ts`.
- [x] T011 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/facturas/consultar-paciente-y-tutor-m1.service.spec.ts`)
- [x] T012 [P] [US1] Prueba de contrato del cliente de `S-M1-01` contra un stub con 200, 404, 5xx, timeout y cuerpo malformado (`test/contract/s-m1-01.client.contract.spec.ts`)

### Implementation for User Story 1

- [x] T013 [US1] `GET /api/pacientes/tutores/{tutorId}` (Datos vigentes del tutor en M1): controller con `@Roles(CAJERO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `TUTOR_NO_ENCONTRADO`, `PACIENTES_NO_DISPONIBLE`
- [x] T014 [US1] Puerto `PacientesPort.obtenerTutor()` y adaptador HTTP; prueba de contrato con los ejemplos de S-M1-01

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T015 Cubrir con prueba y código: No se usan datos supuestos si M1 no responde; el cajero reintenta.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T016 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T017 Verificar NFR-001 — Resiliencia: si M1 no responde, el cajero no queda esperando. — *técnico*: timeout de 500 ms y circuit breaker
- [x] T018 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T019 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-009-consultar-paciente-y-tutor-m1.md` con `docs/test-case-template.md`
- [x] T020 Revisar la marca `// Feature M3-009` en todos los archivos y que `npm test` y `npm run lint` pasen

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Integración con otros módulos

- `S-M1-01` lo expone `M1-006` Consultar paciente y tutor (repo `modulo-1-pacientes`); mientras no exista, se prueba con un stub del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.

**Decisión de diseño (por confirmar con el equipo)**

1. Se usa el 200 válido. Solo el 404 con ErrorApi estructurado y código `TUTOR_NO_ENCONTRADO` es un 404 de negocio que no cuenta para el circuito. Un 404 distinto, otro 4xx (incluidos 401 y 403), 5xx, red, cuerpo malformado o timeout de 500 ms produce 424 `PACIENTES_NO_DISPONIBLE`. Con circuito abierto se devuelve el mismo error sin llamar.
2. Se exigen los campos del contrato, sus tipos, el UUID y el tipo de documento válido. Se descartan los campos adicionales. No se suple ningún dato.
3. Cinco fallos consecutivos abren el circuito y a los 30 s pasa una prueba. Se verifica con reloj simulado.
4. Un id de ruta que no sea UUID devuelve el 404 de negocio sin llamar a M1.
5. `GET /api/pacientes/tutores/{tutorId}` consulta `GET /api/tutores/{tutorId}` sin `X-Sede-Id`. Devuelve `tutorId`, `tipoDocumento`, `numeroDocumento`, `nombre`, `email`, `telefono`, `direccion`, `ciudad` y `aceptaRecordatorios`. El mensaje del 404 es «El tutor no existe en la clínica.».
6. `PacientesPort.obtenerTutor(tutorId)` devuelve `DatosAdquiriente` para M3-010.
7. T008 y T010 quedaron abiertas hasta M3-010, que las cierra con sus pruebas del caso de uso y del endpoint (15-dic-2026). Se prueban cliente, caso de uso y endpoint; la copia al emitir y la ausencia de emisión ante un fallo se verifican en M3-010.
8. `FacturasModule` registra y exporta el puerto para M3-010. Se importa de forma aditiva en `AppModule` solo en M3.
9. La consulta usa el transporte Axios de M3-007 (`consulta-externa.ts`), sin redirecciones. Exige un 200 exacto y un ErrorApi completo antes de aceptar un 404 como de negocio; `ClienteHttpBase` no cambia. Un 404 con otro código o sin ErrorApi cuenta como fallo para el circuito.
