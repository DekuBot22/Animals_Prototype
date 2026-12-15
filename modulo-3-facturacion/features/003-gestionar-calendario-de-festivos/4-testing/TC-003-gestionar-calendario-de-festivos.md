<!-- Feature M3-003 -->
# Casos de prueba del calendario de festivos

**TC-003-gestionar-calendario-de-festivos** · 14 de diciembre de 2026 · Animals Prototype, Facturación y Caja 0.1.0 · Autor Codex · Revisión de Orquestación · P1.

**Estado** En revisión. En M3 pasaron 349 pruebas de 392 con 43 omitidas y 162 de 162 e2e. Las 26 e2e del calendario pasaron. El orquestador verificó el 14-dic-2026 la integración con PostgreSQL 16 (M3: 42 de 42; esta suite: 7 de 7) y la pantalla con Vitest (61 de 61).

## Objetivo y referencias

Comprobar que cada clínica mantiene sus fechas y que las modificaciones afectan los cálculos posteriores. Véanse la [especificación](../1-functional/gestionar_calendario_de_festivos.md), el [plan](../2-technical/plan.md) y la [implementación](../3-implementation/implementacion.md).

## Prerrequisitos y entorno

Cada e2e usa la aplicación completa con adaptadores en memoria, una clínica nueva y un administrador sin sede activa en Bogotá. El reloj fiscal está fijado al 1 de enero de 2027 a las 04:30 UTC. El calendario de pruebas y recargos comparten el mismo acceso a datos. La ruta base es `/admin/festivos`. Las pruebas de aceptación están en `test/e2e/gestionar-calendario-de-festivos.e2e-spec.ts` con el nombre de cada caso.

## Flujos de aceptación

| Caso y prueba | Pasos y datos | Resultado esperado | Resultado observado |
|---|---|---|---|
| US1.1 Cargar año | Consultar 2027 vacío, enviar POST a `/cargar-colombia` para 2027 y listar. | 18 creados y 0 existentes. Lista ordenada con Reyes Magos el 11 de enero. | Pasa. Las 18 filas son calculadas y 2026 sigue vacío. |
| US1.2 Sin duplicados | Cargar 2027, guardar el listado y repetir la carga. | 0 creados y 18 existentes. | Pasa. Se mantienen los mismos ids y datos. |
| US1.3 Festivo propio | Enviar POST con 2027-07-20 y « Fiesta local ». Cargar 2027, quitar el manual y recargar. | 201 con nombre recortado y origen MANUAL. La primera carga conserva la fila y la última repone la fecha. | Pasa. Se crean 17 y luego 1. |
| US1.4 Fecha repetida | Tras cargar 2027, agregar el 20 de julio. | 409 FESTIVO_DUPLICADO con «Ya existe un festivo en esa fecha.» | Pasa con el código y mensaje indicados. |
| US1.5 Quitar festivo | Cargar 2027, configurar FESTIVO al 25 % para urgencias y simular el 25 de diciembre a las 23:30 de Bogotá. Borrar Navidad, simular, recargar y repetir. | 204 al borrar. Primero 25 %, después sin recargo y finalmente 25 %. | Pasa. El resultado anterior conserva 25 %. Relectura de cargos pendiente de M3-004. |

## Límites, controles y errores

| Caso | Pasos y expectativa | Prueba y resultado |
|---|---|---|
| NFR-001 y SC-001 | Comparar cada nombre y fecha con las listas literales entregadas, incluidos los lunes y las fechas pascuales. | Unitarias «calendario oficial» en `gestionar-calendario-de-festivos.service.spec.ts`. 18 de 18 en 2026 y 18 de 18 en 2027, 100 %. |
| Pascua y coincidencias | Comparar Pascua de 2024, 2025, 2038 y 2100. Recorrer los años permitidos y cargar dos veces 2025. | «Pascua gregoriana», «Las 18 celebraciones» y «En 2025», pasan. El 30 de junio aparece una sola vez. |
| Validación | Omitir año, fraccionarlo o exceder límites. Probar campos extra, fecha imposible, nombre vacío o largo y fechas extremas. | E2E «Año inválido», «El cuerpo exige», «Devuelve detalles» y «Admite fechas», pasan. 400 con el código previsto y detalles de alta. |
| BR-001 y permisos | Usar id ajeno, inválido, inexistente o borrado. Acceder sin sesión o como cajero. Consultar `/docs-json`. | E2E «Id inválido», «Solo ADMIN_CLINICA» y «OpenAPI», pasan. 404 indistinguible, 401 y 403. |
| Adaptador | Verificar sentencia parametrizada, conteo real del doble y condiciones de clínica y fecha con y sin transacción. | `prisma-festivo.repository.spec.ts`, pasa con dobles. Las [rupturas](../3-implementation/implementacion.md#rupturas-controladas) detectan ambos defectos. |
| PostgreSQL | Con migraciones y TEST_DATABASE_URL, comprobar aislamiento, auditoría y coincidencia de 2025. Lanzar pares de cargas, altas y borrados. Verificar 18 creados en total en 2027, 201/409 y 204/404. Leer en la transacción, revertir y repetir US1.5 con el servicio. | `test/integration/configuracion/gestionar-calendario-de-festivos.repository.spec.ts`. Pasan 7 de 7 con PostgreSQL. |
| Pantalla | Abrir como administrador a las 04:30 UTC del 1 de enero. Ver 2026 en Bogotá. Cambiar año, cargar, agregar, cancelar y confirmar el retiro. Provocar duplicado, desaparición, errores de campo y de carga. Probar el acceso como cajero. | `GestionarCalendarioDeFestivosPage.test.tsx`. Pasa en Vitest. La ruptura de la recarga ante duplicado falla, como debe. |

**Severidad crítica** Fuga entre clínicas o cambio de cargos registrados. **Mayor** Día incorrecto, duplicación o recargo equivocado. **Menor** Defecto de presentación que permite completar el flujo.
