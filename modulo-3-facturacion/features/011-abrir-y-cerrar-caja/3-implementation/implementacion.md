<!-- Feature M3-011 -->
# Implementación de «Abrir y cerrar caja»

[Especificación](../1-functional/abrir_y_cerrar_caja.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Casos de prueba](../4-testing/TC-011-abrir-y-cerrar-caja.md)

## Archivos por capa

Rutas desde `modulo-3-facturacion/`.

| Capa | Archivos | Cobertura |
|---|---|---|
| Dominio | `src/domain/model/caja/sesion-caja.ts`, `src/domain/errors/{caja-no-abierta,caja-ya-abierta,sesion-caja-cerrada,sesion-caja-no-encontrada,valor-invalido}.error.ts` | FR-001 a FR-003. Importes, medios, prioridad de errores y arqueo con decimal.js. El filtro global traduce los errores tipados. |
| Puertos | `src/domain/ports/in/caja/abrir-y-cerrar-caja.use-case.ts`, `src/domain/ports/out/caja/{sesion-caja.repository,pagos-de-sesion}.port.ts` | FR-001 a FR-004. Cuatro operaciones, persistencia y resumen de pagos por clínica y sesión. |
| Aplicación | `src/application/services/caja/abrir-y-cerrar-caja.service.ts` | FR-001 a FR-004. Identidad y sede del contexto, reloj, zona, filtros, paginación y transacción de cierre. |
| HTTP y configuración | `src/infrastructure/adapters/in/http/caja/abrir-y-cerrar-caja.controller.ts`, `src/infrastructure/config/caja.module.ts` | T003, T014 a T016, T020 y T024. DTO, roles, sede, ejemplos, errores y registro de adaptadores. CajaModule ya estaba en la aplicación. |
| Persistencia | `prisma/schema.prisma`, `prisma/migrations/20261219000000_abrir_y_cerrar_caja/migration.sql`, `src/infrastructure/adapters/out/persistence/caja/prisma-sesion-caja.repository.ts` | NFR-001 y SC-001. Índice único parcial, bloqueo, coherencia de estado y campos del cierre, totales JSONB, consulta paginada. |
| Pagos | `src/infrastructure/adapters/out/persistence/caja/prisma-pagos-de-sesion.ts` | M3-012 sustituye el adaptador neutro en `caja.module.ts`. Calcula pagos, devoluciones y neto por medio, clínica y sesión. |
| Pantallas | `frontend/src/{App.tsx,lib/roles.ts,api/caja.ts}`, `frontend/src/pages/caja/{AbrirYCerrarCajaPage,ArqueosDeCajaPage,TotalesCaja}.tsx` | US1, US2 y casos límite. Carga, errores, reintento, recarga por versión, importes negativos y horas locales. |
| Pruebas | `test/support/caja.ts`, `test/unit/caja/abrir-y-cerrar-caja.service.spec.ts`, `test/e2e/abrir-y-cerrar-caja.e2e-spec.ts`, `test/integration/caja/abrir-y-cerrar-caja.repository.spec.ts`, `frontend/src/App.test.tsx`, `frontend/src/pages/caja/{AbrirYCerrarCajaPage,ArqueosDeCajaPage}.test.tsx` | Escenarios, errores, concurrencia, aislamiento, OpenAPI, rutas y formularios. |

## Recorrido

1. La apertura exige CAJERO y sede. El importe llega como texto, se valida y se normaliza a dos decimales. El INSERT usa el índice de clínica y cajero para resolver la carrera entre sedes. Si no retorna fila, se responde 409 CAJA_YA_ABIERTA.
2. La consulta actual busca por clínica y cajero. Si recibe 409 CAJA_NO_ABIERTA, la pantalla muestra la apertura y exige sede para enviarla. Con sesión, compara el día local de apertura con el día del reloj y presenta los pagos y el esperado.
3. El cierre valida contado, versión y observaciones. Dentro de la transacción, valida el UUID, bloquea la fila de la clínica y comprueba pertenencia, estado y versión. Lee los pagos con la misma transacción. El esperado suma la base y los pagos en efectivo y resta las devoluciones en efectivo. El contado menos el esperado da la diferencia. PostgreSQL guarda el arqueo completo, la hora y la nueva versión. Una consulta posterior de arqueos lee el cierre guardado, aunque cambie el resumen de pagos.
4. El administrador consulta aperturas de la clínica en el intervalo desde la primera medianoche local hasta la medianoche siguiente al último día, sin incluir esta última. La consulta filtra también por cajero y sede. La pantalla consulta las sedes activas de M0 con el cliente existente. No se publican ni consumen eventos.

## Decisiones y límites

Las ocho decisiones de Orquestación figuran en las Notes del plan. No hay dependencias nuevas.

**Decisión de implementación (por confirmar)**. El movimiento mínimo del puerto incluye `pagoId`, `tipo`, `medio` y `valor`, siguiendo el modelo de M3-012. En aperturas simultáneas de distintos cajeros, el id descendente desempata horas iguales al paginar. El filtro de cajero ofrece los de la página y admite un identificador escrito. Si una sede no aparece entre las activas se conserva su identificador en el listado.

<!-- Feature M3-008 -->
<!-- Feature M3-012 -->
**Arqueo y fechas.** El cierre consulta los movimientos con su propia transacción. La devolución cuenta en la caja de quien devuelve. Antes de guardar, `calcularArqueo` comprueba el valor absoluto del esperado y de la diferencia con decimal.js. Si alguno supera 9999999999.99 responde 400 DATOS_INVALIDOS en `efectivoContado` con «El arqueo excede el importe máximo permitido.» y conserva la sesión abierta. Los filtros de arqueos usan `limiteFecha` y traducen un RangeError del inicio o del día siguiente a 400 con su campo.

## Cómo probar

En M3, sin las URL externas, ejecutar en serie `npm run typecheck`, `npm run lint`, `npx --no-install prettier --check "src/**/*.ts" "test/**/*.ts"`, el control de formato de frontend, `npx prisma validate` con DATABASE_URL ficticia, `npx jest --runInBand`, `npx jest --config ./test/jest-e2e.json --runInBand` y `npm run build`. Pasaron 760 de 856 en Jest con 96 omitidas y 242 de 242 en e2e. En frontend pasaron `npx --no-install prettier --check "src/**/*.{ts,tsx}"` y `npx --no-install tsc --noEmit`. Con React y jsdom en Node se comprobó el flujo sin sede, apertura, aviso de turno anterior, cierre y filtros con red simulada.

Orquestación debe aplicar las migraciones en una base aislada y ejecutar con TEST_DATABASE_URL `npx jest --runInBand --runTestsByPath test/integration/caja/abrir-y-cerrar-caja.repository.spec.ts`. La prueba crea clínicas aleatorias y elimina sus sesiones. Quedan pendientes los dos comandos de frontend `npm test` y `npm run build` con Vitest y Vite.

## Rupturas controladas

Se alteró `src/domain/model/caja/sesion-caja.ts` por separado, se ejecutó cada prueba con Jest en serie y se restauraron los bytes en un bloque de limpieza. Todas las rupturas fallaron y la suite restaurada pasó.

| Ruptura comprobada | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| Restar la base en el esperado. Falló «el adaptador neutro entrega los cuatro medios en cero y el esperado admite devoluciones superiores al efectivo». | `782eeac1d6143aa9124e6c95303acd0f8dbed664632ec1220956c781d8745f36` | `a3adb5d2d51c7788323764b8394574ad08bbac98cb1d9d560b327195304f8a57` | `782eeac1d6143aa9124e6c95303acd0f8dbed664632ec1220956c781d8745f36` |
| Quitar la comprobación del titular. Fallaron «cierre con otro cajero» y «no permite cerrar una sesión abierta de otro cajero con la versión correcta». | `782eeac1d6143aa9124e6c95303acd0f8dbed664632ec1220956c781d8745f36` | `71eec64cc26ff86f10830b889d9d2db02e369de2a8b427f98dd3e972a0a1afb0` | `782eeac1d6143aa9124e6c95303acd0f8dbed664632ec1220956c781d8745f36` |
| Evaluar la versión antes del estado. Falló «cierre con cerrada antes de versión». | `782eeac1d6143aa9124e6c95303acd0f8dbed664632ec1220956c781d8745f36` | `6fb8beac9fcfbd1b59221bbc1aab7306daa1786e7c6eca9d6ca102049ecfc1f0` | `782eeac1d6143aa9124e6c95303acd0f8dbed664632ec1220956c781d8745f36` |

### Ruptura pendiente para Orquestación con PostgreSQL

En una base desechable con las migraciones aplicadas, verificar primero «NFR-001». Quitar solo el índice con `DROP INDEX uq_sesion_caja_abierta` y repetir la prueba. Debe fallar la expectativa de una respuesta 201, una 409 CAJA_YA_ABIERTA y una sola fila abierta. Sin el índice, ON CONFLICT pierde la restricción que necesita. Recrear el índice con la sentencia exacta de la migración y verificar que vuelve a pasar. No editar la migración.

## Correcciones de auditoría de M3-011

En `test/unit/caja/bloqueo-sesion.spec.ts` se reconstruye el SQL de Prisma para comprobar la apertura con ON CONFLICT parcial por clínica y cajero, el bloqueo por clínica e id y los filtros de la sesión actual, la página y el conteo. En `abrir-y-cerrar-caja.service.ts` los dos límites rechazan 9999-12-31 antes de calcular el fin exclusivo y el cierre guarda null tras recortar una observación vacía. El 400 de entrada precede a existencia, titularidad, estado y versión, como indican las Notes. Prisma format y validate con URL ficticia conservaron el esquema al comparar sin espacios.

En «Mi caja» el conflicto recarga el esperado y la versión conservando los dos campos. El reintento de Vitest y el borde inferior de Bogotá en PostgreSQL quedan para Orquestación. Las siguientes pruebas detectaron las rupturas por separado.

| Ruptura detectada | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| Quitar FOR UPDATE en prisma-sesion-caja.repository.ts | `b70ed884219773193b9e9457d0713aef134a69d7230d709935bcb67c5ab49895` | `ad76bd9da492109d9f1278e8809a84cce6837943add7cbb76078d1db670d5044` | `b70ed884219773193b9e9457d0713aef134a69d7230d709935bcb67c5ab49895` |
| Guardar cadena vacía en el cierre | `20bb3250919355de651f25db89c260c67e1d8a493c3f54182d33f648773ae8b6` | `29a27408987e044c2b98c1c17c7ceef5dbe33c2d9c284efc198c04689dd8c921` | `20bb3250919355de651f25db89c260c67e1d8a493c3f54182d33f648773ae8b6` |
| Quitar el rechazo de 9999-12-31 en `limite-fecha.ts`. En arqueos falló «fecha extrema en desde» con 200. `hasta` conservó el 400 al calcular el día siguiente. | `3BBEA0D717375F0C37F81AFA34DFA021CF9520AF9D5F6DC952C8227937D2C4C8` | `959C31FB2F196D4F36E1BC220F34E5C4CC8B3CCEE7502F473F26387EE3EFED4D` | `3BBEA0D717375F0C37F81AFA34DFA021CF9520AF9D5F6DC952C8227937D2C4C8` |
| Permitir la fecha extrema en arqueos devolviendo el inicio de 9999-12-31 para ambos límites en `limite-fecha.ts`. Fallaron «fecha extrema en desde» y «fecha extrema en hasta» con 200 en lugar de 400. | `3BBEA0D717375F0C37F81AFA34DFA021CF9520AF9D5F6DC952C8227937D2C4C8` | `A5189ED7D488636496086BE8152714E427746540C5BDE2822BC58BFCA55B3A6F` | `3BBEA0D717375F0C37F81AFA34DFA021CF9520AF9D5F6DC952C8227937D2C4C8` |

<!-- Feature M3-012 -->
La consulta «Mi caja» y el cierre comparten en `sesion-caja.ts` la validación del esperado. La diferencia conserva el mismo tope. Véanse las rupturas de auditoría de M3-012.
