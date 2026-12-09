### Especificación del caso de prueba: Consultar existencias y kardex (M4-004)
**Creado**: 2026-12-04  **Enlace a spec/plan**: [spec](../1-functional/consultar_existencias_y_kardex.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Navegador pendiente.

#### Resumen de la prueba

**ID del caso**: TC-004-ConsultarExistenciasYKardex
**Producto y versión**: M4 Farmacia e Inventario (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M4
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el auxiliar de farmacia ve las existencias de su sede por producto y por lote (la existencia disponible suma los lotes no vencidos, incluidos los negativos y «sin lote»; los vencidos se muestran aparte y no suman; los lotes salen en orden FEFO), que consulta el kardex de un producto por fechas (máximo un año) y lote con tipo, origen, cantidad y saldo, y que las dos pantallas siguen a la sede activa al cambiarla sin recargar.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M4-004 | Especificación | [consultar_existencias_y_kardex.md](../1-functional/consultar_existencias_y_kardex.md) |
| Plan de M4-004 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos en memoria: no ejercitan PostgreSQL (índices, rendimiento, aislamiento con la base). La integración en `test/integration/inventario/consultar-existencias-y-kardex.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (4 pruebas).
* Las salidas por atención, dispensación y venta (M4-007 a M4-010) y los ajustes (M4-005) aún no existen: las pruebas siembran esos movimientos y los lotes vencidos o negativos en el almacén en memoria.
* La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real.

##### Precondiciones
* **Entorno automático**: `npm test` y `npm run test:e2e` en el backend; `npm test` en `frontend/`. Los tokens se firman en la prueba con un par RSA generado al vuelo; el reloj es fijo (`2026-12-04T15:30:00Z`, 10:30 del 4 de diciembre en Bogotá) y en las pruebas de zona se usan otros instantes fijos.
* **Entorno manual**: PostgreSQL con migraciones aplicadas, M0 en `localhost:3000`, M4 en `localhost:3004` y el frontend en `localhost:5174`; usuarios `AUX_FARMACIA` y `ADMIN_CLINICA` de M0 con dos sedes.
* **Datos de prueba**: amoxicilina con lotes `AMX-A` (vence 2026-12-31) y `AMX-B` (2027-03-31), un lote vencido y uno en −3; gasas sin lote (`SIN-LOTE`); un mínimo de 50 para amoxicilina.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/consultar-existencias-y-kardex.e2e-spec.ts` (13), `test/unit/inventario/consultar-existencias-y-kardex.service.spec.ts` (18), `test/unit/inventario/consultas-infraestructura.spec.ts` (4), `frontend/src/pages/inventario/ConsultarExistenciasYKardexPage.test.tsx` (8) y `frontend/src/pages/inventario/CambioDeSede.test.tsx` (5). «Pasa» es el resultado real de Jest/Vitest en la última corrida: backend 445 pasan y 50 omitidas (integración); e2e 149 de 149 (13 son de esta feature); frontend (Vitest) 89 de 89 (13 son de esta feature).

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Existencias: dos lotes → existencia = suma de los no vencidos, mínimo y lotes en orden FEFO | e2e «Existencias: amoxicilina con dos lotes…» (incluye una entrada nueva que se refleja); unitaria «con lotes vigentes, negativos y vencidos…»; dominio «suma los lotes no vencidos…»; frontend «lista productos con mínimo, existencia disponible y lotes…» | Pasa |
| US1-2 Negativa: lote con −3 señalado y resta de la existencia | e2e «Negativa…»; frontend (marca «Negativo: ajustar» y muestra −3) | Pasa |
| US1-3 Vencido: se lista aparte, señalado, y no suma | e2e «Vencido…»; unitarias «soloBajoMinimo… (un lote vencido no la sube)»; frontend (sección «Vencidos (no suman)») | Pasa |
| US2-1 Kardex: entradas, salidas y dispensación (RX-000045) con tipo, origen, cantidad y saldo del lote | e2e «Kardex: entradas y una dispensación del mes…»; unitaria «devuelve los movimientos del más antiguo al más reciente…»; frontend «kardex: por defecto del primer día del mes a hoy…» | Pasa |
| Caso límite: existencia = no vencidos con negativos y `SIN-LOTE`; vencidos aparte | e2e «Existencia (caso límite)…» (vence hoy suma; vencido ayer no); dominio «el día del vencimiento todavía sirve…»; unitaria «“vencido” usa el día local de la clínica…» (reloj fijo a las 22:00 en Bogotá) | Pasa |
| Caso límite: el kardex abarca como máximo un año | e2e «Un año (caso límite)…» (365 días sí, 366 no); dominio «acepta un rango de hasta 365 días y rechaza 366» | Pasa |
| FR-001 filtros (texto, categoría, bajo mínimo) y paginación | e2e «filtros: texto, categoría y bajo mínimo…»; unitarias «filtra por texto y categoría…»; frontend «filtra por texto, categoría y bajo el mínimo…» | Pasa |
| FR-002 kardex por fechas y lote; usuario y hora en la zona de la clínica | e2e «Kardex filtrado por fechas y por lote; paginado»; unitarias «los días son locales…», «filtra por lote y no mezcla sedes»; adaptador «filtra por clínica, sede, producto y rango…»; frontend (hora con offset, «Usted», «Sistema») | Pasa |
| FR-003 señalar negativos y vencidos | e2e (campos `negativo` y `vencido`); frontend | Pasa |
| Producto inexistente, de otra clínica o archivado en el kardex → 404; datos inválidos → 400 | e2e «Kardex de un producto inexistente…»; «Un año…»; unitaria «rango de más de un año…» | Pasa |
| Roles y sede (`AUX_FARMACIA`, `ADMIN_CLINICA`; sin sede o sede ajena → 403; sin token → 401) | e2e «roles y sede…»; unitaria «sede ajena…»; frontend «un veterinario no ve la pantalla» | Pasa |
| Aislamiento entre clínicas y sedes | e2e «solo se ven los lotes de la sede activa…»; unitaria «solo lotes de la sede activa…»; adaptadores (`where` con `clinicaId` y `sedeId`); arquitectura; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| SC-001 el saldo de cada lote es la suma de sus movimientos | e2e «SC-001…»; integración «SC-001 y existencias…» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| NFR-001 rendimiento: p95 < 300 ms con 3.000 productos | integración «NFR-001: existencias con 3.000 productos responde con p95 < 300 ms» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| OpenAPI | e2e «/docs-json documenta las 2 rutas…» | Pasa |
| Cambio de sede sin recargar (corrección del orquestador) | frontend `CambioDeSede.test.tsx`: existencias pide con la sede nueva; el layout no se remonta (mismo nodo, una sola consulta de clínica y sedes); el kardex abierto se cierra; entradas pide con la sede nueva, vuelve a la primera página y cierra el detalle; la respuesta tardía no pisa; suscripción | Pasa |

##### Reglas críticas comprobadas rompiéndolas
Ver la sección 8 de `implementacion.md`: «los vencidos no suman», «un año como máximo», «el día del vencimiento todavía sirve», «la pantalla reacciona al cambio de sede» y «la respuesta tardía no pisa a la nueva» hacen fallar sus pruebas cuando se rompen.

#### Pruebas manuales pendientes
1. **Verificado**. Migraciones aplicadas con `prisma migrate deploy`. La integración en `test/integration/inventario/consultar-existencias-y-kardex.repository.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (4 pruebas).
2. Con M0 y M4 vivos: registrar una entrada, abrir «Existencias y kardex», ver el lote y su vencimiento; abrir el kardex y ver la entrada con su saldo.
3. Con un usuario de dos sedes: cambiar la sede en la barra lateral estando en «Existencias y kardex» y en «Entradas de mercancía» y comprobar que la lista cambia sin recargar la página.
