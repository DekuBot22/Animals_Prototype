### Especificación del caso de prueba: Gestionar servicios y precio base (M1-002)
**Creado**: 2026-11-30  **Enlace a spec/plan**: [spec](../1-functional/gestionar_servicios_y_precio_base.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Navegador pendiente.

#### Resumen de la prueba

**ID del caso**: TC-002-GestionarServiciosYPrecioBase
**Producto y versión**: M1 Pacientes (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el administrador de una clínica mantiene el catálogo de servicios clínicos (código único entre los no archivados, duración, categoría de impuesto, precio base y precios por tamaño como decimales exactos), que cada cambio de precio queda en el historial con su valor anterior, el nuevo, quién y cuándo, y que archivar es definitivo y no borra nada.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-002 | Especificación | [gestionar_servicios_y_precio_base.md](../1-functional/gestionar_servicios_y_precio_base.md) |
| Plan de M1-002 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL, el índice único parcial, los CHECK, `numeric(12,2)` ni el rollback real. La integración en `test/integration/catalogos/gestionar-servicios-y-precio-base.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (11 pruebas).
* La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real (SSO y CORS).
* Los escenarios «Precio por tamaño» (atención de un perro grande), «Atención en borrador» y la parte «deja de ofrecerse en agenda y atención» de «Archivar» dependen de M1-009/M1-010 (atención y línea congelada) y M2-004 (agenda). Aquí se comprueba la parte propia: el dato que esas features consumen (precio base, precios por tamaño, activo, archivado) y la regla `resolverPrecio`.

##### Precondiciones
* **Entorno automático**: Node 22, `npm test` y `npm run test:e2e`; frontend con `npm test` en `frontend/`.
* **Entorno manual**: PostgreSQL con migraciones aplicadas, M0 en `localhost:3000`, M1 en `localhost:3001` y el frontend en `localhost:5171`; usuario `ADMIN_CLINICA` de M0.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/gestionar-servicios-y-precio-base.e2e-spec.ts` (33, todas pasan; 2 son de M1-007: T009 y T021 sobre `GET /api/servicios`) y `test/unit/catalogos/` (87 de M1-002: 51 de dominio, 24 del caso de uso y 12 de adaptadores, todas pasan). «Pasa» es el resultado real de Jest/Vitest en la última corrida: backend 428 pasan y 43 omitidas (integración); e2e 128 de 128; frontend (Vitest) 87 de 87 (38 son de esta feature).

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Crear servicio: «Consulta general», 30 min, 60.000, general, agendable → queda activo y aparece en el catálogo | e2e «Crear servicio: dado un código que no existe…»; unitaria «Crear servicio: queda activo y aparece en el catálogo»; frontend «Crear servicio: envía los datos con el importe como texto…» | Pasa (el listado es `GET /admin/servicios`; además e2e «Crear servicio (T009): … aparece en GET /api/servicios con esos datos», de M1-007) |
| US1-2 Precio por tamaño: un perro grande usa el precio de GRANDE; un tamaño sin precio propio usa el precio base | e2e «Precio por tamaño: un baño con precios por tamaño los guarda…» (resuelve con `PreciosPorTamano.resolverPrecio` sobre lo que entrega la API); unitarias «PreciosPorTamano (FR-005)» | Pasa (la línea de la atención la congela M1-009/M1-010) |
| US1-3 Código repetido: «Ya existe un servicio con ese código» | e2e «Código repetido: se rechaza con 409 CODIGO_SERVICIO_DUPLICADO…»; frontend «Código repetido: muestra «Ya existe un servicio con ese código»…» | Pasa |
| US2-1 Cambio de precio: de 60.000 a 65.000 queda una entrada con ambos valores, quién y cuándo | e2e «Cambio de precio: de 60.000 a 65.000 queda una entrada…»; unitaria «Cambio de precio: queda una entrada con ambos valores, quién y cuándo»; frontend «Cambio de precio: el historial muestra anterior, nuevo, quién y cuándo en la zona de la clínica» | Pasa |
| US2-2 Atención en borrador: al finalizar después del cambio la línea se congela con 65.000 | e2e «Atención en borrador: tras el cambio el catálogo ya entrega 65.000…» | Pasa (parte «finalizar» pendiente de M1-009/M1-010) |
| US2-3 Archivar: deja de ofrecerse; el historial lo conserva | e2e «Archivar: deja de ofrecerse (no sale en el catálogo), no se borra y el historial de precios se conserva»; frontend «Archivar: pide confirmación (es definitivo)…» | Pasa (e2e «Archivar (T021): … deja de ofrecerse en GET /api/servicios (lista y por id)…», de M1-007; la parte «agenda y atención» sigue pendiente de M2-004 y M1-010) |
| Caso límite: las estancias de hospitalización no son servicios de M1 | e2e «Las estancias de hospitalización no son servicios de M1…» (no hay categoría de hospitalización) | Pasa |
| Caso límite: una cirugía nace con «requiere consentimiento»; se puede cambiar | e2e «Un servicio de cirugía se crea marcado…»; unitaria «una cirugía nace con requiere consentimiento…»; frontend «Un servicio de cirugía nace marcado como «requiere consentimiento»; se puede cambiar» | Pasa |
| Caso límite: un precio 0 es válido | e2e «Un precio 0 es válido (control gratuito)…»; unitaria «un precio 0 es válido» | Pasa |
| Caso límite: archivar es definitivo | e2e «Archivar es definitivo: no se archiva ni se edita otra vez…»; «un archivado no se vuelve a activar…»; unitaria «Archivar: deja de estar en el catálogo… no se puede archivar ni editar otra vez» | Pasa |
| Caso límite: el código es único solo entre los no archivados | e2e «El código es único solo entre los no archivados…»; unitaria «el código de un servicio archivado queda libre…»; integración (índice parcial) | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| FR-002 validaciones (duración 5–480 en múltiplos de 5, precio, categorías, código) | e2e «FR-002: duración de 5 a 480…» y «FR-002: un precio negativo, con más de 2 decimales…»; unitarias del dominio; frontend «los datos inválidos se marcan en cada campo sin llamar al servidor» | Pasa |
| FR-003 solo un cambio de precio deja historial; el más reciente primero | e2e «un cambio de precios por tamaño también queda en el historial…»; unitarias del caso de uso | Pasa |
| NFR-001 auditabilidad y atomicidad (el historial va en la misma transacción) | e2e «NFR-001: si el historial falla a mitad del cambio, el precio no cambia…»; unitaria «el cambio de precio y su historial son atómicos…» | Pasa |
| NFR-002 decimales exactos | e2e «NFR-002: los importes viajan como texto con 2 decimales…»; unitarias de `PrecioBase`; arquitectura «NFR-002…»; frontend `importes.test.ts` | Pasa |
| SC-001 el 100% de los cambios de precio queda en el historial | e2e «SC-001: el 100% de los cambios de precio queda en el historial…» (10 ediciones, 6 cambian el precio, 6 entradas encadenadas) | Pasa |
| SC-002 el 0% de lo ya registrado cambia por editar el catálogo | e2e «SC-002: editar el catálogo solo escribe servicio e historial…»; arquitectura «FR-004: el acceso a datos de servicios solo toca servicio y su historial» | Pasa (con atenciones reales, M1-009/M1-010) |
| Aislamiento entre clínicas, roles, sede y concurrencia | e2e «el mismo código en otra clínica no es un duplicado, y cada clínica ve solo lo suyo»; «solo ADMIN_CLINICA…»; «no depende de la sede activa»; «Editar con una versión vieja → 409»; «Archivar con una versión vieja → 409»; frontend «solo el administrador ve la pantalla…» y los dos casos de conflicto de versión | Pasa |
| Catálogo: filtros, archivados y paginación | e2e «el catálogo se filtra por texto y categoría, incluye archivados solo si se pide y se pagina»; frontend «los filtros llegan al servidor…», «pagina…» | Pasa |
| OpenAPI | e2e «/docs-json documenta los 5 endpoints de M1-002…» | Pasa |

##### Rompiendo reglas a propósito
Cambio de precio sin historial (condición cambiada): fallaron 5 unitarias y 6 e2e. Precio con 3 decimales aceptado: fallaron 1 unitaria y 1 e2e. Guardado sin `archivadoEn: null` en el `where`: fallaron 1 unitaria del adaptador y 1 de arquitectura. Todas restauradas (ver [implementacion.md](../3-implementation/implementacion.md#7-reglas-críticas-verificadas-rompiéndolas-a-propósito)).

#### Pruebas manuales pendientes
1. **Verificado**. Migraciones aplicadas con `prisma migrate deploy`. La integración en `test/integration/catalogos/gestionar-servicios-y-precio-base.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (11 pruebas).
2. Entrar por M0 (SSO), abrir «Servicios y tarifas», crear «CONS-GEN», intentar crearlo otra vez, cambiar el precio a 65.000 y abrir «Historial»; archivarlo y crear uno nuevo con el mismo código.
3. Con dos pestañas abiertas, editar el mismo servicio en ambas para ver el aviso de conflicto de versión.
4. Cuando existan M1-009/M1-010 y M2-004: verificar que un archivado no se ofrece en agenda ni atención, y que una atención finalizada conserva su precio tras cambiarlo en el catálogo.
