<!-- Feature M2-015 -->
# Implementation Plan: Registrar alta hospitalaria

**Date**: 2026-11-26  
**Spec**: [registrar_alta_hospitalaria.md](../1-functional/registrar_alta_hospitalaria.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `hospitalizacion` · **Feature**: `M2-015` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 3  
**Depende de**: [M2-014 Trasladar de jaula](../../014-trasladar-de-jaula/1-functional/trasladar_de_jaula.md)  

## Summary

El veterinario registra el alta: se calculan las noches por fecha local de la clínica, cada una con la tarifa congelada del tramo donde durmió el paciente, se libera la jaula y se publica `ALTA_REGISTRADA` para que M3 liquide la estancia.

- Expone 2 endpoint(s) REST propios con guard de rol y de sede.
- Publica `ALTA_REGISTRADA` por outbox en la misma transacción del cambio.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-004** — El sistema DEBE avisar a M3 del alta, con las noches y el tutor copiado al ingresar, solo si el alta quedó guardada. — *técnico*: publicar `ALTA_REGISTRADA` en la misma transacción (outbox)

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `agenda`; no crea tablas; usa `hospitalizacion`, `tramo_hospitalizacion`, `outbox_evento`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5172)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: M2 entrega el precio base de la estancia; M3 suma impuestos y factura.  
**Scale/Scope**: 2 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 1 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/015-registrar-alta-hospitalaria/
├── 1-functional/registrar_alta_hospitalaria.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-ALTA_REGISTRADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-015-registrar-alta-hospitalaria.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── hospitalizacion/
│   │       ├── alta.ts
│   │       └── noche-cobrable.ts
│   └── ports/
│       └── in/
│           └── hospitalizacion/
│               └── registrar-alta-hospitalaria.use-case.ts
├── application/
│   └── services/
│       └── hospitalizacion/
│           └── registrar-alta-hospitalaria.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── hospitalizacion/
    │   │           └── registrar-alta-hospitalaria.controller.ts
    │   └── out/
    │       └── messaging/   # usa el OutboxRepository y el relevo de la base
    └── config/
        └── hospitalizacion.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── hospitalizacion/
│       └── registrar-alta-hospitalaria.service.spec.ts
├── e2e/
│   └── registrar-alta-hospitalaria.e2e-spec.ts
└── contract/
    └── alta-registrada.publicacion.contract-spec.ts

frontend/
└── src/
    └── pages/
        └── hospitalizacion/
            └── RegistrarAltaHospitalariaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M2-015`.

## Modelo de datos

**Tablas que usa sin crearlas**: `hospitalizacion` (de M2-012), `tramo_hospitalizacion` (de M2-012), `outbox_evento` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/hospitalizaciones/{hospitalizacionId}/liquidacion-previa` | VETERINARIO, ADMIN_CLINICA | No |
| `POST /api/hospitalizaciones/{hospitalizacionId}/alta` | VETERINARIO | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/hospitalizaciones/{hospitalizacionId}/liquidacion-previa` — Noches y tarifas si el alta fuera ahora

**Roles**: `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 200 `{ noches: [ { fecha, jaulaCodigo, area, tarifaNoche } ], totalBase }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `HOSPITALIZACION_NO_ENCONTRADA` | La hospitalización no existe en la clínica. |
| 409 | `HOSPITALIZACION_CERRADA` | La hospitalización ya tiene alta. |

### `POST /api/hospitalizaciones/{hospitalizacionId}/alta` — Registra el alta

**Roles**: `VETERINARIO` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| motivoAlta | enum | Sí |  |
| indicaciones | string | No | Hasta 2000 |
| version | int | Sí |  |

**Respuesta**: 200 `{ altaEn, noches }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `HOSPITALIZACION_NO_ENCONTRADA` | La hospitalización no existe en la clínica. |
| 409 | `HOSPITALIZACION_CERRADA` | La hospitalización ya tiene alta. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Mensajería

- **Publica** `ALTA_REGISTRADA` con routing key `agenda.alta.registrada` en `veterinaria.events`, escrito en `outbox_evento` dentro de la transacción; lo consumen `M3-005` (`facturacion.alta-registrada`). Esquema y ejemplo: [contracts/evento-ALTA_REGISTRADA.md](contracts/evento-ALTA_REGISTRADA.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `HOSPITALIZACION_CERRADA` | 409 | La hospitalización ya tiene alta. |
| `HOSPITALIZACION_NO_ENCONTRADA` | 404 | La hospitalización no existe en la clínica. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-015-registrar-alta-hospitalaria` desde `develop`. A cargo de Jorge.
- [x] T002 Registrar en `src/infrastructure/config/hospitalizacion.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T003 Registrar `ALTA_REGISTRADA` (routing `agenda.alta.registrada`) en el catálogo de eventos del relevo del outbox

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/hospitalizacion/`: `Alta`, `NocheCobrable` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Reutiliza los errores de dominio `HOSPITALIZACION_NO_ENCONTRADA` (M2-013), `HOSPITALIZACION_CERRADA` (M2-014); no crea errores nuevos
- [x] T006 Puerto de entrada `RegistrarAltaHospitalariaUseCase` y puertos de salida
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas
- [x] T008 Mapeador `SobreEvento<AltaRegistradaDatos>` con los campos del contrato (importes como texto, fechas con offset, `zonaHoraria` del token) y escritura en `outbox_evento`

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El veterinario da de alta y la estancia se cobra (Prioridad: P1)

**Goal**: Como veterinario, quiero registrar el alta, para liberar la jaula y que caja cobre la estancia.

**Independent Test**: Se puede dar de alta y comprobar que M3 recibe `ALTA_REGISTRADA` con sus noches. — *técnico*: verlo en la cola de M3

### Tests for User Story 1

- [x] T009 [P] [US1] Prueba «Alta»: dado ingreso el 2 de diciembre a las 00:20, cuando se da de alta el 4 a las 11:00, entonces se cobran las noches del 2 y del 3, la jaula queda libre y se publica `ALTA_REGISTRADA` (`test/e2e/registrar-alta-hospitalaria.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Con traslado»: dado noche del 2 en G-03 (80.000) y traslado a UCI-01 (150.000) el 3 a las 10:00, cuando se da de alta el 4, entonces la noche del 2 vale 80.000 y la del 3 vale 150.000 (`test/e2e/registrar-alta-hospitalaria.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Mismo día»: dado ingreso y alta el mismo día, cuando se da de alta, entonces se cobra una noche (`test/e2e/registrar-alta-hospitalaria.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Cerrada»: dada una estancia con alta, cuando se intenta dar de alta otra vez, entonces se rechaza con `HOSPITALIZACION_CERRADA` (`test/e2e/registrar-alta-hospitalaria.e2e-spec.ts`)
- [x] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/hospitalizacion/registrar-alta-hospitalaria.service.spec.ts`)
- [x] T014 [P] [US1] Prueba de contrato: el sobre de `ALTA_REGISTRADA` escrito en el outbox coincide con el esquema y el ejemplo del contrato (`test/contract/alta-registrada.publicacion.contract-spec.ts`)

### Implementation for User Story 1

- [x] T015 [US1] `POST /api/hospitalizaciones/{hospitalizacionId}/alta` (Registra el alta): controller con `@Roles(VETERINARIO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `HOSPITALIZACION_NO_ENCONTRADA`, `HOSPITALIZACION_CERRADA`, `VERSION_EN_CONFLICTO`
- [x] T016 [US1] Servicio de dominio puro `CalculadoraNoches` (fechas locales, tramos, mismo día) con pruebas de borde: medianoche, traslado el mismo día, zona horaria distinta a la del servidor
- [x] T017 [US1] Pantalla «Alta hospitalaria» (`/hospitalizacion/:id/alta`) en `frontend/src/pages/hospitalizacion/RegistrarAltaHospitalariaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica. El orquestador verificó fuera del sandbox el build de Vite y Vitest: 175 de 175 en 19 archivos, con la guarda de ruta probada con una ruptura.

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El veterinario revisa la liquidación antes del alta (Prioridad: P2)

**Goal**: Como veterinario, quiero ver las noches y tarifas antes de confirmar, para avisar al tutor.

**Independent Test**: Se puede consultar la vista previa y compararla con el evento al dar de alta.

### Tests for User Story 2

- [x] T018 [P] [US2] Prueba «Vista previa»: dada una estancia de 3 noches, cuando se pide la liquidación previa, entonces se ven las 3 noches con su jaula y tarifa, sin impuestos (los calcula M3) (`test/e2e/registrar-alta-hospitalaria.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T019 [US2] `GET /api/hospitalizaciones/{hospitalizacionId}/liquidacion-previa` (Noches y tarifas si el alta fuera ahora): controller con `@Roles(VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `HOSPITALIZACION_NO_ENCONTRADA`, `HOSPITALIZACION_CERRADA`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T020 Cubrir con prueba y código: Las noches son cada fecha local desde la del ingreso hasta la anterior a la del alta; si ingreso y alta son el mismo día se cobra una noche.
- [x] T021 Cubrir con prueba y código: La tarifa de cada noche es la del tramo vigente al final de esa fecha (último milisegundo de esa fecha, hora local de la clínica); en el caso del mismo día, la del tramo vigente al alta.
- [x] T022 Cubrir con prueba y código: Los medicamentos y procedimientos se cobran por las evoluciones (`ATENCION_FINALIZADA` con `hospitalizacionId`), no por el alta.
- [x] T023 Cubrir con prueba y código: El alta no se deshace.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T024 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T025 Verificar NFR-001 — Confiabilidad: el aviso a M3 sale si y solo si el alta quedó guardada. — *técnico*: outbox
- [x] T026 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [x] T027 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-015-registrar-alta-hospitalaria.md` con `docs/test-case-template.md`
- [x] T028 Revisar la marca `// Feature M2-015` en todos los archivos y que `npm test` y `npm run lint` pasen

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.
- **User Story 2 (P2)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M2-014 Trasladar de jaula](../../014-trasladar-de-jaula/1-functional/trasladar_de_jaula.md).
- `hospitalizacion` la crea [M2-012 Registrar ingreso a hospitalización](../../012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md) (dependencia indirecta).
- `tramo_hospitalizacion` la crea [M2-012 Registrar ingreso a hospitalización](../../012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md) (dependencia indirecta).

### Integración con otros módulos

- Para probar `ALTA_REGISTRADA` de punta a punta hacen falta sus consumidores: `M3-005` Liquidar estancia hospitalaria (repo `modulo-3-facturacion`).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- **Decisión de diseño (por confirmar con el equipo).** `CalculadoraNoches` recibe tramos, ingreso, alta y zona del token. Cobra cada fecha local desde el ingreso hasta el día anterior al alta. El corte de la noche D es el último milisegundo de la fecha local D (`D T23:59:59.999` con el desplazamiento de la zona vigente al final de ese día), el «final de esa fecha» de la especificación con la precisión de milisegundos del sistema. Selecciona el tramo con `desde <= corte < hasta` y trata el `hasta` abierto como límite infinito. Con ese corte, el tramo inicial siempre cubre la primera noche, incluso con un ingreso a las 23:59:59.999. Un traslado en cualquier instante de la fecha D, incluidos 23:59:59.000 y 23:59:59.999, cobra la noche D en la jaula nueva. Un traslado a las 00:00:00.000 del día siguiente la cobra en la jaula anterior. Si faltara un tramo por datos corruptos, el cálculo lanza `VersionEnConflictoError` y el alta y la vista previa responden 409 `VERSION_EN_CONFLICTO`, nunca 422. Para ingreso y alta en la misma fecha cobra una noche del tramo abierto. Usa los datos congelados del tramo para jaula, código, área, tarifa y categoría. Se probaron los ingresos a las 00:20, 23:59 y 23:59:59.000, .500 y .999, los traslados a las 23:59:59.000, .500, .999, 00:00:00 y 00:00:01, el traslado con alta el mismo día, Tokio con proceso UTC, el horario de verano de São Paulo y 30 noches con varios traslados.
- **Decisión de diseño (por confirmar con el equipo).** El alta lee la estancia por clínica y sede para resolver temprano el 404 o los 409. En la transacción bloquea esa misma fila con `FOR UPDATE`, repite las comprobaciones, lee tramos y exige que el reloj avance respecto de `desde`. Luego cierra el tramo y la estancia con motivo, indicaciones, instante, versión incrementada y usuario de auditoría. Finalmente calcula las noches e inserta el sobre en el mismo contexto transaccional.
- **Decisión de diseño (por confirmar con el equipo).** El alta libera la jaula al cerrar el tramo y toma el bloqueo de la estancia. El ingreso toma la jaula y después inserta sin pedir el bloqueo de la estancia existente. El traslado toma primero la misma estancia y después la jaula destino. `cambiarEstado` toma la jaula y consulta ocupación. M2-011 toma citas, mascota y después actualiza la estancia activa. El alta carece de una segunda adquisición hacia cualquiera de esos recursos, por lo que una espera en la fila de hospitalización no cierra un ciclo.
- **Decisión de diseño (por confirmar con el equipo).** El POST exige `MEJORIA`, `REMISION`, `VOLUNTARIA` o `FALLECIMIENTO` y una versión entera segura mayor o igual que 1, como el traslado de M2-014; otro valor responde 400 `DATOS_INVALIDOS` con detalle en `version`. Recorta las indicaciones opcionales, cuenta hasta 2000 puntos de código y guarda nulo para texto vacío. El pipe BASE rechaza el carácter nulo.
- **Decisión de diseño (por confirmar con el equipo).** El POST devuelve 200 con `altaEn` con offset y `noches`. El GET admite al veterinario y al administrador sin sede activa, consulta por clínica y devuelve 404 si la sede de la estancia queda fuera del token. Usa el mismo cálculo con el reloj inyectado y devuelve 409 para una estancia cerrada. Ambos endpoints devuelven noches con fecha, código de jaula, área y tarifa decimal como texto. La previa suma con `decimal.js` y devuelve `totalBase` como texto con dos decimales. La prueba con reloj fijo compara las noches de la previa y del alta.
- **Decisión de diseño (por confirmar con el equipo).** `ALTA_REGISTRADA` usa `ocurridoEn = altaEn`, origen `AGENDA`, zona del token y correlación de la petición. Proyecta mascota y tutor copiados al ingreso y solo campos del contrato. El cálculo exige al menos una noche antes de confirmar la transacción.
- **Decisión de diseño (por confirmar con el equipo).** La pantalla y el enlace «Alta» del tablero admiten a veterinarios y administradores. La pantalla carga en paralelo el detalle y la previa y muestra el precio base con el aviso de impuestos. Solo el veterinario ve el formulario. El éxito muestra las noches cobradas y el regreso al tablero. Un conflicto muestra el mensaje de la API y recarga ambos datos. Se presenta el estado vacío para una estancia cerrada y se muestran las fechas en la zona de la clínica.
- **Decisión de diseño (por confirmar con el equipo).** La prueba de publicación se llama `alta-registrada.publicacion.contract.spec.ts` para que la recoja Jest con el sufijo `.spec.ts`.
