<!-- Feature M3-011 -->
# Casos de prueba de «Abrir y cerrar caja»

**TC-011-abrir-y-cerrar-caja** · 15 de diciembre de 2026 · Animals Prototype, Facturación y Caja 0.1.0 · Autor Codex · Revisión de Orquestación · US1 P1 y US2 P2.

**Parcial.** Los cinco escenarios pasan en memoria. En M3 pasaron 760 de 856 pruebas de Jest, con 96 omitidas, y 242 de 242 e2e. Pendientes PostgreSQL, Vitest y Vite.

## Objetivo y referencias

Verificar una caja abierta por cajero en la clínica, cierres propios con arqueo íntegro y consulta administrativa por días locales, sede y cajero. Ver [especificación](../1-functional/abrir_y_cerrar_caja.md), [plan](../2-technical/plan.md) e [implementación y rupturas](../3-implementation/implementacion.md).

## Prerrequisitos y entorno

La aplicación NestJS completa verifica tokens de prueba con las dos sedes de Ana Pérez y un segundo cajero. El reloj fija la medianoche de Bogotá del 1 de enero de 2027. Los importes viajan como texto. En [las e2e](../../../test/e2e/abrir-y-cerrar-caja.e2e-spec.ts), un doble entrega 250.000 en efectivo. M3-012 conecta la aplicación con los movimientos de la sesión. Cada escenario vuelve a comenzar con el almacén vacío.

## Flujos de aceptación

| Caso y prueba e2e | Pasos y datos | Resultado esperado | Resultado observado |
|---|---|---|---|
| US1.1 «Abrir» | Consultar sin sesión y abrir con 100.000 en la sede 1. | 409 CAJA_NO_ABIERTA, luego 201 y sesión ABIERTA de Ana con versión 1. | Pasa. La consulta sin sede devuelve la apertura, pagos, totales y esperado. |
| US1.2 «Doble apertura» | Intentar abrir en sede 2 con otra abierta en sede 1. | 409 CAJA_YA_ABIERTA y una sola fila. | Pasa en memoria, incluido el mensaje. Concurrencia pendiente. |
| US1.3 «Cerrar» | Base 100.000, pagos 250.000 y contado 345.000. | Esperado 350.000, diferencia −5.000, cierre y versión 2. | Pasa. Conserva totales y observaciones recortadas. Puede abrir otro turno. |
| US1.4 «Cerrada» | Repetir el cierre con la versión anterior. | 409 SESION_CAJA_CERRADA antes del conflicto de versión. | Pasa con el mensaje del plan. |
| US2.1 «Arqueos» | Consultar como administrador del 25 al 31 de diciembre con dos cierres y una apertura del 1 de enero. Modificar el doble de pagos. | Dos cierres en orden descendente, nombre, sede, horas, base, esperado, contado, diferencia, totales originales y observaciones. | Pasa. Los filtros y la página sin fechas distinguen el turno abierto con arqueo nulo. |

## Límites, controles y errores

| Prueba | Resultado |
|---|---|
| [Unitarias de dominio y servicio](../../../test/unit/caja/abrir-y-cerrar-caja.service.spec.ts) | Pasan límites de decimal, negativos, medios en cero, víspera y mismo día, prioridad de errores, identidad de transacción y fallo del resumen. Las tres rupturas detectadas constan en la implementación. |
| E2e de dos cajeros, turno anterior y devoluciones | Pasan dos aperturas en una sede, 403 al cerrar una ajena, cierre del turno anterior y esperado −50.000 con diferencia 50.000. |
| E2e de permisos, datos y OpenAPI | Pasan autenticación y roles de las cuatro rutas, sede solo al abrir, errores del plan, observaciones de 500 caracteres, filtros, paginación y ejemplos de /docs-json. |
| [Integración](../../../test/integration/caja/abrir-y-cerrar-caja.repository.spec.ts) | Pendiente con TEST_DATABASE_URL. Se esperan 201 y 409 en aperturas concurrentes, 200 y 409 en cierres, todos los cierres completos, rechazo de cierre sin arqueo, aislamiento en las cuatro operaciones y filtros por día, sede y cajero. |
| Vitest de App, AbrirYCerrarCajaPage y ArqueosDeCajaPage | Pendiente. Cubre menú, bloqueo sin sede, apertura, turno anterior, cierre, conflicto de versión, reintento, sesiones abiertas y cerradas, nombres de sede, filtros y vacío. TypeScript y formato pasan. |

## Defectos y riesgos

El comportamiento del índice parcial, el bloqueo y el CHECK requiere PostgreSQL. La medición de SC-001 en SQL y la ruptura del índice siguen pendientes. El cobro y la devolución reales corresponden a M3-012.

## Casos de auditoría

| Prueba | Resultado |
|---|---|
| bloqueo-sesion.spec.ts, apertura, bloqueo, actual y listado | Pasan los tres controles de SQL, incluida la detección de la pérdida de FOR UPDATE. |
| abrir-y-cerrar-caja.service.spec.ts, observaciones vacías | Pasa. Se envía null al cierre. |
| abrir-y-cerrar-caja.e2e-spec.ts, fecha extrema | Pasan `desde` y `hasta` con 9999-12-31, 400 DATOS_INVALIDOS y su campo. Al aceptar indebidamente ambos límites, los dos casos detectaron el 200. |
| abrir-y-cerrar-caja.repository.spec.ts, Arqueos filtrados | Pendiente en PostgreSQL. Se excluye 2026-12-31T04:59:59Z y se incluye un segundo después al consultar el 31 en Bogotá. |
| AbrirYCerrarCajaPage.test.tsx, reintento | Pendiente en Vitest. Se conservan el contado y las observaciones y se envía la versión 2. |

<!-- Feature M3-008 -->
<!-- Feature M3-012 -->
## Fechas y arqueos con movimientos

- Pasa la e2e «fecha histórica de Bogotá en desde». Comprueba el 200 para `desde=1800-01-01`.
- Pasan las unitarias de `prisma-pago.repository.spec.ts` con el cliente del cierre y los filtros de clínica y sesión. Las de `registrar-pago.service.spec.ts` rechazan el desbordamiento del esperado o la diferencia por una centésima y los importes negativos fuera de rango.
- Pasan en `registrar-pago.e2e-spec.ts` el arqueo del pago mixto con devolución de tarjeta y la sesión que queda abierta al exceder el tope. La integración «Cerrar» de M3-012 queda para PostgreSQL con base 100000, efectivo 250000 y contado 345000. Debe dar esperado 350000 y diferencia −5000. También quedan los dos órdenes de cierre y pago y la devolución en otra caja.

<!-- Feature M3-012 -->
Pasa «Mi caja admite el máximo y rechaza una centésima de exceso» en `abrir-y-cerrar-caja.service.spec.ts`. Con 9999999999.99 más 0.01, la consulta devuelve 400 DATOS_INVALIDOS. La e2e de desbordamiento verifica el mismo detalle que el cierre y la recuperación tras devolver el pago.
