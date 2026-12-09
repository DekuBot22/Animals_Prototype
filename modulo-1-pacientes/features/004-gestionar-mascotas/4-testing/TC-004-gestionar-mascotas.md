### Especificación del caso de prueba: Gestionar mascotas (M1-004)
**Creado**: 2026-11-30  **Enlace a spec/plan**: [spec](../1-functional/gestionar_mascotas.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Publicación del aviso con RabbitMQ y navegador pendientes.

#### Resumen de la prueba

**ID del caso**: TC-004-GestionarMascotas
**Producto y versión**: M1 Pacientes (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que recepción, veterinario y administración registran y editan mascotas de un tutor con número de historia consecutivo sin huecos, especie y raza coherentes, microchip único y peso válido; que las alertas se ven en la ficha; que una mascota fallecida no se edita; y que al cambiar de tutor queda el historial y el aviso `TUTOR_ACTUALIZADO` (motivo `CAMBIO_DE_TUTOR`) en el outbox, en la misma transacción y con la forma que fija `docs/contratos-integracion.md`.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-004 | Especificación | [gestionar_mascotas.md](../1-functional/gestionar_mascotas.md) |
| Plan de M1-004 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato del evento | Contrato entre módulos | `docs/contratos-integracion.md` (raíz), copia en [evento-TUTOR_ACTUALIZADO.md](../2-technical/contracts/evento-TUTOR_ACTUALIZADO.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos, contador y outbox en memoria: no ejercitan PostgreSQL, el `FOR UPDATE` del contador, los índices únicos en carrera, los CHECK ni el rollback real. La integración en `test/integration/registro/gestionar-mascotas.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (17 pruebas).
* No se probó RabbitMQ: se prueba que el evento queda en `outbox_evento` (en memoria) con la routing key y el sobre del contrato.
* El efecto en M2-018 (avisar a Carlos y no a Ana) no se puede probar sin M2.
* El peso al finalizar una atención (M1-009) no existe aún.
* La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real.

##### Precondiciones
* **Entorno automático**: Node 22, `npm test`, `npm run test:e2e` en el backend y `npm test` en `frontend/`.
* **Entorno manual**: PostgreSQL con las migraciones aplicadas (incluida `20261201000400_gestionar_mascotas`), RabbitMQ, M0 en `localhost:3000`, M1 en `localhost:3001` y el frontend en `localhost:5171`; usuarios `RECEPCIONISTA`, `ADMIN_CLINICA`, `VETERINARIO` y `CAJERO` de M0; un tutor, la especie Canino con una raza y la especie Felino con la raza Persa.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/gestionar-mascotas.e2e-spec.ts` (61), `test/unit/registro/` (59: 20 de dominio, 26 del caso de uso y 13 de adaptadores), `test/contract/tutor-actualizado.cambio-de-tutor.spec.ts` (10), `test/architecture/marca-y-aislamiento.spec.ts` (11 de M1-004) y `frontend/src/pages/registro/GestionarMascotasPage.test.tsx` (18); todas pasan. «Pasa» es el resultado real de Jest/Vitest en la última corrida: backend 593 pasan y 73 omitidas (integración); e2e 255 de 255; contrato 38 de 38 (3 suites); frontend (Vitest) 135 de 135.

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Registro: Luna, hembra, mediana, 12 kg → «Activa» con el siguiente número de historia | e2e «Registro: Luna, hembra, mediana, 12 kg queda «Activa» con el siguiente número de historia (HC-000124)» y «…con raza, fecha de nacimiento, microchip, color y alertas, todo queda guardado»; frontend «registra una mascota y muestra el número de historia asignado» | Pasa |
| US1-2 Raza de otra especie → «La raza no pertenece a la especie» | e2e «Raza de otra especie: la raza Persa (Felino) con un Canino se rechaza…» y «una raza que no existe es 404 RAZA_NO_ENCONTRADA…»; unitaria del caso de uso | Pasa |
| US1-3 Microchip repetido → «Ya existe una mascota con ese microchip» | e2e «Microchip repetido: otra mascota con 985112003456789 se rechaza…» y «el microchip es único por clínica…»; infraestructura (`P2002` → `MICROCHIP_DUPLICADO`); frontend «muestra el microchip duplicado que informa el servidor»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| US2-1 Alerta visible: la alergia a penicilina aparece como alerta | e2e «Alerta visible: una mascota sin alertas recibe la alergia a penicilina…» y «SC-002: las tres alertas escritas aparecen todas en la ficha…»; frontend (tabla con «Alergia: Penicilina») | Pasa |
| US2-2 Mascota fallecida → «La mascota está registrada como fallecida» | e2e «Mascota fallecida: editarla se rechaza…»; frontend «una mascota fallecida es solo de consulta» | Pasa |
| US3-1 Transferencia de Ana a Carlos: historial, historia sigue al animal y aviso con motivo `CAMBIO_DE_TUTOR` | e2e «Transferencia: Luna pasa de Ana a Carlos, el historial guarda el cambio…» y «…se publica TUTOR_ACTUALIZADO (CAMBIO_DE_TUTOR) con la mascota y los datos de Carlos…»; contrato (10); frontend «busca al tutor nuevo, confirma y la mascota sale de la lista» | Pasa (la parte «M2 avisa a Carlos y no a Ana» es de M2-018; las atenciones pasadas con su tutor del momento son de M1-009) |
| Caso límite: edad desde la fecha de nacimiento, «aprox.» si es estimada | e2e «La edad se calcula desde la fecha de nacimiento; si es estimada se muestra «aprox.»»; unitarias de `edad`; frontend (formatearEdad y «3 años 6 meses (aprox.)») | Pasa |
| Caso límite: el peso se actualiza al finalizar una atención (M1-009) | Ninguna: es de M1-009 | No probado (T027 `[ ]`) |
| Caso límite: el número de historia nunca se reutiliza, ni si la mascota fallece | e2e «El número de historia nunca se reutiliza, ni siquiera si la mascota fallece»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| FR-001 roles | e2e «FR-001: el veterinario y el administrador también registran; el cajero no», «solo recepción y administración cambian el tutor…», «el cajero no consulta las mascotas de un tutor…»; frontend (menú por rol y «el veterinario edita pero no ve «Cambiar tutor»») | Pasa |
| FR-002 / SC-001 número consecutivo sin huecos ni repetidos | e2e «FR-002 / SC-001: los números salen consecutivos…», «25 registros a la vez…» y «un registro rechazado no gasta número»; unitarias; regla crítica verificada rompiéndola; integración «NFR-001 / SC-001: 20 registros simultáneos reciben 20 números distintos y seguidos (FOR UPDATE real)» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| FR-003 validaciones (fecha no futura, microchip de 15 dígitos, peso 0,01 a 999,99, especie activa) | e2e (parametrizadas y extremos); unitarias del dominio; frontend «rechaza fecha futura, microchip… y pesos fuera de rango» | Pasa |
| FR-004 / SC-002 alertas | e2e «SC-002: las tres alertas escritas aparecen todas en la ficha…» | Pasa |
| FR-005 no se edita una fallecida | e2e y unitaria de `exigirActiva` | Pasa |
| FR-006 cambio de tutor con historial y aviso en la misma transacción | e2e «atomicidad: si el aviso no se puede escribir en el outbox…» y «…si el historial falla…»; unitaria; regla crítica verificada rompiéndola; integración «Atomicidad» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| NFR-001 contador transaccional, no secuencia nativa | e2e «NFR-001: el número lo asigna el contador transaccional…»; arquitectura (2 pruebas) | Pasa |
| T017 de M1-003: `mascotasActivas` real | e2e «T017: la búsqueda de tutores trae mascotasActivas…», «una mascota fallecida no cuenta como activa» y «tras la transferencia Ana queda con 0… y Carlos con 1»; unitaria; infraestructura | Pasa |
| T028 de M1-003: el tutor deja de aparecer en búsquedas por mascota | Solo la mitad: tras transferir queda con lista vacía; la búsqueda por mascota es de M1-006 | Parcial |
| Aislamiento entre clínicas | e2e «MASCOTA_NO_ENCONTRADA… una de otra clínica», «el tutor y la especie deben existir… también si son de otra clínica»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Privacidad | e2e «un fallo inesperado no devuelve el microchip ni los datos de la mascota»; arquitectura (sin logs) | Pasa |
| OpenAPI (T029) y evento declarado (T004) | e2e «T029: /docs-json documenta los cuatro endpoints…» y «T004: el módulo declara el evento y su routing key» | Pasa |
| **Contrato del evento** | `test/contract/tutor-actualizado.cambio-de-tutor.spec.ts`: igualdad con el ejemplo del contrato, tabla de campos, `motivo`, `mascotaId`, nulos y zona horaria, también el evento que sale de `PATCH` | Pasa (10 de 10) |

#### Pruebas manuales pendientes (con PostgreSQL, RabbitMQ y navegador)
1. Registrar dos mascotas a la vez desde dos pestañas: números consecutivos sin hueco.
2. Registrar una mascota con un microchip ya usado: aviso y el siguiente número sin hueco.
3. Cambiar de tutor y comprobar en `mascota_tutor_historial` y `outbox_evento` la fila nueva; ver el mensaje en `veterinaria.events` con `pacientes.tutor.actualizado`.
4. Editar la misma mascota en dos pestañas: la segunda recibe el aviso de conflicto y se recarga.
5. Con el rol veterinario: ver la ficha y editar, sin «Cambiar tutor».
