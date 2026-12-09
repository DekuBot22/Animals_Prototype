<!-- Feature M4-011 -->
# Implementación de M4-011 · Consultar alertas de stock y vencimiento

[Especificación](../1-functional/consultar_alertas_de_stock_y_vencimiento.md) · [Plan](../2-technical/plan.md) · [Casos de prueba](../4-testing/TC-011-consultar-alertas-de-stock-y-vencimiento.md)

## Mapa de archivos

Las rutas parten de `modulo-4-farmacia/`.

| Capa | Archivos | Cobertura |
| --- | --- | --- |
| Dominio | `src/domain/model/inventario/{alerta,configuracion-alertas}.ts` | FR-001 a FR-003. Clasificación, conteo, fechas de calendario y validación de días y versión. Stock bajo reutiliza `consolidarExistencia` y `estaBajoMinimo` de M4-004, y vencimiento reutiliza `Lote.estaVencidoEl`. |
| Puertos | `src/domain/ports/in/inventario/consultar-alertas-de-stock-y-vencimiento.use-case.ts`, `src/domain/ports/out/inventario/{alertas,configuracion-alertas}.repository.port.ts` | Consulta, resumen y lectura y cambio de configuración. Los candidatos de inventario se consultan por clínica y sede y la configuración por clínica. |
| Aplicación | `src/application/services/inventario/consultar-alertas-de-stock-y-vencimiento.service.ts` | FR-001 a FR-003, BR-001. Toma la clínica y su zona horaria del actor, comprueba la sede y calcula hoy con el puerto de reloj. Aplica el filtro y controla los conflictos de versión. |
| HTTP y configuración | `src/infrastructure/adapters/in/http/inventario/consultar-alertas-de-stock-y-vencimiento.{controller,dto}.ts`, `src/infrastructure/config/inventario.module.ts` | Expone `GET /api/alertas`, `GET /api/alertas/resumen`, `GET /admin/configuracion-alertas` y `PUT /admin/configuracion-alertas`. Documenta roles, cabeceras, ejemplos y errores en `/docs`. |
| Persistencia | `src/infrastructure/adapters/out/persistence/inventario/prisma-{alertas,configuracion-alertas}.repository.ts`, `prisma/schema.prisma`, `prisma/migrations/20261204001100_consultar_alertas_de_stock_y_vencimiento/migration.sql` | Filtra candidatos en PostgreSQL y guarda una configuración por clínica. La migración trae restricciones de días y versión e índices parciales para negativos y mínimos positivos. |
| Interfaz | `frontend/src/api/alertas.ts`, `frontend/src/pages/inventario/{ConsultarAlertasDeStockYVencimientoPage.tsx,ConsultarAlertasDeStockYVencimiento.module.css,alertas-etiquetas.ts,RegistrarAjusteDeInventario.tsx}` | FR-001 y FR-003. Lista por tipo, conserva la fecha civil que devuelve el servidor y ofrece la baja y el ajuste desde el formulario existente de M4-005. El administrador guarda los días en Alertas. |
| Navegación | `frontend/src/{App.tsx,lib/roles.ts}`, `frontend/src/components/layout/{AppLayout.tsx,AppLayout.module.css,IndicadorDeAlertas.tsx}` | FR-002. Registra `/inventario/alertas` para auxiliar y administrador, y obtiene el total con el resumen de la sede activa. |
| Soporte de pruebas | `test/support/{alertas-memoria,app-inventario,app-dispensacion}.ts` | Usa almacenes comunes para simular los puertos de alertas y configuración. La app de dispensación importa `InventarioModule` indirectamente y necesitaba ambos dobles para arrancar. |

## Recorrido

1. Al entrar en Alertas, la pantalla pide los datos de `useSedeActiva` y el menú pide el resumen de esa sede. El guard acepta a `AUX_FARMACIA` y `ADMIN_CLINICA` y requiere `X-Sede-Id`. Si cambia la sede, se descartan respuestas anteriores y se cierra el ajuste que estuviera abierto.
2. Para stock bajo, una consulta `$queryRaw` suma con `SUM` y `GROUP BY` los saldos vigentes por producto, clínica y sede. `HAVING` selecciona los productos activos con mínimo positivo y suma estrictamente inferior al mínimo. La misma sentencia trae los lotes con saldo solo de esos candidatos para que `alertaDeStockBajo` recalcule lo que se muestra. Para las alertas de lote se leen los negativos y los positivos no técnicos cuya fecha esté dentro del corte. El indicador cuenta los mismos tipos de alerta que muestra la lista.
3. «Dar de baja» abre el ajuste de M4-005 con lote, motivo `VENCIMIENTO` y cantidad preseleccionados. Tras guardar se recalculan lista y resumen. Los eventos de M4-007 y M4-010 modifican el mismo inventario consultado por las alertas.
4. El administrador lee y cambia los días por clínica. El primer guardado crea la versión 1. Las siguientes escrituras actualizan con clínica y versión en la misma sentencia. Si hay conflicto, la pantalla muestra el mensaje del servidor y vuelve a leer la configuración y las alertas.

## Decisiones de diseño y de implementación por confirmar

- «Por vencer» incluye hoy y el último día del aviso. «Vencido» exige vencimiento anterior a hoy. Ambos requieren saldo positivo y fecha de vencimiento. El negativo de cualquier lote, incluido `SIN-LOTE`, se informa como «Existencia negativa». Un producto archivado puede generar alertas de lote.
- Para stock bajo solo se consideran productos activos con mínimo mayor que cero. La existencia se obtiene con la regla de M4-004 que ya usan las consultas de M4-004 y M4-006. Los vencidos quedan fuera de esa suma y un lote que vence hoy todavía es vigente.
- La configuración inicial de 60 días se presenta con versión 0 y admite el primer cambio con versión omitida o 0. La lista ordena por tipo, fecha de vencimiento, producto y lote. Un filtro vacío equivale a omitirlo. Si se envía una versión, debe ser un entero.
- Las alertas se recalculan al consultar. El indicador vuelve a consultar tras un ajuste o cambio de días y al cambiar de sede o ruta.
- **Decisión de diseño (por confirmar con el equipo)**. La prueba de NFR-001 ejecuta `ANALYZE` en `producto`, `producto_sede` y `lote` tras la carga y antes de medir, para reproducir las estadísticas que mantiene autovacuum en producción. Con 3.000 productos, 1.500 mínimos y 6.000 lotes, el orquestador midió `candidatosStockBajo` en **1.516 ms** con bucles anidados sin estadísticas y en **6,7 ms** con un Hash Join e índice único tras `ANALYZE`. El límite de la prueba es p95 < 400 ms.

## Índices parciales

`idx_lote_negativo` e `idx_producto_sede_con_minimo` son SQL manual deliberado de la migración `20261204001100_consultar_alertas_de_stock_y_vencimiento`. Deben conservarse. El motor de Prisma 5.22 excluye los índices parciales al describir PostgreSQL, por lo que esta diferencia con `schema.prisma` queda fuera de la comparación de `prisma migrate diff` y `prisma migrate dev`. [Consulta de índices del motor de Prisma 5.22](https://github.com/prisma/prisma-engines/blob/605197351a3c8bdd595af2d2a9bc3025bca48ea2/schema-engine/sql-schema-describer/src/postgres/indexes_query.sql#L10-L13)

La consulta agregada usa las mismas claves de clínica y sede del índice parcial de mínimos positivos y las claves de clínica, sede y producto del índice único de lotes.

## Pruebas y rupturas verificadas

En `modulo-4-farmacia`, `npm test -- --runInBand alerta` ejecuta las pruebas unitarias y recoge la de integración si está configurada. `npm run test:e2e -- --runInBand consultar-alertas-de-stock-y-vencimiento` ejecuta la app NestJS con reloj fijo y acceso a datos en memoria. En `frontend/`, las pruebas de `ConsultarAlertasDeStockYVencimientoPage` e `IndicadorDeAlertas` cubren la pantalla, el cambio de sede y el indicador.

| Regla alterada temporalmente | Prueba que falló | Fallo observado |
| --- | --- | --- |
| Cambiar `<=` por `<` en el límite de «Por vencer» | Unitaria «por vencer: vence hoy (0 días) y exactamente en 60 días entran» | Desapareció `N60` con 60 días. |
| Omitir el filtro por tipo en la clasificación de lotes | E2e «filtro por tipo» | La consulta `VENCIDO` devolvió también el lote negativo y dos por vencer. |
| Calcular siempre con los 60 días por defecto | E2e «Escenario «Días»» | Después de guardar 90, faltaron `N61` y `N90`. |
| Cambiar `>=` por `>` en el vencimiento de la suma SQL de stock bajo | Unitaria «stock bajo: una consulta agregada por clínica y sede devuelve solo candidatos y sus lotes» | La aserción del filtro SQL falló porque la consulta alterada excluía el día de vencimiento. |

Cada ruptura provocó un fallo de aserción. Los archivos se restauraron byte por byte antes de correr las suites definitivas.

## Totales de la corrida final

**Jest · `npm test -- --maxWorkers=2`**

```text
Test Suites: 13 skipped, 59 passed, 59 of 72 total
Tests:       110 skipped, 852 passed, 962 total
```

**Jest e2e · `npm run test:e2e -- --maxWorkers=2`**

```text
Test Suites: 14 passed, 14 total
Tests:       323 passed, 323 total
```

**Vitest · API con la configuración del proyecto**

```text
 Test Files  16 passed (16)
      Tests  143 passed (143)
```

## Verificación pendiente

La migración está escrita y el esquema pasa `prisma validate`. Con `TEST_DATABASE_URL` apuntando a una base de pruebas con las migraciones aplicadas, queda por ejecutar `test/integration/inventario/consultar-alertas-de-stock-y-vencimiento.repository.spec.ts` para verificar la paridad SQL y dominio, aislamiento, restricciones, concurrencia y NFR-001 (p95 inferior a 400 ms con 3.000 productos). La comprobación de M4-007 y M4-010 usa consumidores reales con canal simulado. Los errores de negocio usan el contrato HTTP. El filtro global transforma las excepciones inesperadas del acceso a datos en `422 ERROR_INESPERADO`.
