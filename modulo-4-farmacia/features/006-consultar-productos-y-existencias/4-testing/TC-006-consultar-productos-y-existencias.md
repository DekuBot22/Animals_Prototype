### Especificación del caso de prueba: Consultar productos y existencias (M4-006)
**Creado**: 2026-12-04  **Enlace a spec/plan**: [spec](../1-functional/consultar_productos_y_existencias.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Verificación manual pendiente.

#### Resumen de la prueba

**ID del caso**: TC-006-ConsultarProductosYExistencias
**Producto y versión**: M4 Farmacia e Inventario (backend NestJS) v0.1.0
**Autor**: constructor M4
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que M4 ofrece a otros módulos (M1-008, M3-007) y al formulario de entradas el servicio `S-M4-01`: productos activos con su precio base, categoría de impuesto y existencia en la sede indicada, con los lotes no vencidos en orden FEFO (los agotados o negativos al final), sin ofrecer archivados ni vencidos, solo a los cuatro roles del contrato y con exactamente los campos, tipos y errores de `docs/contratos-integracion.md`.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M4-006 | Especificación | [consultar_productos_y_existencias.md](../1-functional/consultar_productos_y_existencias.md) |
| Plan de M4-006 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato S-M4-01 | Contrato de integración | [S-M4-01](../2-technical/contracts/S-M4-01-consultar-productos-y-existencias.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL (aislamiento con la base, índices, rendimiento). La integración en `test/integration/inventario/consultar-productos-y-existencias.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (3 pruebas).
* Los lotes vencidos, en 0 o negativos se siembran en el almacén en memoria porque los movimientos que los producen (ajustes, salidas) son de M4-005 y M4-007 a M4-010.
* M3-007 todavía no existe: la compatibilidad con un consumidor real se comprobó solo con M1-008.

##### Precondiciones
* **Entorno automático**: `npm test`, `npm run test:e2e` y, en `frontend/`, `npm test`. Los tokens se firman en la prueba con un par RSA generado al vuelo; el reloj es fijo (`2026-12-04T15:30:00Z`, 10:30 del 4 de diciembre en Bogotá).
* **Entorno manual**: PostgreSQL con migraciones aplicadas, M0 en `localhost:3000`, M4 en `localhost:3004` y un usuario de cada rol del contrato con dos sedes.
* **Datos de prueba**: amoxicilina (medicamento, `1500.50`, impuesto `GENERAL`) con lotes `AMX-A` (vence 2026-12-31, 20), `AMX-B` (2027-03-31, 60), `AMX-CERO` (en 0) y `AMX-VIEJO` (vencido, 9); gasas sin lote (100); vacuna con un lote en −2.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/consultar-productos-y-existencias.e2e-spec.ts` (14), `test/contract/s-m4-01.contract.spec.ts` (18), `test/unit/inventario/consultar-productos-y-existencias.service.spec.ts` (16), `test/unit/inventario/lotes-de-sede-infraestructura.spec.ts` (3) y `frontend/src/pages/inventario/RegistrarEntradaDeMercanciaPage.test.tsx` (13, 3 nuevas). «Pasa» es el resultado real de Jest/Vitest en la última corrida: backend 558 pasan y 62 omitidas (integración y las de base de datos); e2e 188 de 188; frontend (Vitest) 104 de 104.

| Escenario, caso límite o requisito | Prueba automática | Resultado |
|---|---|---|
| Escenario 1 «Búsqueda»: dos lotes vigentes y uno vencido, M1 busca «amox» | e2e «Escenario «Búsqueda»…» (cuerpo completo, el vencido no aparece, el detalle es igual al item); unitarias «Búsqueda…» y «FR-002: la existencia suma…»; contrato «lotes: nunca incluye vencidos…» | Pasa |
| Escenario 2 «Lote agotado»: lote vigente con 0 al final | e2e «Escenario «Lote agotado»…»; unitaria «Lote agotado…»; contrato «lotes: nunca incluye vencidos; los de cantidad 0 o negativa van al final» | Pasa |
| Escenario 3 «Otra sede»: sede que no es del usuario | e2e «Escenario «Otra sede»…» (lista, detalle y sin cabecera de sede); unitaria «Otra sede…»; contrato «403 SEDE_NO_PERMITIDA…» | Pasa |
| Escenario 4 «No existe»: producto de otra clínica | e2e «Escenario «No existe»…» (también inexistente y id mal formado); unitaria «No existe…»; contrato «404 PRODUCTO_NO_ENCONTRADO…» | Pasa |
| Caso límite «Los productos archivados no aparecen» (y M4-002 T026) | e2e «Caso límite «Los productos archivados no aparecen»…» (lista, `q`, categoría, «solo con existencia», detalle 404; el lote y el kardex se conservan); unitaria «Los productos archivados no aparecen…»; contrato (404 de un archivado) | Pasa |
| Caso límite «Máximo 100 resultados por página» | e2e «Caso límite «Máximo 100 resultados por página»…» (100 válido con 105 productos, 101, 0, texto y `pagina=0` dan 400); unitaria «Máximo 100 resultados por página…»; contrato «400 DATOS_INVALIDOS…» | Pasa |
| FR-001 cuatro roles | e2e «FR-001…» (los cuatro, 403 `PROHIBIDO` a otro rol, 401 sin token o vencido); contrato «roles…» y «403 PROHIBIDO…» | Pasa |
| FR-002 existencia de la sede y lotes no vencidos en FEFO, agotados o negativos al final | e2e «FR-002: la existencia de la sede…» (negativos, SIN-LOTE, vence hoy, otra sede) y «FR-002 (coherencia con M4-004)…»; unitarias de dominio (4) y «vencido se decide con el día local…» | Pasa |
| FR-003 filtros por texto, categoría y solo con existencia | e2e «FR-003…»; unitarias «FR-003…» y «solo con existencia recorre todos…» | Pasa |
| FR-004 importes como texto decimal | e2e «FR-004…»; contrato «el detalle responde lo mismo…» (tipos `decimal`) | Pasa |
| BR-001 solo lectura | e2e «BR-001…» (nada cambia y no hay rutas de escritura); unitaria «BR-001…»; adaptador «BR-001…» | Pasa |
| NFR-001 p95 < 200 ms | integración «NFR-001: con 3.000 productos la lista responde con p95 < 200 ms» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| NFR-002 agregar campos no rompe el contrato | e2e «NFR-002…» (campos exactos); contrato «la prueba detecta…»; validador real de M1-008 sobre respuestas reales de M4 (corrida manual, ver abajo) | Pasa |
| SC-001 el 100% de las respuestas cumple el contrato | Contrato: 18 pruebas sobre lista, detalle, producto sin lote, existencia negativa y lote en 0 | Pasa |
| Compatibilidad con M1-008 | Contrato «lo que M1-008 acepta…» (3) | Pasa |
| Aislamiento entre clínicas | e2e «Escenario «No existe»…»; unitaria «solo se ven los lotes de la sede…»; adaptador (`where` con `clinicaId` y `sedeId`); arquitectura; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| OpenAPI | e2e «T017: /docs-json documenta las 2 rutas…» | Pasa |
| Formulario de entradas con `GET /api/productos` (M4-003 T020) | Frontend «productos del formulario: GET /api/productos…» (3) | Pasa |

##### Reglas críticas comprobadas rompiéndolas
Ver la sección 7 de `implementacion.md`: los vencidos que se ofrecen, los archivados que no se excluyen y el formulario que vuelve a `/admin/productos` hacen fallar sus pruebas.

##### Corrida manual de compatibilidad con M1-008 (ejecutada)
Se volcaron respuestas reales de M4 (lista de tres productos y detalle de uno con existencia negativa) y se pasaron por `productoDisponibleDesde`, `resultadoDeBusquedaDesde` y `problemasDeProducto` de M1 (solo lectura, ejecutados fuera del proyecto): sin errores.

#### Pruebas manuales pendientes
1. **Verificado**. Migraciones aplicadas con `prisma migrate deploy`. La integración en `test/integration/inventario/consultar-productos-y-existencias.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (3 pruebas).
2. Con M0, M4 y el frontend vivos: entrar como auxiliar de farmacia, abrir «Entradas de mercancía» y comprobar que el formulario lista los productos de la sede activa y registra la entrada.
3. Con M1 y M4 vivos: buscar «amox» desde la atención y comprobar precio, impuesto y lotes en FEFO.
