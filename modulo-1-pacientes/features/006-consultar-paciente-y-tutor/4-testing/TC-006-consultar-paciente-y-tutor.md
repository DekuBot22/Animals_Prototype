### Especificación del caso de prueba: Consultar paciente y tutor (M1-006)
**Creado**: 2026-11-30  **Enlace a spec/plan**: [spec](../1-functional/consultar_paciente_y_tutor.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. M2, M3 y navegador pendientes.

#### Resumen de la prueba

**ID del caso**: TC-006-ConsultarPacienteYTutor
**Producto y versión**: M1 Pacientes (backend NestJS) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el servicio `S-M1-01` responde, a recepción, veterinaria, caja y administración, la búsqueda de pacientes (por mascota, tutor, microchip o historia, sin tildes ni mayúsculas), la ficha resumida con estado y alertas y los datos de contacto y facturación del tutor, exactamente con los campos, tipos, roles y errores de `docs/contratos-integracion.md`; que nunca expone datos clínicos ni datos de otra clínica; y que es de solo lectura.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-006 | Especificación | [consultar_paciente_y_tutor.md](../1-functional/consultar_paciente_y_tutor.md) |
| Plan de M1-006 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato del servicio | Contrato entre módulos | `docs/contratos-integracion.md` (raíz), copia en [S-M1-01-consultar-paciente-y-tutor.md](../2-technical/contracts/S-M1-01-consultar-paciente-y-tutor.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL (el SQL de la búsqueda, `f_sin_tildes`, el índice `idx_mascota_busqueda_trgm` de la migración `20261201000600`, el aislamiento con los JOIN reales ni el rendimiento). La integración en `test/integration/registro/consultar-paciente-y-tutor.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (5 pruebas).
* M2-003 y M3-009 (los consumidores) no existen todavía: el contrato se prueba del lado proveedor contra el documento de la raíz; no hay prueba con un cliente real.
* Ninguna prueba depende de la fecha ni de la hora reales (el servicio no usa el reloj).

##### Precondiciones
* **Entorno automático**: Node 22, `npm test`, `npm run test:e2e` en el backend.
* **Entorno manual**: PostgreSQL con las migraciones aplicadas (incluida `20261201000600_consultar_paciente_y_tutor`), M0 en `localhost:3000`, M1 en `localhost:3001`, frontend en `localhost:5171`; usuarios `RECEPCIONISTA`, `VETERINARIO`, `CAJERO`, `ADMIN_CLINICA` y `AUX_FARMACIA` de M0; dos clínicas con tutores y mascotas (Luna, de Ana Pérez, CC 1082345678, con alergia a penicilina).

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/contract/s-m1-01.contract.spec.ts` (13), `test/e2e/consultar-paciente-y-tutor.e2e-spec.ts` (14), `test/unit/registro/consultar-paciente-y-tutor.service.spec.ts` (35), `test/unit/registro/pacientes-infraestructura.spec.ts` (3), `test/architecture/marca-y-aislamiento.spec.ts` (7 de M1-006); todas pasan. «Pasa» es el resultado real de Jest/Vitest en la última corrida. La integración pasó con PostgreSQL 16 real el 8-dic-2026 (5 pruebas).

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Búsqueda: Luna (tutor Ana Pérez, CC 1082345678), M2 busca «10823» → recibe Luna con su tutor | e2e «Búsqueda: dado Luna (tutor Ana Pérez, CC 1082345678), cuando M2 busca «10823», recibe Luna con su tutor»; unitaria «Búsqueda: «10823» (documento del tutor) trae a Luna con su tutor (escenario 1)»; contrato «GET /api/pacientes: exactamente los campos y tipos…» | Pasa |
| US1-2 Ficha con alertas: Luna con alergia a penicilina → la respuesta incluye la alerta | e2e «Ficha con alertas: dado que Luna tiene alergia a penicilina…»; unitaria «Ficha con alertas…(escenario 2)»; contrato «GET /api/pacientes/{mascotaId}: exactamente los campos y tipos (alertas, sin alertas…)» | Pasa |
| US1-3 Mascota de otra clínica → «La mascota no existe en la clínica», como si no existiera | e2e «Mascota de otra clínica: responde «La mascota no existe en la clínica», como si no existiera» (el cuerpo del 404 es igual al de un id inexistente); unitarias «Mascota de otra clínica…(escenario 3)» y «SC-002: … no se expone»; contrato «errores: 404 con el código y el mensaje del contrato…»; regla crítica verificada rompiéndola | Pasa |
| US1-4 Datos de facturación: M3 consulta al tutor → documento, dirección y correo vigentes | e2e «Datos de facturación: dado que M3 va a facturar, cuando consulta al tutor, recibe documento, dirección y correo vigentes» (tras editar al tutor); unitaria «Datos de facturación…(escenario 4)»; contrato «GET /api/tutores/{tutorId}: exactamente los campos y tipos…» | Pasa |
| Caso límite: las mascotas «Fallecida» aparecen en la búsqueda con su estado | e2e «T016: las mascotas FALLECIDA aparecen en la búsqueda y en la ficha con su estado»; unitarias «las mascotas FALLECIDA aparecen con su estado» y «una fallecida se consulta con su estado»; contrato (la fila FALLECIDA cumple el contrato); frontend «muestra mascota, tutor y estado; una fallecida aparece como «Fallecida»…» | Pasa |
| Caso límite: la búsqueda devuelve como máximo 100 resultados por página | e2e «T017: la búsqueda devuelve como máximo 100 resultados por página» (105 mascotas: 100 y 5; 101 es `DATOS_INVALIDOS`); unitaria «la paginación inválida es DATOS_INVALIDOS; el máximo son 100 por página» | Pasa |
| FR-001 roles | contrato «roles: recepción, veterinaria, caja y administración consultan los tres endpoints» y «errores: 403 PROHIBIDO…» (AUX_FARMACIA y SUPERADMIN); e2e «FR-001: sin sede activa funciona…»; frontend «recepción, veterinaria, caja y administración ven «Pacientes»; el auxiliar de farmacia no entra» | Pasa |
| FR-002 buscar sin tildes ni mayúsculas por mascota, tutor, documento, microchip e historia | e2e «FR-002: busca por nombre de mascota, nombre del tutor, microchip y número de historia, sin tildes ni mayúsculas» y «un texto con comodines (% _) se busca literalmente…»; unitarias «FR-002: por …» (5); infraestructura «filtra por clinica_id…, enlaza el texto…»; integración «Búsqueda: sin tildes ni mayúsculas…» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| `q` de menos de 2 caracteres | contrato «errores: 400 … BUSQUEDA_MUY_CORTA…»; unitarias «… es BUSQUEDA_MUY_CORTA y no consulta» (6); frontend «con menos de 2 caracteres avisa sin llamar»; regla crítica verificada rompiéndola | Pasa |
| FR-003 estado y alertas en la ficha | e2e (ficha de Luna y de la fallecida); contrato (alertas `{tipo, texto}` con las tres clases y sin alertas) | Pasa |
| FR-004 sin datos clínicos | contrato «FR-004: la ficha no expone datos clínicos ni la versión interna ni la auditoría»; arquitectura «FR-004/solo lectura…» | Pasa |
| BR-001 solo una copia mínima; la fuente de verdad sigue en M1 | e2e «Datos de facturación…» (el dato vigente se lee en el momento); contrato (solo los campos mínimos del documento) | Pasa |
| NFR-001 rendimiento p95 < 200 ms | integración «NFR-001/T019: p95 < 200 ms con 20.000 mascotas y el índice trigram de la mascota» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| NFR-002 compatibilidad (agregar no rompe, quitar exige `v2`) | contrato «la prueba detecta un campo que falta, uno que sobra y un tipo equivocado» y los tres endpoints con el conjunto exacto de campos del documento; un campo agregado o quitado obliga a actualizar el documento y la prueba | Pasa |
| SC-001 el 100% de las respuestas cumple la consulta | contrato (los tres endpoints, con y sin datos opcionales, y los errores 400, 401, 403 y 404 con el texto del documento) | Pasa |
| SC-002 el 0% de las consultas expone datos de otra clínica | e2e «SC-002: ninguna consulta expone datos de otra clínica (búsqueda por nombre, documento y microchip, ficha y tutor)»; unitarias de `FichaResumidaPaciente`; integración «Aislamiento (T006, SC-002)…» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| T028 de M1-003: el tutor deja de aparecer en búsquedas por mascota tras transferir | e2e «T028 (M1-003): tras transferir a Luna de Ana a Carlos, Ana deja de aparecer…» y «…un tutor cuya única mascota falleció solo aparece con ella como FALLECIDA…»; integración «T028 (M1-003)…» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Solo lectura | e2e «solo lectura: las tres consultas no escriben ni publican nada»; arquitectura «FR-004/solo lectura: ningún código de la feature escribe…» | Pasa |
| Cabeceras del contrato | contrato «las cabeceras del contrato (Authorization, X-Modulo-Cliente, X-Correlacion-Id) se aceptan y la correlación se conserva»; e2e OpenAPI | Pasa |
| OpenAPI (T018) | e2e «SC-001/T018: /docs-json documenta los tres endpoints con roles, cabeceras y errores» | Pasa |
| Copia del contrato igual a la raíz | contrato «la copia de features/006/.../contracts tiene los mismos endpoints, campos, roles y errores» | Pasa |
| Privacidad | infraestructura «un fallo de la base no repite el texto buscado ni los datos de la consulta»; arquitectura (sin logs) | Pasa |
| Migración | arquitectura «NFR-001: la expresión de búsqueda de la mascota es idéntica en el código y en el índice…»; `prisma validate` con motores simulados; integración «NFR-001/T019: p95 < 200 ms con 20.000 mascotas y el índice trigram de la mascota» | Pasa con PostgreSQL 16 real el 8-dic-2026. |

#### Pruebas manuales pendientes (con PostgreSQL, M2, M3 y navegador)
1. **Verificado**. Migraciones aplicadas con `prisma migrate deploy`. La integración en `test/integration/registro/consultar-paciente-y-tutor.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (5 pruebas).
2. Con cada rol (recepción, veterinaria, caja, administración), llamar `GET /api/pacientes?q=10823` y `GET /api/pacientes/{id}` de Luna y ver la alerta de penicilina; con el auxiliar de farmacia, 403.
3. Transferir a Luna a otro tutor (M1-004) y buscar por el nombre del tutor anterior: ya no aparece; por el nuevo, sí.
4. Con dos clínicas, pegar el id de una mascota de la otra clínica en `/api/pacientes/{id}`: 404 «La mascota no existe en la clínica».
5. Cuando existan M2-003 y M3-009: agendar y facturar consultando por `S-M1-01` con el token del usuario, y comprobar que un fallo de M1 llega como `424 PACIENTES_NO_DISPONIBLE`.

<!-- Feature M1-006 -->
## Tramo de cierre 3

En «NFR-001/T019» se mantienen la siembra de 20.000 mascotas, las 40 consultas, el p95 inferior a 200 ms y la comprobación del índice trigram. El límite de Jest pasa a 120 s para el caso completo. Se omitió la repetición local sin `TEST_DATABASE_URL`. Se conserva el resultado anterior del orquestador.
