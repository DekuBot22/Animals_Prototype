### Especificación del caso de prueba: Registrar fallecimiento (M1-005)
**Creado**: 2026-11-30  **Enlace a spec/plan**: [spec](../1-functional/registrar_fallecimiento.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Publicación del aviso con RabbitMQ, M2 y navegador pendientes.

#### Resumen de la prueba

**ID del caso**: TC-005-RegistrarFallecimiento
**Producto y versión**: M1 Pacientes (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que recepción y veterinaria registran el fallecimiento de una mascota activa con fecha entre el nacimiento y hoy y causa opcional; que queda «Fallecida» de forma irreversible con quién y cuándo lo registró; que se publica exactamente un `MASCOTA_INACTIVADA` por el outbox, en la misma transacción del cambio y conforme a `docs/contratos-integracion.md`; que un segundo registro se rechaza sin otro aviso; y que la ficha y la historia clínica siguen consultables.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-005 | Especificación | [registrar_fallecimiento.md](../1-functional/registrar_fallecimiento.md) |
| Plan de M1-005 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato del evento | Contrato entre módulos | `docs/contratos-integracion.md` (raíz), copia en [evento-MASCOTA_INACTIVADA.md](../2-technical/contracts/evento-MASCOTA_INACTIVADA.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos y outbox en memoria: no ejercitan PostgreSQL (la columna y los CHECK de la migración `20261201000500`, el rollback real ni la carrera real entre dos peticiones). La integración en `test/integration/registro/registrar-fallecimiento.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (5 pruebas).
* No se probó RabbitMQ: se prueba que el evento queda en `outbox_evento` (en memoria) con la routing key y el sobre del contrato.
* El efecto en M2-011 (cancelar las citas futuras y los recordatorios) y el de la hospitalización («requiere alta») no se pueden probar sin M2.
* El bloqueo de iniciar atenciones nuevas y la finalización de una atención en borrador son de M1-009.
* La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real.
* Una prueba unitaria sobre la zona horaria solo compara cuando, en el instante de la prueba, Bogotá y Auckland están en días distintos; si coinciden, no comprueba nada (las demás pruebas de zona horaria no dependen de la hora).

##### Precondiciones
* **Entorno automático**: Node 22, `npm test`, `npm run test:e2e` en el backend y `npm test` en `frontend/`.
* **Entorno manual**: PostgreSQL con las migraciones aplicadas (incluida `20261201000500_registrar_fallecimiento`), RabbitMQ, M0 en `localhost:3000`, M1 en `localhost:3001`, M2 con su consumidor `agenda.mascota-inactivada` y el frontend en `localhost:5171`; usuarios `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` y `CAJERO` de M0; un tutor con una mascota activa nacida en 2024 y una cita futura.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/registrar-fallecimiento.e2e-spec.ts` (19), `test/unit/registro/registrar-fallecimiento.service.spec.ts` (18: 7 de `Fallecimiento`, 2 de `Mascota` y 9 del caso de uso), `test/contract/mascota-inactivada.publicacion.spec.ts` (10), `test/architecture/marca-y-aislamiento.spec.ts` (9 de M1-005) y `frontend/src/pages/registro/RegistrarFallecimiento.test.tsx` (12); todas pasan. «Pasa» es el resultado real de Jest/Vitest en la última corrida. La integración pasó con PostgreSQL 16 real el 8-dic-2026 (5 pruebas).

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Registro: mascota «Activa» con fallecimiento de ayer → «Fallecida», se envía el aviso de mascota inactivada | e2e «Registro: Luna «Activa» con fecha de ayer queda «Fallecida», se publica MASCOTA_INACTIVADA y la ficha guarda quién y cuándo» y «el veterinario también lo registra…»; unitaria «Registro: queda FALLECIDA, responde { mascotaId, estado, version } y publica un solo MASCOTA_INACTIVADA»; frontend «Registro: envía fecha, causa y versión; avisa, cierra y la lista ya la muestra «Fallecida»» | Pasa |
| US1-1 … y M2 cancela la cita (M2-011) | Ninguna: es de M2; aquí se prueba el aviso en el outbox y su contrato | No probado (T009 `[ ]`) |
| US1-2 Fecha imposible: nacida en 2024, fallecimiento en 2023 → «La fecha debe estar entre el nacimiento y hoy» | e2e «Fecha imposible: una mascota nacida en 2024 con fallecimiento en 2023 se rechaza y no cambia ni publica nada» y «…una fecha futura también se rechaza; hoy y el día del nacimiento valen»; unitarias de `Fallecimiento.registrar`; frontend «Fecha imposible: antes del nacimiento o futura, avisa sin llamar al servidor» y «si el servidor rechaza la fecha, la deja en el campo…» | Pasa |
| US1-3 Doble registro: ya «Fallecida» → «La mascota está registrada como fallecida» y no se envía otro aviso | e2e «Doble registro: una mascota ya «Fallecida» se rechaza con MASCOTA_FALLECIDA y no se envía otro aviso»; unitaria «Doble registro: se rechaza con MASCOTA_FALLECIDA y NO se publica otro aviso (SC-001)»; frontend «Doble registro: si ya estaba fallecida avisa, cierra y recarga»; regla crítica verificada rompiéndola | Pasa |
| Caso límite: una atención en borrador se puede finalizar; se bloquea iniciar atenciones nuevas | Ninguna: es de M1-009. Aquí la ficha de la fallecida sigue consultable y `Mascota.fallecida` queda disponible | No probado (T016 `[ ]`) |
| Caso límite: hospitalizada → M2 la marca «requiere alta»; alta con motivo fallecimiento | Solo el `motivo = FALLECIMIENTO` del aviso (contrato). El resto es de M2 | No probado (T017 `[ ]`) |
| Caso límite: no hay «deshacer» | e2e «BR-001 no hay «deshacer»: una fallecida no se edita, no cambia de tutor y no hay ruta que la reactive ni la borre»; unitaria «BR-001…»; arquitectura «BR-001 no hay «deshacer»…» | Pasa |
| FR-001 fecha entre el nacimiento y hoy, causa opcional, roles | e2e (fechas, causa de 0 a 500 caracteres, validación del cuerpo, «solo recepción y veterinaria: administración y caja reciben PROHIBIDO (403); sin token, NO_AUTENTICADO (401)», «no depende de la sede activa»); frontend (permisos por rol, reglas locales) | Pasa |
| FR-002 estado «Fallecida» y aviso junto con el cambio | e2e y unitarias de arriba; contrato (10) | Pasa |
| FR-003 rechazar un segundo registro | Ver «Doble registro» | Pasa |
| FR-004 quién y cuándo | e2e (la ficha trae `fallecimiento.registradoPor` y `registradaEn`; la auditoría guarda al usuario del token); unitaria «FR-004: el responsable es el usuario del token y el instante del registro es el del aviso»; frontend «una mascota fallecida no ofrece ninguna acción y muestra cuándo, de qué y quién lo registró» | Pasa |
| BR-002 la fallecida conserva su historia | e2e «BR-002: la fallecida conserva su ficha, su número de historia y sigue en la lista de su tutor; ya no cuenta como activa» (también `mascotasActivas` de M1-003) | Pasa |
| NFR-001 el aviso sale si y solo si el cambio se guardó | e2e «NFR-001 atomicidad: si el aviso no se puede escribir en el outbox, la mascota sigue «Activa»»; unitaria «NFR-001 atomicidad…»; arquitectura «NFR-001: el aviso se escribe dentro de la transacción…»; integración «NFR-001 atomicidad…»; regla crítica verificada rompiéndola | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| SC-001 exactamente un aviso por fallecimiento | e2e «SC-001: cada fallecimiento registrado envía exactamente un aviso, también con dos envíos a la vez»; integración «Doble registro y SC-001…» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| SC-002 ninguna fallecida recibe citas nuevas | Solo la mitad de M1: e2e «SC-002: una fallecida ya no admite cambios de ficha…». La cancelación y el bloqueo de citas son de M2-011 y de las atenciones (M1-009) | Parcial (T021 `[ ]`) |
| Aislamiento entre clínicas | e2e «una mascota inexistente, de otra clínica o con un id mal formado es MASCOTA_NO_ENCONTRADA (404)»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Versión | e2e «una versión vieja es VERSION_EN_CONFLICTO (409) y no se publica nada»; unitaria; frontend «ante un conflicto de versión avisa, cierra y recarga» | Pasa |
| Zona horaria | e2e «el aviso lleva el offset de la clínica del token, no el de la máquina»; contrato «las fechas llevan el offset…» | Pasa |
| OpenAPI (T019) y evento declarado (T003) | e2e «T019: /docs-json documenta el endpoint con sus roles, errores y el evento»; contrato «usa la routing key del contrato, la declarada en la configuración del módulo…»; arquitectura «T003…» | Pasa |
| **Contrato del evento** | `test/contract/mascota-inactivada.publicacion.spec.ts`: lectura del documento de la raíz (routing key, consumidor M2-011, cola, campos), copia de la feature igual a la raíz, igualdad con el ejemplo, tabla de campos y el evento que sale del `POST` | Pasa (10 de 10) |
| Privacidad | arquitectura «nada de la feature escribe en logs ni en consola»; e2e (el error del outbox no se devuelve al cliente) | Pasa |
| Migración | arquitectura «la migración no crea tablas…»; `prisma validate` con motores simulados; integración «los CHECK de la migración: datos de fallecimiento solo si falleció, fecha no anterior al nacimiento, causa de hasta 500» | Pasa con PostgreSQL 16 real el 8-dic-2026. |

#### Pruebas manuales pendientes (con PostgreSQL, RabbitMQ, M2 y navegador)
1. Con una cita futura de la mascota, registrar el fallecimiento con fecha de ayer: la mascota queda «Fallecida», hay una fila `MASCOTA_INACTIVADA` en `outbox_evento`, el mensaje llega a `veterinaria.events` con `pacientes.mascota.inactivada` y M2 cancela la cita y los recordatorios (M2-011).
2. Registrar con fecha anterior al nacimiento y con fecha futura: el aviso de fecha imposible y nada cambia.
3. Intentar un segundo registro (también desde dos pestañas a la vez): «La mascota está registrada como fallecida» o conflicto de versión, y una sola fila en `outbox_evento`.
4. Comprobar en `mascota` los datos de fallecimiento (`fecha_fallecimiento`, `causa_fallecimiento`, `fallecimiento_registrado_por`, `fallecimiento_registrado_en`) y que los CHECK de la migración rechazan una fecha anterior al nacimiento.
5. Con el rol administración: la ficha no ofrece «Registrar fallecimiento» y la API responde 403.
6. Con una mascota hospitalizada: M2 la marca «requiere alta» y el alta con motivo fallecimiento cobra la estancia (T017).
7. Intentar editar la fallecida o cambiarle el tutor: «La mascota está registrada como fallecida»; sigue apareciendo en la lista de su tutor con su historia.
