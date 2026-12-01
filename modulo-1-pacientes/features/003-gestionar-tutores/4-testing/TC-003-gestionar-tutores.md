### Especificación del caso de prueba: Gestionar tutores (M1-003)
**Creado**: 2026-11-30  **Enlace a spec/plan**: [spec](../1-functional/gestionar_tutores.md) · [plan](../2-technical/plan.md)  **Estado**: En proceso (automático ejecutado; manual contra PostgreSQL, RabbitMQ y navegador pendiente)

#### Resumen de la prueba

**ID del caso**: TC-003-GestionarTutores
**Producto y versión**: M1 Pacientes (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que la recepcionista y el administrador de una clínica registran, buscan y editan tutores (documento único en la clínica y coherente con su tipo, contacto válido, autorización de recordatorios solo por acción explícita), que el veterinario solo los busca y los ve, que la búsqueda ignora tildes y mayúsculas, y que cada cambio de contacto o de autorización queda como `TUTOR_ACTUALIZADO` en el outbox, en la misma transacción del cambio y con la forma exacta que fija `docs/contratos-integracion.md`.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-003 | Especificación | [gestionar_tutores.md](../1-functional/gestionar_tutores.md) |
| Plan de M1-003 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato del evento | Contrato entre módulos | `docs/contratos-integracion.md` (raíz), copia en [evento-TUTOR_ACTUALIZADO.md](../2-technical/contracts/evento-TUTOR_ACTUALIZADO.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos y outbox en memoria: no ejercitan PostgreSQL, `f_sin_tildes`, el índice GIN trigram, el índice único en carrera, los CHECK ni el rollback real. Eso lo cubre la prueba de integración (escrita, sin ejecutar, se omite sin `TEST_DATABASE_URL`), que incluye el p95 < 300 ms con 50.000 tutores.
* No se probó RabbitMQ: se prueba que el evento queda en `outbox_evento` (en memoria) con la routing key y el sobre del contrato. El relevo del outbox es de la base y tiene sus propias pruebas.
* El efecto del aviso en M2 (M2-018: dejar sin enviar los recordatorios y avisos pendientes; enviar al correo nuevo) no se puede probar sin M2.
* `mascotasActivas` es real desde M1-004 (ver TC-004). «Deja de aparecer en las búsquedas por mascota» (T028) queda cubierto por la búsqueda por mascota de M1-006 (e2e «T028 (M1-003)» en `consultar-paciente-y-tutor.e2e-spec.ts`).
* La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real (SSO y CORS).

##### Precondiciones
* **Entorno automático**: Node 22, `npm test`, `npm run test:e2e` en el backend y `npm test` en `frontend/`.
* **Entorno manual**: PostgreSQL con las migraciones aplicadas (incluida `20261201000300_gestionar_tutores`, que crea las extensiones `pg_trgm` y `unaccent`), RabbitMQ, M0 en `localhost:3000`, M1 en `localhost:3001` y el frontend en `localhost:5171`; usuarios `RECEPCIONISTA`, `ADMIN_CLINICA` y `VETERINARIO` de M0.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/gestionar-tutores.e2e-spec.ts` (66), `test/unit/registro/` (65: 41 de dominio, 13 del caso de uso y 11 de adaptadores), `test/contract/tutor-actualizado.publicacion.spec.ts` (10), `test/architecture/marca-y-aislamiento.spec.ts` (8 de M1-003) y `frontend/src/pages/registro/GestionarTutoresPage.test.tsx` (30); todas pasan. «Pasa» es el resultado real de Jest/Vitest en la última corrida: backend 511 pasan y 56 omitidas (integración); e2e 194 de 194; frontend (Vitest) 117 de 117.

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Registro: documento nuevo, CC, nombres, teléfono y correo → queda guardado sin autorización de recordatorios salvo que la marque | e2e «Registro: un documento nuevo queda guardado sin autorización…» y «Registro: queda con autorización solo si la recepcionista la marca»; unitarias «nace sin autorización…» y «la autorización solo se marca con true explícito»; frontend «Registro: sin tocar la casilla el tutor se envía SIN autorización…» y «la autorización se envía solo si la recepcionista marca la casilla» | Pasa |
| US1-2 Documento repetido → «Ya existe un tutor con ese tipo y número de documento» y se ofrece abrir el existente | e2e «Documento repetido: se rechaza con el aviso y se puede abrir el existente buscándolo por documento»; unitaria «documento repetido en la clínica es DOCUMENTO_DUPLICADO; en otra clínica es válido»; frontend «Documento repetido: muestra el aviso del servidor y «Abrir el tutor existente» abre su edición» | Pasa |
| US1-3 Empresa como tutor: con NIT se pide razón social en lugar de nombres y apellidos | e2e «Empresa como tutor: con NIT se pide la razón social…» y «…una persona sin apellidos se rechaza»; unitaria «con NIT el nombre es la razón social y no lleva apellidos»; frontend «Empresa como tutor: con NIT pide la razón social y quita los apellidos…» | Pasa |
| US1-4 Documento con formato inválido: CC con `12AB` → «El número no corresponde al tipo de documento» | e2e «Documento con formato inválido: CC con "12AB" se rechaza con DOCUMENTO_INVALIDO» (y 7 combinaciones más por tipo); unitarias de `DocumentoIdentidad`; frontend «Documento con formato inválido: lo marca en el campo y no llama al servidor» y «si el servidor rechaza el documento (DOCUMENTO_INVALIDO) muestra su mensaje» | Pasa |
| US2-1 Retirar autorización → se envía el aviso de tutor actualizado con la autorización en falso (M2 deja de enviar, M2-018) | e2e «Retirar autorización: se desmarca y se publica un TUTOR_ACTUALIZADO…» y «…marcarla de nuevo también publica el aviso»; unitaria «un cambio de autorización publica un evento…»; contrato «el evento escrito en el outbox por la API cumple el contrato completo»; frontend «Retirar autorización: envía el PUT con la versión leída y la autorización en falso» | Pasa (la parte «M2 deja sin enviar» es de M2-018) |
| US2-2 Cambio de correo → M2 envía al correo nuevo | e2e «Cambio de correo: se publica el aviso con el correo nuevo»; frontend «Cambio de correo: el PUT lleva el correo nuevo» | Pasa (la parte «M2 envía al correo nuevo» es de M2-018) |
| US2-3 Cambio sin efecto en contacto: corregir solo la dirección → no se envía ningún aviso | e2e «Cambio sin efecto en contacto: corregir solo la dirección no publica ningún aviso» y «…guardar sin cambiar nada tampoco publica»; unitarias «cambiar dirección / ciudad NO cuenta…»; integración «Cambio sin efecto en contacto…» (omitida) | Pasa |
| US2-4 Edición concurrente → «Otra persona modificó el recurso; recárguelo y vuelva a intentar» | e2e «Edición concurrente: la segunda con la versión vieja se rechaza con VERSION_EN_CONFLICTO» y «…si otra persona guarda entre la lectura y la escritura…»; unitaria «versión vieja o carrera al guardar es VERSION_EN_CONFLICTO y no publica»; frontend «Edición concurrente: ante VERSION_EN_CONFLICTO cierra, muestra el aviso del servidor y recarga»; integración (versión en carrera, omitida) | Pasa |
| Caso límite: la búsqueda ignora tildes y mayúsculas | e2e «La búsqueda ignora tildes y mayúsculas» (7 variantes); integración «La búsqueda ignora tildes y mayúsculas…» (omitida) | Pasa con el doble en memoria; `f_sin_tildes` real pendiente de PostgreSQL |
| Caso límite: un tutor no se borra | e2e «Un tutor no se borra: no existe ninguna operación de borrado…»; arquitectura «un tutor no se borra…» | Pasa (la parte «deja de aparecer en búsquedas por mascota» es de M1-004) |
| Caso límite: el veterinario busca y ve, pero no crea ni edita | e2e «El veterinario puede buscar y ver tutores, pero no crearlos ni editarlos» (403 `PROHIBIDO`); frontend «el veterinario busca y ve, pero no tiene «Nuevo tutor» ni «Editar»» | Pasa |
| Caso límite: cambiar el documento está permitido y queda auditado | e2e «Cambiar el documento está permitido y queda auditado: quién y cuándo…» y «cambiar el documento a uno que ya es de otro tutor es DOCUMENTO_DUPLICADO…»; integración (omitida) | Pasa (auditoría = `actualizado_por`/`actualizado_en`; ver decisión 9). «Las facturas ya emitidas conservan el documento» es de M3 |
| FR-001 roles | e2e «FR-001: el administrador de clínica busca, registra y edita», «un rol sin acceso (cajero)…», «sin token es NO_AUTENTICADO», «un superadministrador sin clínica recibe PROHIBIDO»; frontend «recepcionista, administrador y veterinario ven «Tutores»…» | Pasa |
| FR-002 documento único y coherente (CC 5–10, NIT 9–10, CE/PASAPORTE/PPT 4–20 alfanuméricos) | e2e (parametrizadas por tipo y largo); unitarias del VO; frontend «validarTutor»; integración «los CHECK de la migración…» (omitida) | Pasa |
| FR-003 correo y teléfono (7 a 15 dígitos) | e2e «FR-003: …» (correo, teléfono, opcionales); unitarias; frontend «valida correo y teléfono (FR-003) antes de enviar» | Pasa |
| FR-004 la autorización solo por acción explícita | e2e «FR-004: si el PUT no trae la autorización se conserva la actual…»; las del escenario Registro | Pasa |
| FR-005 búsqueda con al menos 2 caracteres | e2e «FR-005: busca por nombre, apellido o documento…» y «FR-005: menos de 2 caracteres es BUSQUEDA_MUY_CORTA…»; frontend «con menos de 2 caracteres avisa sin llamar al servidor» y «si el servidor responde BUSQUEDA_MUY_CORTA…» | Pasa |
| FR-006 auditoría de quién creó y modificó | e2e «Registro: guarda quién lo creó (FR-006)» y «Cambiar el documento… queda auditado»; unitarias del adaptador (`creadoPor`, `actualizadoPor`) | Pasa |
| FR-007 aviso con motivo datos de contacto al cambiar nombre, documento, correo, teléfono o autorización | e2e «FR-007: cambiar nombres / apellidos / teléfono / documento / tipo de documento publica el aviso»; unitarias parametrizadas de `cambioElContactoRespectoDe` | Pasa |
| **Contrato del evento** | `test/contract/tutor-actualizado.publicacion.spec.ts`: routing key, igualdad con el sobre de ejemplo del contrato (salvo `eventoId`), cada fila de la tabla de campos, nulos, NIT, offset de la zona del token, serialización JSON y el evento que sale de `PUT` | Pasa (10 de 10) |
| T026 el aviso va en la misma transacción del cambio | e2e «T026: el aviso se escribe en la MISMA transacción: si el outbox falla, el cambio no se guarda»; unitaria «si el evento no se puede escribir, el cambio se revierte»; integración «Atomicidad (T026)…» (omitida) | Pasa con dobles; rollback real pendiente de PostgreSQL |
| BR-002 otra clínica puede registrar a la misma persona | e2e «BR-002: otra clínica puede registrar a la misma persona por separado»; «un tutor… de otra clínica… es TUTOR_NO_ENCONTRADO»; integración «Aislamiento…» (omitida) | Pasa |
| NFR-001 privacidad | e2e «un fallo inesperado no devuelve el documento ni el correo del tutor» y «Documento con formato inválido…» (el detalle no repite el número); unitaria «otro fallo de Prisma no deja pasar el mensaje original…»; arquitectura «nada de la feature escribe en logs ni en consola» | Pasa |
| NFR-002 búsqueda ágil con muchos tutores (p95 < 300 ms con 50.000) | integración «NFR-002: con 50.000 tutores la búsqueda tiene p95 < 300 ms y el planificador usa el índice trigram»; arquitectura «la expresión de la búsqueda es IDÉNTICA en el acceso a datos y en el índice de la migración» | **Pendiente**: la medición necesita PostgreSQL |
| SC-001 el 0% de las clínicas tiene dos tutores con el mismo documento | e2e «SC-001: … (altas simultáneas)»: 8 altas a la vez, 1 creada y 7 `DOCUMENTO_DUPLICADO`; integración «Documento repetido…» (omitida) | Pasa con el doble; el índice único real queda para PostgreSQL |
| SC-002 el 100% de los creados sin marcar queda sin autorización | e2e «SC-002: el 100% de los tutores creados sin marcar la autorización queda sin autorización» (12 altas) | Pasa |
| OpenAPI | e2e «T031: /docs-json documenta los tres endpoints con sus roles, errores y el evento» | Pasa |

##### Pruebas manuales pendientes (necesitan el entorno completo)
1. Aplicar las migraciones en un PostgreSQL limpio (se crean `pg_trgm`, `unaccent`, `f_sin_tildes` y el índice) y correr `TEST_DATABASE_URL=… npm test -- integration/registro` (13 pruebas, una con 50.000 tutores).
2. Con RabbitMQ y el relevo del outbox: desmarcar la autorización de un tutor y ver el mensaje en `agenda.tutor-actualizado` con la routing key `pacientes.tutor.actualizado`.
3. En el navegador: iniciar sesión con M0 como recepcionista, buscar `jose` y encontrar «José», registrar un tutor con NIT, intentar el mismo documento y usar «Abrir el tutor existente»; entrar como veterinario y comprobar que no hay «Nuevo tutor» ni «Editar».

##### Casos límite y de frontera
* **EC-001**: número de documento con espacios al inicio o al final (se recorta) y alfanumérico en minúsculas (se guarda en mayúsculas).
* **EC-002**: NIT con apellidos (400) y NIT con guion o dígito de verificación (`DOCUMENTO_INVALIDO`).
* **EC-003**: búsqueda con `%`, `_`, comillas o `!` (literales; el texto va como parámetro). Prueba de integración y unitaria del adaptador.
* **EC-004**: dos tutores con el mismo documento en dos clínicas distintas (válido).
* **EC-005**: PUT sin `aceptaRecordatorios` (se conserva la autorización actual, sin aviso).

--------------------------------------------------------------------------------

#### Referencia de severidad de defectos

| Nivel | Código | Definición |
| ------ | :---: | ------ |
| **Crítico** | **C** | Dos tutores con el mismo documento en una clínica, un tutor de otra clínica visible, o un tutor que recibe recordatorios sin haberlos autorizado. |
| **Mayor** | **M** | El aviso `TUTOR_ACTUALIZADO` no sale, sale con campos distintos al contrato o sale sin que el cambio se guarde (o al revés). |
| **Menor** | **S** | Texto, alineación o formato de fecha en la pantalla. |
