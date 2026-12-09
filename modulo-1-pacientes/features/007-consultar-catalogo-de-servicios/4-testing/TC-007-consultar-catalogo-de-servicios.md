### Especificación del caso de prueba: Consultar catálogo de servicios (M1-007)
**Creado**: 2026-12-01  **Enlace a spec/plan**: [spec](../1-functional/consultar_catalogo_de_servicios.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Validación manual con M2 pendiente.

#### Resumen de la prueba

**ID del caso**: TC-007-ConsultarCatalogoDeServicios
**Producto y versión**: M1 Pacientes (backend NestJS) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el servicio `S-M1-02` responde, a recepción, veterinaria y administración, el catálogo de servicios activos (con su duración, si son agendables, el precio informativo y los precios por tamaño) y un servicio por id, exactamente con los campos, tipos, roles, parámetros y errores de `docs/contratos-integracion.md`; que filtra por agendable, categoría y texto; que nunca muestra un servicio archivado ni de otra clínica; y que es de solo lectura.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-007 | Especificación | [consultar_catalogo_de_servicios.md](../1-functional/consultar_catalogo_de_servicios.md) |
| Plan de M1-007 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato del servicio | Contrato entre módulos | `docs/contratos-integracion.md` (raíz), copia en [S-M1-02-consultar-catalogo-de-servicios.md](../2-technical/contracts/S-M1-02-consultar-catalogo-de-servicios.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |
| Servicios y precio base | Feature de la que depende | [TC-002](../../002-gestionar-servicios-y-precio-base/4-testing/TC-002-gestionar-servicios-y-precio-base.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL (el filtro real por clínica, `ILIKE`, `numeric(12,2)` ni el rendimiento). La integración en `test/integration/catalogos/consultar-catalogo-de-servicios.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (6 pruebas).
* M2-004 (el consumidor) no existe todavía: el contrato se prueba del lado proveedor contra el documento de la raíz; no hay prueba con un cliente real.
* La feature no tiene pantalla (la spec no la pide): no hay prueba de navegador.
* Ninguna prueba depende de la fecha ni de la hora reales (el servicio no usa el reloj).

##### Precondiciones
* **Entorno automático**: Node 22, `npm test`, `npm run test:e2e` en el backend.
* **Entorno manual**: PostgreSQL con las migraciones aplicadas, M0 en `localhost:3000`, M1 en `localhost:3001`; usuarios `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA`, `CAJERO` y `AUX_FARMACIA` de M0; dos clínicas; en la primera, 10 servicios (6 agendables activos, 1 agendable archivado y 3 no agendables).

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/contract/s-m1-02.contract.spec.ts` (14), `test/e2e/consultar-catalogo-de-servicios.e2e-spec.ts` (8), `test/e2e/gestionar-servicios-y-precio-base.e2e-spec.ts` (2 de M1-007), `test/unit/catalogos/consultar-catalogo-de-servicios.service.spec.ts` (8), `test/architecture/marca-y-aislamiento.spec.ts` (7 de M1-007); todas pasan. «Pasa» es el resultado real de Jest en la última corrida. La de integración (6) se omite sin `TEST_DATABASE_URL`.

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Agendables: 10 servicios, 6 agendables y 1 archivado; M2 consulta agendables → recibe los 6 activos agendables | contrato «Agendables (T007): dado 10 servicios, 6 agendables activos y 1 archivado, M2 consulta agendable=true y recibe los 6 activos agendables»; e2e «Agendables: agendable=true devuelve solo los agendables con su duración»; unitaria «Agendables: de 10 servicios (6 agendables activos, 1 archivado agendable, 3 no agendables) devuelve los 6»; regla crítica verificada rompiéndola | Pasa |
| US1-2 Servicio archivado: se consulta por id → «El servicio no existe o está archivado» | contrato «Servicio archivado (T008): consultado por id responde 404 SERVICIO_NO_ENCONTRADO con el mensaje del contrato»; e2e «Servicio archivado: deja de aparecer en la lista y por id responde 404…»; unitaria «Servicio archivado: consultado por id es SERVICIO_NO_ENCONTRADO, igual que uno inexistente» | Pasa |
| Caso límite: el precio es informativo, el que se cobra es el congelado | contrato «casos límite (T013): el precio es informativo: refleja el vigente, y el cuerpo no trae versión, estado ni auditoría»; OpenAPI describe el precio como informativo (e2e «/docs-json documenta los dos endpoints…») | Pasa |
| FR-001 Solo servicios activos | unitaria «un servicio archivado no se convierte en vista…»; arquitectura «FR-001: la consulta del catálogo filtra por clínica y solo trae servicios activos y no archivados»; integración «Servicio archivado» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| FR-002 Filtrar por agendable, categoría y texto | unitaria «filtra por categoría y por texto…»; e2e «filtra por categoría y por texto, combinables, sin distinguir mayúsculas»; integración «filtra por categoría y por texto…» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| M1-002 T009: un servicio creado aparece en `GET /api/servicios` | e2e «Crear servicio (T009): …aparece en GET /api/servicios con esos datos» (en `gestionar-servicios-y-precio-base.e2e-spec.ts`) | Pasa |
| M1-002 T021 (parte de M1): un servicio archivado deja de ofrecerse en `GET /api/servicios` y su historial se conserva | e2e «Archivar (T021): … deja de ofrecerse en GET /api/servicios (lista y por id) y su historial de precios se conserva» | Pasa (agenda y atención pendientes de M2-004 y M1-010) |
| SC-001 El 100% de las respuestas cumple el contrato | contrato: «GET /api/servicios: exactamente los campos y tipos del contrato…», «GET /api/servicios/{servicioId}: exactamente los mismos campos y tipos que un item», 401, 403, 404 y 400 con los mensajes del contrato, roles y cabeceras; copia del módulo igual a la raíz; el verificador detecta un campo que falta, uno que sobra y un tipo equivocado | Pasa |
| Seguridad: aislamiento entre clínicas, roles, solo lectura | contrato «errores: 404… de otra clínica», «errores: 403…» (caja, farmacia y superadministrador), e2e «cada clínica ve solo su catálogo…», «es de solo lectura…», «no depende de la sede activa…»; integración «T006 · aislamiento…» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| NFR-001 p95 < 150 ms | integración «NFR-001/T015: p95 < 150 ms con 500 servicios en la clínica y 5.000 en otras» | Pasa con PostgreSQL 16 real el 8-dic-2026. |

##### Verificación de integración y pasos manuales pendientes

| Paso | Acción | Datos | Resultado esperado | Pasa/Falla |
|:---:|---|---|---|:---:|
| 1 | Ejecutar `TEST_DATABASE_URL=… npm test -- integration/catalogos/consultar-catalogo` | PostgreSQL con migraciones | 6 pruebas pasan, p95 < 150 ms | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| 2 | `GET /api/servicios?agendable=true` con el token de recepción | Clínica con 10 servicios (6 agendables activos, 1 archivado) | 200 con 6 items, cada uno con `duracionMin` | [ ] |
| 3 | `GET /api/servicios/{id}` del archivado | Id del archivado | 404 `SERVICIO_NO_ENCONTRADO` «El servicio no existe o está archivado.» | [ ] |
| 4 | `GET /api/servicios` con el token de caja | Usuario `CAJERO` | 403 `PROHIBIDO` | [ ] |
| 5 | Con M2-004 construida: agendar una cita y ver que usa la duración del servicio y no guarda el precio | Servicio de 45 min | La cita reserva 45 min; M2 guarda código, nombre y duración | [ ] |

--------------------------------------------------------------------------------

#### Resultado de la última corrida

Backend: `npm test` 717 pasan, 89 omitidas (integración), 47 de 56 suites; `npm run test:e2e` 298 de 298. Los números salen de la salida de Jest.
