<!-- Feature M2-002 -->
# Especificación de pruebas de Gestionar jaulas y tarifas de estancia

**Caso** TC-002-GestionarJaulasYTarifasDeEstancia  
**Producto** M2 Agenda y Hospitalización v0.1.0  
**Fecha** 2026-12-09  
**Autor** Constructor M2  
**Responsable actual** Orquestación  
**Prioridad** P1  
**Estado** Pruebas locales ejecutadas. Orquestación aplicó la migración ajustada y aprobó los seis casos de jaulas en PostgreSQL (32 de 32 pruebas de integración de Agenda).

[Especificación funcional](../1-functional/gestionar_jaulas_y_tarifas_de_estancia.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Verificar alta, edición, historial y estados de las jaulas por sede. Supertest arranca la aplicación completa con tokens RS256, acceso a datos en memoria y un doble de ocupación. Las pruebas del historial fijan sus instantes. Vitest ejecuta la pantalla con jsdom y `fetch` simulado. La suite Prisma requiere `TEST_DATABASE_URL` y la migración aplicada.

## Flujo y resultados

| Escenario | Acción y resultado esperado | Prueba automática | Resultado real |
|---|---|---|---|
| US1 · Crear jaula | Registrar G-01 en sede A, área General, tamaño máximo Grande y tarifa de 80.000 COP. Queda activa y se ofrece para ingreso. | E2e «Crear jaula» y Vitest «Crear jaula». | Pasan. |
| US1 · Código repetido | Registrar G-01 en A, repetir el alta y permitirla en B. Al editar otra jaula a G-01 en A también responde `JAULA_DUPLICADA`. | E2e «Código repetido». | Pasa con memoria. |
| US1 · Cambio de tarifa | Con la jaula ocupada, cambiar 80.000 a 90.000 COP. El historial conserva ambos importes y la consulta operativa informa la tarifa nueva. | E2e «Cambio de tarifa» y Vitest «Historial». | Pasan la auditoría y la consulta vigentes. El tramo abierto de FR-005 y SC-002 lo verifican M2-012 y M2-014. |
| US2 · Ocupada | Intentar poner fuera de servicio o archivar una jaula con paciente. Responde `JAULA_OCUPADA`. | E2e «Ocupada». | Pasa con doble del puerto. |
| US2 · Fuera de servicio | Poner fuera de servicio una jaula libre. La consulta de disponibles deja de ofrecerla para ingreso o traslado. | E2e «Fuera de servicio». | Pasa. |
| US2 · Reactivar | Reactivar la jaula fuera de servicio. Queda activa y vuelve a la consulta de disponibles. | E2e «Reactivar» y Vitest «Reactivar confirma el cambio». | Pasan. |

## Límites y regresiones

| Caso | Prueba automática | Resultado real |
|---|---|---|
| Cero y escala decimal exacta, con rechazo de tarifas inválidas | E2e «Tarifa cero», «Tarifas inválidas» y unitaria «TarifaNoche». | Pasan. |
| Una jaula archivada conserva su historial en modo de solo lectura. El historial responde 200. Editar y cambiar el estado, incluida la reactivación, devuelven `JAULA_NO_ENCONTRADA`. | E2e «Archivada» y Vitest «Archivar pide confirmación». | Pasan. |
| Una jaula ocupada permite ajustar código, tarifa y categoría. Área y tamaño quedan protegidos. | E2e «Área y tamaño de una jaula ocupada» y Vitest «Una jaula ocupada». | Pasan. |
| Se puede reutilizar el código de una jaula archivada | E2e «Código repetido» e integración «Índice parcial». | Pasan en e2e y en la corrida PostgreSQL de Orquestación. |
| Cambio solo de categoría y cambio solo de código | E2e «Cambio de categoría». | Pasa. El primer cambio genera historial y el segundo conserva el existente. |
| Aislamiento por clínica en listados, escrituras e historial | E2e «Aislamiento» e integración «Aislamiento». | Pasan en e2e y en la corrida PostgreSQL de Orquestación. |
| Reversión al fallar el historial | Unitaria «Si falla el historial» e integración «Historial en la misma transacción». | Pasan en la unitaria y en la corrida PostgreSQL de Orquestación. |
| Dos PUT con la misma versión | E2e «Dos PUT», unitaria «Una pérdida de la carrera» e integración «Dos operaciones Prisma». | Pasan en e2e, unitaria y en la corrida PostgreSQL de Orquestación. |
| Alta en una sede inactiva de la clínica | E2e e integración «Sede inactiva». Se espera `SEDE_NO_ENCONTRADA`. | Pasa e2e y en PostgreSQL. |
| Dos cambios de tarifa en instantes distintos se devuelven del más reciente al más antiguo | E2e e integración «Orden del historial». | Pasa e2e y en PostgreSQL. |
| Repetición del estado vigente y versión vieja | E2e «Repetir el estado vigente». | Pasa. |
| Tamaños en orden y mascota `NO_APLICA` | Unitaria «Compatibilidad de tamaño». | Pasa. |
| Guardia de roles, sede activa y contrato OpenAPI | E2e «Valida sede» y «OpenAPI» y Vitest «El veterinario no tiene acceso». | Pasan. |
| Sede, carga y recarga tras un conflicto o al guardar o cambiar el estado de una jaula que ya no está disponible | Vitest «Muestra el menú», «Un conflicto de versión», «JAULA_NO_ENCONTRADA en PUT», «JAULA_NO_ENCONTRADA en PATCH» y «La pantalla muestra el mensaje de carga fallida». | Pasan. |
| Validación local de código y tarifa. Avisos de la API en el modal de edición y de estado. | Vitest «El modal valida código y tarifa», «El modal muestra el error» para `JAULA_DUPLICADA` y `TARIFA_INVALIDA`, y «JAULA_OCUPADA muestra el mensaje». | Pasan. |

Las rupturas deliberadas y la restauración verificada por SHA-256 se registran en la [implementación](../3-implementation/implementacion.md).

El cierre local de Agenda registró 311 pruebas Jest aprobadas y 33 omitidas en 30 suites aprobadas y 5 omitidas. Las e2e registraron 98 pruebas aprobadas en 5 suites, incluidas las 18 de M2-002. Vitest aprobó 59 pruebas en 9 archivos, incluidas las 15 de la pantalla, al ejecutar `startVitest` con la configuración del proyecto cargada directamente desde Node. El comando `npm test` del frontend quedó bloqueado por permisos de esbuild al resolver `vite.config.ts`.

Orquestación corrió la integración con PostgreSQL tras la vuelta 1: 6 de 6 casos de jaulas y 32 de 32 pruebas de integración de Agenda en 5 suites.

<!-- Feature M2-002 -->
## Tramo de cierre 3

«M2-002 T011» en `registrar-ingreso-a-hospitalizacion.repository.spec.ts` comprueba que el tramo creado después de editar la jaula guarda `90000.00`. Complementa el historial y la conservación de la tarifa anterior en el tramo abierto.

Pruebas omitidas en el cierre local. El orquestador la verificó con `pruebas-reales.ps1` el 17-dic-2026 (agenda 203 de 203) y marcó T011.
