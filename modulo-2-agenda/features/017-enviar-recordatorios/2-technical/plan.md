<!-- Feature M2-017 -->
# Implementation Plan: Enviar recordatorios (citas y vacunas)

**Date**: 2026-11-26  
**Spec**: [enviar_recordatorios.md](../1-functional/enviar_recordatorios.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `recordatorios` · **Feature**: `M2-017` · **Tipo**: Proceso automático disparado por el reloj del sistema · **Fase global**: 3  
**Depende de**: [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md), [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md), [M2-016 Programar aviso de próxima vacuna](../../016-programar-aviso-de-proxima-vacuna/1-functional/programar_aviso_de_proxima_vacuna.md)  

## Summary

Proceso cada 15 minutos que envía por correo los recordatorios de cita (24 horas antes) y los avisos de vacuna cuya fecha de envío es hoy o cayó en los últimos 30 días, solo entre las 08:00 y las 20:00 de la hora local de la clínica (la zona guardada en cada cita o aviso), a tutores que autorizaron. Si al crearse o reprogramarse una cita faltan menos de 3 horas, no se le envía recordatorio. Cada mensaje se registra una sola vez; un envío fallido se reintenta hasta 3 veces en las ejecuciones siguientes.

- Corre como proceso programado con `@nestjs/schedule`.
- Crea las tablas `envio_recordatorio`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-004** — El sistema DEBE enviar solo entre las 08:00 y las 20:00 de la hora local de la clínica, usando la zona guardada en cada cita o aviso. — *técnico*: `cita.zona_horaria` y `aviso_vacuna.zona_horaria`; el proceso no tiene token ni sobre
- **FR-005** — El sistema DEBE registrar cada envío una sola vez para cada fecha y hora programada del mensaje, y ante una falla hacer un primer intento y hasta 3 reintentos en las ejecuciones siguientes; si el último falla, el envío queda `FALLIDO` y, si era un aviso de vacuna, el aviso queda `NO_ENVIADO`. — *técnico*: clave (tipo, referencia, momento) = `envio_recordatorio(tipo, referencia_id, programado_para)`

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `@nestjs/schedule`, `nodemailer`  
**Storage**: PostgreSQL 16, base `agenda`; crea `envio_recordatorio`; usa `cita`, `aviso_vacuna`, `datos_clinica`, `datos_sede`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Solo se contacta a tutores que autorizaron (dato de M1 mantenido por M2-018). Un mensaje nunca se envía dos veces.  
**Scale/Scope**: 0 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 3 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/017-enviar-recordatorios/
├── 1-functional/enviar_recordatorios.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-017-enviar-recordatorios.md      # se escribe al implementar
```

### Source Code (raíz del módulo)

```text
src/
├── domain/
│   ├── model/
│   │   └── recordatorios/
│   │       ├── elegibilidad-recordatorio.ts
│   │       ├── envio-recordatorio.ts
│   │       └── mensaje-recordatorio.ts
│   └── ports/
│       ├── in/
│       │   └── recordatorios/
│       │       └── enviar-recordatorios.use-case.ts
│       └── out/
│           └── recordatorios/
│               ├── canal-mensajeria.port.ts
│               └── envio-recordatorio.repository.port.ts
├── application/
│   └── services/
│       └── recordatorios/
│           └── enviar-recordatorios.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── scheduler/
    │   │       └── recordatorios/
    │   │           └── enviar-recordatorios.job.ts
    │   └── out/
    │       ├── correo/smtp-canal-mensajeria.ts
    │       └── persistence/recordatorios/prisma-envio-recordatorio.repository.ts
    └── config/
        ├── entorno.ts
        ├── modulo.config.ts
        └── recordatorios.module.ts

prisma/
├── schema.prisma
└── migrations/
    └── 20261212000400_enviar_recordatorios/
        └── migration.sql

test/
├── unit/
│   └── recordatorios/
│       ├── enviar-recordatorios.job.spec.ts
│       └── enviar-recordatorios.service.spec.ts
├── integration/
│   └── recordatorios/enviar-recordatorios.job.spec.ts
└── support/
    ├── jest-env.ts
    └── e2e-env.ts

.env.example
```

**Structure Decision**: Proceso programado: job en `infrastructure/adapters/in/scheduler` que llama a un caso de uso; el caso de uso es idempotente y no llama a otros módulos. Todo archivo nuevo empieza con `// Feature M2-017`.

## Modelo de datos

### `envio_recordatorio` — Un registro por mensaje enviado o intentado

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| tipo | text | `CITA` \| `VACUNA` |
| referencia_id | uuid | citaId o id del aviso |
| programado_para | timestamptz | Inicio de la cita o fecha del aviso; UNIQUE(tipo, referencia_id, programado_para) |
| canal, destino | text | `EMAIL` y el correo |
| estado | text | `PENDIENTE` \| `ENVIADO` \| `FALLIDO` \| `SIN_CANAL` |
| intentos | int | Máximo 4: un primer intento y 3 reintentos |
| ultimo_error | text |  |
| enviado_en, creado_en | timestamptz |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `cita` (de M2-005), `aviso_vacuna` (de M2-016), `datos_clinica` (de M2-001), `datos_sede` (de M2-001)

## Proceso programado

- Programación: `@Cron('*/15 * * * *')` de `@nestjs/schedule`; se desactiva con `RECORDATORIOS_ACTIVOS=false` en pruebas.
- Selección por lotes de 100. Cada mensaje se reclama con `FOR UPDATE SKIP LOCKED` y se procesa en su propia transacción.
- Reintentos: `envio_recordatorio.intentos` llega a 4 como máximo (un primer intento y 3 reintentos en las ejecuciones siguientes); si el cuarto falla, `estado = FALLIDO` y, si `tipo = VACUNA`, `aviso_vacuna.estado = NO_ENVIADO`.
- Selección de avisos de vacuna: `estado = PROGRAMADO` y `fecha_envio` entre hoy − 30 días y hoy (fecha local según `aviso_vacuna.zona_horaria`); los de más de 30 días pasan a `NO_ENVIADO`.
- Cita sin correo: `envio_recordatorio.estado = SIN_CANAL`. Regla de las 3 horas: si `inicio` − `agendada_en` < 3 horas no se programa recordatorio; con 3 horas o más y menos de 24, se envía en cuanto corre el proceso dentro de 08:00–20:00 si `inicio` es futuro.
- Zona horaria: el proceso no tiene token ni sobre; toma la zona de `cita.zona_horaria` o `aviso_vacuna.zona_horaria` de cada registro (nunca la del servidor) para la ventana 08:00–20:00, las 24 horas previas y «hoy».
- Clave natural: `envio_recordatorio(tipo, referencia_id, programado_para)` UNIQUE.
- Puerto `CanalMensajeria` con adaptador `SmtpCanalMensajeria` (nodemailer, `SMTP_URL`).
- No llama por REST a ningún módulo (regla 3 de la plataforma).

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-017-enviar-recordatorios` desde `develop`
- [x] T002 Migración Prisma `<fecha>_enviar_recordatorios` con `envio_recordatorio` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera)
- [x] T003 Registrar en `src/infrastructure/config/recordatorios.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/recordatorios/`: `EnvioRecordatorio` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 Puerto de entrada `EnviarRecordatoriosUseCase` y puertos de salida (acceso a datos de `envio_recordatorio`)
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El tutor recibe el recordatorio de su cita (Prioridad: P1)

**Goal**: Como tutor, quiero un recordatorio el día antes de la cita, para no olvidarla.

**Independent Test**: Se puede agendar una cita para mañana y ver el correo en la siguiente ejecución. — *técnico*: en Mailpit

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Recordatorio»: dada una cita para mañana a las 10:00 cuyo tutor autorizó y tiene correo, cuando corre el proceso hoy a las 10:00, entonces se envía un correo con mascota, fecha y hora local, servicio, veterinario, sede y dirección (`test/integration/recordatorios/enviar-recordatorios.job.spec.ts`)
- [x] T008 [P] [US1] Prueba «Sin correo»: dada una cita de mañana cuyo tutor autorizó pero no tiene correo, cuando corre el proceso, entonces el envío queda `SIN_CANAL` y no se manda nada (`test/integration/recordatorios/enviar-recordatorios.job.spec.ts`)
- [x] T009 [P] [US1] Prueba «Sin autorización»: dado un tutor que no autorizó, cuando corre el proceso, entonces no se envía nada (`test/integration/recordatorios/enviar-recordatorios.job.spec.ts`)
- [x] T010 [P] [US1] Prueba «Cancelada»: dada una cita cancelada, cuando corre el proceso, entonces no se envía nada (`test/integration/recordatorios/enviar-recordatorios.job.spec.ts`)
- [x] T011 [P] [US1] Prueba «Agendada sobre la hora»: dada una cita agendada con menos de 3 horas de anticipación, cuando corre el proceso, entonces no se envía recordatorio (`test/integration/recordatorios/enviar-recordatorios.job.spec.ts`)
- [x] T012 [P] [US1] Prueba «Horario permitido»: dada una cita para mañana a las 21:00, cuando corre el proceso hoy a las 21:00, entonces no se envía de noche; se envía mañana desde las 08:00 (`test/integration/recordatorios/enviar-recordatorios.job.spec.ts`)
- [x] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/recordatorios/enviar-recordatorios.service.spec.ts`)

### Implementation for User Story 1

- [x] T014 [US1] Job `EnviarRecordatoriosJob` y caso de uso `EnviarRecordatoriosService` según [Proceso programado](#proceso-programado)
- [x] T015 [US1] Plantillas de correo en español (cita y vacuna) con fecha y hora formateadas en la zona horaria de cada registro
- [x] T016 [US1] Plantilla de cita: mascota, fecha y hora local, servicio, veterinario, sede y dirección; sin motivo de consulta, diagnóstico ni tratamiento (prueba que lo verifica)

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El tutor recibe el aviso de vacuna (Prioridad: P1)

**Goal**: Como tutor, quiero un aviso antes de la próxima dosis, para agendarla a tiempo.

**Independent Test**: Se puede crear un aviso con fecha de hoy y ver el correo. — *técnico*: en Mailpit

### Tests for User Story 2

- [x] T017 [P] [US2] Prueba «Aviso»: dado un aviso `PROGRAMADO` para hoy, cuando corre el proceso a las 08:00, entonces se envía y queda `ENVIADO` (`test/integration/recordatorios/enviar-recordatorios.job.spec.ts`)
- [x] T018 [P] [US2] Prueba «Falla»: dado que el servidor de correo rechaza el envío, cuando corre el proceso, entonces se hace un primer intento y hasta 3 reintentos en las ejecuciones siguientes; si el último falla, el envío queda `FALLIDO` y el aviso `NO_ENVIADO` (`test/integration/recordatorios/enviar-recordatorios.job.spec.ts`)
- [x] T019 [P] [US2] Prueba «Sin correo»: dado un tutor sin correo, cuando corre el proceso, entonces el envío queda `SIN_CANAL` y el aviso `NO_ENVIADO` (`test/integration/recordatorios/enviar-recordatorios.job.spec.ts`)
- [x] T020 [P] [US2] Prueba «Aviso muy atrasado»: dado un aviso `PROGRAMADO` con fecha de envío de hace 31 días, cuando corre el proceso, entonces no se envía y el aviso queda `NO_ENVIADO` (`test/integration/recordatorios/enviar-recordatorios.job.spec.ts`)

### Implementation for User Story 2

- [x] T021 [US2] Prueba de integración con Mailpit (`TEST_SMTP_URL`) que verifica un único correo por cita aunque el proceso corra dos veces
- [x] T022 [US2] Pruebas de reintentos (un primer intento y 3 reintentos, luego `FALLIDO` y `NO_ENVIADO`), de `SIN_CANAL` para cita y vacuna, y de la ventana de 30 días de los avisos de vacuna
- [x] T023 [US2] Plantilla de aviso de vacuna: mascota, vacuna, fecha sugerida, sede, dirección y teléfono de la sede (de `datos_sede`); sin datos clínicos (prueba que lo verifica)

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: User Story 3 — Una cita reprogramada recibe un recordatorio nuevo (Prioridad: P3)

**Goal**: Como tutor, quiero que el recordatorio tenga la hora correcta aunque la cita cambie, para no llegar a otra hora.

**Independent Test**: Se puede reprogramar una cita ya recordada y ver un segundo correo con la hora nueva.

### Tests for User Story 3

- [x] T024 [P] [US3] Prueba «Reprogramada»: dada una cita recordada para mañana a las 10:00, cuando se reprograma para pasado mañana, entonces se envía otro recordatorio con la hora corregida, el día anterior a esa hora (`test/integration/recordatorios/enviar-recordatorios.job.spec.ts`)

### Implementation for User Story 3


**Checkpoint**: la historia 3 funciona y se puede demostrar sola.

---

## Phase 6: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T025 Cubrir con prueba y código: El canal es correo electrónico; WhatsApp o SMS quedan para la fase 2 del módulo con otro canal. — *técnico*: SMTP; Mailpit en local; otro adaptador del mismo puerto
- [x] T026 Cubrir con prueba y código: Se envían los avisos de vacuna cuya fecha de envío es hoy o cayó en los últimos 30 días; si pasaron más de 30 días, ya no se envía (queda `NO_ENVIADO`).
- [x] T027 Cubrir con prueba y código: Si al crearse o reprogramarse la cita faltan menos de 3 horas, no se envía recordatorio. Si faltan menos de 24 horas pero al menos 3, el recordatorio sale en cuanto el proceso corre dentro del horario de envío, mientras la cita no haya empezado. — *técnico*: `inicio` − `agendada_en` < 3 h: no se programa
- [x] T028 Cubrir con prueba y código: Si el tutor no tiene correo, el envío queda `SIN_CANAL`, igual que en los avisos de vacuna.
- [x] T029 Cubrir con prueba y código: Si nunca se sincronizaron los datos de la clínica (M2-001), el mensaje dice "su clínica veterinaria" en lugar del nombre.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T030 Verificar NFR-001 — Aunque haya varias instancias del servicio corriendo el proceso, no se duplican envíos. — *técnico*: `FOR UPDATE SKIP LOCKED`
- [x] T031 Verificar NFR-002 — Los correos de cita llevan mascota, fecha y hora local, servicio, veterinario, sede y dirección, y nunca datos clínicos (motivo de consulta, diagnóstico, tratamiento).
- [x] T032 Verificar NFR-003 — El correo del aviso de vacuna lleva mascota, vacuna, fecha sugerida, sede, dirección y teléfono de la sede, y nunca datos clínicos.
- [x] T033 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [x] T034 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-017-enviar-recordatorios.md` con `docs/test-case-template.md`
- [x] T035 Revisar la marca `// Feature M2-017` en todos los archivos y que `npm test` y `npm run lint` pasen

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.
- **User Story 2 (P1)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.
- **User Story 3 (P3)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md) — aporta `datos_clinica`, `datos_sede`.
- [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md) — aporta `cita`.
- [M2-016 Programar aviso de próxima vacuna](../../016-programar-aviso-de-proxima-vacuna/1-functional/programar_aviso_de_proxima_vacuna.md) — aporta `aviso_vacuna`.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- **Decisión de diseño (por confirmar con el equipo).** La ventana de envío incluye las 08:00 y excluye las 20:00 en la zona guardada en cada origen. La prueba de horario usa `Asia/Tokyo`, así que no depende de la zona del proceso.
- **Decisión de diseño (por confirmar con el equipo).** La cita debe estar `PROGRAMADA`, autorizada, agendada al menos tres horas antes y a no más de 24 horas de iniciar. Se excluye una cita empezada o con constancia de mascota inactivada. La clave usa `inicio` como `programado_para`, por lo que reprogramar para otra hora permite un correo nuevo. Un correo nulo o vacío deja una sola fila `SIN_CANAL`. Una cita inelegible no genera fila.
- **Decisión de diseño (por confirmar con el equipo).** Un aviso `PROGRAMADO` se envía con autorización y sin constancia de inactivación cuando su `fecha_envio` cae entre hoy menos 30 días y hoy, inclusive, en su zona. La clave usa la medianoche local de `fecha_envio` calculada por PostgreSQL. Desde el día 31 se actualiza a `NO_ENVIADO` a cualquier hora. Un aviso sin correo queda `NO_ENVIADO` con envío `SIN_CANAL`. Al enviar, ambos estados pasan a `ENVIADO`.
- **Decisión de diseño (por confirmar con el equipo).** `intentos` cuenta fallos entre 0 y 4. `ultimo_error` guarda un diagnóstico de hasta 500 caracteres con códigos conocidos y el estado SMTP si está disponible. Se omite la respuesta libre del servidor para excluir credenciales. Los tres primeros fallos conservan `PENDIENTE`. El cuarto pasa a `FALLIDO` y deja el aviso `NO_ENVIADO`. Un envío pendiente se reintenta solo si su origen conserva la elegibilidad y la clave.
- **Decisión de diseño (por confirmar con el equipo).** Se recorren lotes de 100 por tipo, con cursor por clínica e ID. Cada mensaje se procesa en una transacción de lectura confirmada con la clave única `(clinica_id, tipo, referencia_id, programado_para)`. Se inserta con `ON CONFLICT DO NOTHING`, se reclama con `FOR UPDATE SKIP LOCKED` y se omiten solicitudes bloqueadas y estados terminales. Se releen el origen y la constancia de inactivación, se comprueba la elegibilidad con el reloj y se envía con los bloqueos vigentes antes de guardar el resultado. Si el origen cambió y resulta inelegible, se elimina únicamente la fila provisional creada por esa transacción.
- **Decisión de diseño (por confirmar con el equipo).** La transacción de envío bloquea como máximo una fila de envío y una de origen. Toma `FOR SHARE` en la cita y `FOR UPDATE` en el aviso. M2-007, M2-011, M2-016 y M2-018 pueden tomar el origen para escribir. El envío nunca espera otro origen ni los bloqueos consultivos de esas features, y ellas no esperan una fila de envío. Las consultas de constancia, clínica y sede son lecturas ordinarias. El retiro o la cancelación confirmados antes de la relectura se ven aun si la selección anterior devolvió la fila.
- **Decisión de diseño (por confirmar con el equipo).** SMTP y PostgreSQL confirman por separado. Si SMTP acepta el correo y falla la confirmación del resultado, otra ejecución elegible puede volver a enviarlo. Es el límite de la entrega al menos una vez.
- **Decisión de diseño (por confirmar con el equipo).** Se usa texto plano en español, con `Intl` `es-CO`. La cita lleva mascota, fecha y hora local, servicio, veterinario, sede y dirección. La vacuna lleva mascota, vacuna, fecha sugerida, sede, dirección y teléfono de la sede. Se omiten los campos ausentes y se consulta el nombre comercial vigente, con «su clínica veterinaria» como alternativa. La proyección de datos excluye motivo, notas y cualquier otro dato clínico ajeno al mensaje.
- **Decisión de diseño (por confirmar con el equipo).** `SMTP_URL` y `SMTP_REMITENTE` usan por defecto `smtp://localhost:1025` y `agenda@example.test`. `RECORDATORIOS_ACTIVOS=false` impide registrar el cron. El único canal guardado es `EMAIL`, detrás de `CanalMensajeria` y `SmtpCanalMensajeria`.
- **Decisión de diseño (por confirmar con el equipo).** Se reutilizan `ScheduleModule` y `RELOJ_HORARIOS`. El proceso corre con `*/15 * * * *`, omite el disparo si la misma instancia está ocupada y registra un mensaje fijo ante un error del proceso. El envío usa las copias locales y SMTP.
- **Decisión de diseño (por confirmar con el equipo).** Un fallo inesperado de un mensaje permite continuar con los candidatos restantes. El caso de uso devuelve el total de mensajes fallidos y la clase o código técnico del primero. El job registra esos dos datos en un mensaje fijo al finalizar. El listado conserva los avisos con zona inválida como candidatos sin clave para que el mismo aislamiento se aplique antes de convertir su fecha local. Un origen con zona inválida cuenta como fallo en cada corrida hasta que se corrija su zona; no se cierra solo.
