<!-- Feature M3-002 -->
<!-- Feature M3-003 -->
# Implementación de Recargos nocturno y festivo

## Actualización de M3-003

M3-003 reemplazó `CalendarioSinFestivos` por `PrismaFestivoRepository`, que consulta la fecha local y la clínica en la transacción recibida.

`recargos.service.ts` conserva un `Intl.DateTimeFormat` por zona. En Bogotá, el sábado a las 23:30 sigue sin recargo dominical y las 00:30 están dentro de la franja 00:00–01:00. Las dos unitarias pasaron y detectaron, respectivamente, el día UTC y el ciclo h24. Las [huellas de las rupturas](../../003-gestionar-calendario-de-festivos/3-implementation/implementacion.md#rupturas-controladas) incluyen ambas restauraciones.

`ConfigurarRecargosPage.tsx` usa `fieldset` y `legend` para nombrar las categorías y enlaza la ayuda o el error mediante `aria-describedby`. La prueba de datos inválidos comprueba el nombre, el estado y la descripción del grupo. Falta repetir Vitest tras este cambio.

[Especificación](../1-functional/configurar_recargos.md) · [Plan](../2-technical/plan.md) · [Casos de prueba](../4-testing/TC-002-configurar-recargos.md)

## Archivos por capa

Las rutas parten de `modulo-3-facturacion/`.

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `src/domain/model/configuracion/{regla-recargo,calculadora-recargo}.ts`, `src/domain/errors/recargo-invalido.error.ts` | FR-001 a FR-003 y BR-001. Tipos, invariantes, horario y selección del mayor. Reutiliza los decimales comunes y el error de porcentaje de M3-001. |
| Puertos | `src/domain/ports/in/configuracion/configurar-recargos.use-case.ts`, `src/domain/ports/out/configuracion/{regla-recargo.repository,calendario-festivos}.port.ts` | FR-001 a FR-004. Administración, reglas por clínica y calendario por fecha local. |
| Aplicación | `src/application/services/configuracion/{configurar-recargos,recargos}.service.ts` | FR-001 a FR-004 y NFR-001. Versión, fecha local, transacción y simulación. |
| HTTP | `src/infrastructure/adapters/in/http/configuracion/{configurar-recargos.controller,recargos.dto}.ts`, `src/infrastructure/config/configuracion.module.ts` | FR-001, FR-002 y FR-004. Autorización, OpenAPI, validación y registro de puertos. Exporta el servicio de FR-003. |
| Persistencia | `prisma/schema.prisma`, `prisma/migrations/20261215000000_configurar_recargos/migration.sql`, `src/infrastructure/adapters/out/persistence/configuracion/{prisma-regla-recargo,prisma-festivo}.repository.ts` | FR-001 a FR-003. Unicidad, aislamiento, auditoría, concurrencia y calendario de M3-003. |
| Pantalla | `frontend/src/{App.tsx,lib/roles.ts,lib/hora-recargo.ts,api/recargos.ts,pages/configuracion/ConfigurarRecargosPage.tsx}` | FR-001, FR-002 y FR-004. Dos formularios, errores de campo, recarga y simulación local. |
| Pruebas | `test/support/{configuracion-fiscal,recargos}.ts`, `test/unit/configuracion/configurar-recargos.service.spec.ts`, `test/e2e/configurar-recargos.e2e-spec.ts`, `test/integration/configuracion/configurar-recargos.repository.spec.ts`, `frontend/src/pages/configuracion/ConfigurarRecargosPage.test.tsx` | Escenarios, controles y limitaciones del TC-002. |

## Recorrido

1. El controlador exige `ADMIN_CLINICA` sin sede activa. GET no siembra datos. PUT separa la versión y valida el cuerpo junto con el tipo. Los errores de forma incluyen el campo. Las horas iguales y las listas vacías o repetidas dan `RECARGO_INVALIDO`. Los porcentajes se validan como texto y se normalizan a dos decimales.
2. La creación usa `createMany` con `skipDuplicates` sobre la clave única de clínica y tipo. La edición usa `updateMany` con clínica, tipo y versión e incrementa la versión en la misma sentencia. Cero filas afectadas produce 409. Las funciones de auditoría de M3-001 obtienen `now()` de PostgreSQL en la transacción. Prisma transporta las horas de SQL TIME en UTC sin convertirlas a la zona del servidor.
3. `RecargosService.recargo(clinicaId, categoriaServicio, instante, zonaHoraria, tx?)` usa el instante de inicio y la zona del sobre. La simulación pasa la zona del token. Una sola llamada a `Intl.DateTimeFormat.formatToParts` obtiene la fecha, el día de semana y la hora local. Así se evita interpretar el desplazamiento como minutos enteros. No hace falta consultar la hora actual. La lectura usa la transacción recibida o abre una si falta. Si existe una regla festiva activa para la categoría, consulta el calendario con clínica, día local y la misma transacción. En producción M3-003 comprueba la fecha en la tabla `festivo`. La opción de domingos funciona de forma independiente.
4. La calculadora recibe la hora local, los indicadores de festivo y domingo y las reglas. Compara las horas de ancho fijo, incluye el inicio y excluye el fin. Selecciona un único Decimal y da prioridad al nocturno si empatan. El servicio devuelve un resultado nuevo o `null`. La simulación convierte el porcentaje a texto y distingue una regla activa de 0 % de la ausencia de recargo.
5. La página carga ambas reglas juntas. Cada formulario controla su versión. Ante conflicto vuelve a leer y reemplaza la regla afectada sin descartar el otro formulario. Tras guardar invalida la simulación anterior. Los tres formularios pasan los detalles de validación a `Campo`.

## Sustituciones y alcance

| Tareas | Comprobación local | Pendiente |
|---|---|---|
| T008 a T010, T012 y T024 | El servicio y la simulación prueban nocturno, coincidencia, exclusión y desactivación. El Decimal recibido conserva el valor tras editar o desactivar. | <!-- Feature M3-004 --> T024 se prueba al releer cargos en la [integración de M3-004](../../../test/integration/cargos/registrar-cargos-de-la-atencion.consumer.spec.ts), pendiente de ejecución en PostgreSQL. |
| T022 | El contrato de entrada acepta solo las nueve categorías de servicio de M1. HTTP rechaza producto y estancia antes de invocar el servicio. | M3-004 debe omitir la llamada para productos y estancias. |
| T026 y T027 | Un mismo instante produce resultados diferentes según la zona. La calculadora acertó en 1.440 de 1.440 minutos de un festivo, con cero sumas. | Comprobar la entrega del sobre y medir SC-001 y SC-002 sobre cargos persistidos en M3-004. |

## Decisiones

- La respuesta del PUT, el orden del listado, la conversión de horas del simulador y los criterios de 409 y de porcentaje están en las Notes del plan (decisiones 11 a 15), con el rótulo «Decisión de diseño (por confirmar con el equipo)».
- Sin dependencias nuevas. Las decisiones del encargo están en las notas del plan. No se detectaron huecos en el contrato de M1.

## Cómo probar

En el módulo, con el cliente Prisma generado, ejecutar de uno en uno `npm run typecheck`, `npm run lint`, `npx --no-install prettier --check "src/**/*.ts" "test/**/*.ts"`, `npx prisma validate` con URL ficticia, `npx jest --runInBand`, `npx jest --config ./test/jest-e2e.json --runInBand` y `npm run build`. Pasaron las verificaciones. Jest registró 335 aprobadas y 36 omitidas de 371. En e2e pasaron 136 de 136.

En `frontend/` pasaron `npx --no-install tsc -p tsconfig.json --noEmit` y `npx --no-install prettier --check "src/**/*.{ts,tsx}"`. Se comprobaron directamente con Node seis conversiones del simulador, incluidas la hora repetida, la inexistente y una fecha histórica. Quedan para Orquestación Vite, Vitest y PostgreSQL con migraciones aplicadas, `TEST_DATABASE_URL` y `npx jest --runInBand test/integration/configuracion/configurar-recargos.repository.spec.ts`. La integración cubre aislamiento, auditoría, lectura antes de confirmar y reversión, y dos PUT simultáneos de creación o edición. Conserva la referencia a la aplicación antes de iniciar, la cierra en `afterAll` y permite 60 s tanto en `beforeAll` como en `afterAll`.

## Rupturas controladas

Se alteró una sola condición por vez en `calculadora-recargo.ts`. Se ejecutó `npx jest --runInBand test/unit/configuracion/configurar-recargos.service.spec.ts -t "<filtro>"`, se restauraron los bytes en cada intento y se comprobó el SHA-256. La corrida completa posterior pasó.

| Filtro | Cambio temporal y detección | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|---|
| Cruce de medianoche | Exigir simultáneamente ambos tramos. Fallaron 06:59, 19:00, 00:00 y 23:59. | `ED20ECA3F24F106EA283660ADD8ED97AE8B611361203029D83248D8420743DC2` | `0C8535CC3664E6C3436736E692C88E47C42591E2DA4C4FD8C92857E5D2BCB7A5` | `ED20ECA3F24F106EA283660ADD8ED97AE8B611361203029D83248D8420743DC2` |
| Regla del mayor | Cambiar `gt` por `lt`. Fallaron los casos de 25 y 30,01 %. | `ED20ECA3F24F106EA283660ADD8ED97AE8B611361203029D83248D8420743DC2` | `D49B13D41426AD4539550BE38CC63A3034A6B87EB5FBBBEF15DCC0C577B13D73` | `ED20ECA3F24F106EA283660ADD8ED97AE8B611361203029D83248D8420743DC2` |
| Categoría excluida | Retirar el filtro. La vacunación recibió un nocturno del 30 %. Falló una prueba. | `ED20ECA3F24F106EA283660ADD8ED97AE8B611361203029D83248D8420743DC2` | `04AD11D6B82B580EB1384B703AE5A5369213DB993DEE0A1FAD6F6B2A0BD52519` | `ED20ECA3F24F106EA283660ADD8ED97AE8B611361203029D83248D8420743DC2` |
| domingo local | Ignorar `incluyeDomingos`. Falló una prueba al perder el festivo del domingo en Bogotá. | `ED20ECA3F24F106EA283660ADD8ED97AE8B611361203029D83248D8420743DC2` | `B804051C15756B6E34C8B2F7E986F8D011E45E9F0AEBED904BB6559A756F54C8` | `ED20ECA3F24F106EA283660ADD8ED97AE8B611361203029D83248D8420743DC2` |

**Ruptura de pantalla, corrida por el orquestador el 14-dic-2026.** En `ConfigurarRecargosPage.tsx`, sustituir `error.esConflictoDeVersion` por `error.codigoError === 'OTRO_ERROR'`. En `frontend/`, ejecutar `npm test -- ConfigurarRecargosPage -t "Conflicto de versión"`. Debe fallar al no encontrar 35.00 tras el conflicto. Registrar el SHA-256 alterado, restaurar el archivo, comprobar la huella original `815D846FECCC489B187BF2D68240E750289B4FEF1B3882AB303B4FFC3C932618` y repetir en verde. Resultado: falló «Conflicto de versión recarga y usa la nueva versión al desactivar» (1 de 8). Huella alterada `34AA636F430C91D0BFEDDBAE51EA601AD0EA8F4ACB1C1E2361B7B44F689B6038`; al restaurar volvió la original.

**Ruptura de versión con PostgreSQL, corrida por el orquestador el 14-dic-2026.** En `prisma-regla-recargo.repository.ts`, quitar `version` del `where` de la edición. Falló «Dos PUT simultáneos al editar dejan una escritura y un 409» (1 de 5). Huellas: original `572F6D985DEE1E9619E8D1F54125666451F8D686C8A5D6AA1CB2125D1927FFBF`, alterada `D0AEA566DDA8C716C9EDFE99A221D90E692FEB118AC01094F50E167484E8AA06`, restaurada igual a la original.
