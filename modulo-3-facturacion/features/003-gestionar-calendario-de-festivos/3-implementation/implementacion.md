<!-- Feature M3-003 -->
# Implementación del calendario de festivos

[Especificación](../1-functional/gestionar_calendario_de_festivos.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Casos de prueba](../4-testing/TC-003-gestionar-calendario-de-festivos.md)

## Archivos por capa

Las rutas parten de `modulo-3-facturacion/`.

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `src/domain/model/configuracion/{festivo,calculadora-festivos-colombia}.ts`, `src/domain/errors/{anio-invalido,festivo-duplicado,festivo-no-encontrado}.error.ts` | FR-001, FR-002, NFR-001. Año, fecha civil, nombre, errores y cálculo. |
| Puertos | `src/domain/ports/in/configuracion/gestionar-calendario-de-festivos.use-case.ts`, `src/domain/ports/out/configuracion/festivo.repository.port.ts` y el puerto existente `calendario-festivos.port.ts` | FR-001 a FR-003. Operaciones administrativas y consulta de recargos. |
| Aplicación | `src/application/services/configuracion/{gestionar-calendario-de-festivos,recargos}.service.ts` | FR-001 a FR-003 y BR-001. Contexto, transacciones, conteos y caché por zona. |
| HTTP | `src/infrastructure/adapters/in/http/configuracion/{gestionar-calendario-de-festivos.controller,festivos.dto}.ts`, `src/infrastructure/config/configuracion.module.ts` | FR-001 y FR-002. Rol, DTO, OpenAPI y registro de puertos. |
| Persistencia | `prisma/schema.prisma`, `prisma/migrations/20261216000000_gestionar_calendario_de_festivos/migration.sql`, `src/infrastructure/adapters/out/persistence/configuracion/prisma-festivo.repository.ts` | FR-001 a FR-003 y BR-001. Unicidad, auditoría y consulta transaccional. Se retiró `calendario-sin-festivos.ts`. |
| Pantalla | `frontend/src/{App.tsx,lib/roles.ts,api/festivos.ts,pages/configuracion/GestionarCalendarioDeFestivosPage.tsx}` | US1. Año local, carga, lista, alta, retiro y mensajes. En `ConfigurarRecargosPage.tsx` se corrigió la asociación del grupo de categorías. |
| Pruebas | `test/support/{configuracion-fiscal,festivos}.ts`, `test/unit/configuracion/{gestionar-calendario-de-festivos.service,prisma-festivo.repository,configurar-recargos.service}.spec.ts`, `test/e2e/gestionar-calendario-de-festivos.e2e-spec.ts`, `test/integration/configuracion/gestionar-calendario-de-festivos.repository.spec.ts`, `frontend/src/pages/configuracion/{GestionarCalendarioDeFestivosPage,ConfigurarRecargosPage}.test.tsx` | Escenarios y límites del TC-003 y correcciones del TC-002. |

## Recorrido

1. Las cuatro rutas bajo `/admin/festivos` requieren ADMIN_CLINICA sin sede activa. El año de la consulta se convierte solo si tiene cuatro cifras. El cuerpo de carga exige un entero JSON. El pipe global rechaza propiedades adicionales. El dominio valida el rango y devuelve detalles de fecha y nombre para altas inválidas. El filtro común conserva los códigos y mensajes del plan.
2. La calculadora obtiene la Pascua gregoriana y opera con días civiles. Los cálculos UTC evitan desplazamientos por la zona del proceso. No se consulta la hora actual para aceptar fechas. El soporte fiscal reutiliza `RELOJ_PORT` con reloj fijo. La pantalla calcula el año con la zona de la sesión y conserva el día local recibido.
3. La carga ordenada hace un solo INSERT parametrizado. PostgreSQL decide las colisiones por clínica y fecha. El número de inserciones se resta de las 18 celebraciones. El alta manual usa la misma protección con `RETURNING id`. Sin fila devuelta, el caso de uso lanza el 409. Ambas escrituras usan `auditoriaCreacion` con la hora de PostgreSQL y el usuario del contexto en la misma transacción.
4. El listado limita el intervalo al año solicitado. El borrado por clínica e id evalúa las filas afectadas para resolver el 404. El adaptador compartido consulta la fecha con el cliente recibido o el principal. El servicio de recargos conserva un formateador por zona y calcula el día y la hora del inicio local.
5. La pantalla muestra los detalles junto a los campos, solicita confirmación en la fila y mantiene el aviso al recargar por duplicado o desaparición. Al cambiar de año descarta respuestas anteriores. El menú y la ruta se restringen al administrador.

## Decisiones y alcance

**Decisión 14 de las Notes del plan, «Decisión de diseño (por confirmar con el equipo)».** Cuando dos celebraciones comparten fecha se intenta insertar primero la que aparece antes en la lista del encargo. Pasa con San Pedro y San Pablo y el Sagrado Corazón en 14 años del rango (2025, 2030, 2038, 2041, 2052, 2057, 2068, 2071, 2076, 2079, 2082, 2087, 2095 y 2098). En 2025 queda Sagrado Corazón el 30 de junio y San Pedro y San Pablo cuenta como existente. Si ya había un manual se conserva. Al agregar o detectar un duplicado en otro año, la pantalla pasa a ese año para mostrar la fecha.

T012 usa la simulación y conserva el resultado obtenido antes de borrar. La integración escrita repite el recorrido con `RecargosService`. <!-- Feature M3-004 --> T022 se prueba al releer cargos en la [integración de M3-004](../../../test/integration/cargos/registrar-cargos-de-la-atencion.consumer.spec.ts), pendiente de ejecución en PostgreSQL. Sin dependencias nuevas ni cambios en contratos entre módulos.

## Cómo probar

En el módulo, tras generar el cliente Prisma con el esquema vigente, ejecutar en serie `npx jest --runInBand` y `npx jest --config ./test/jest-e2e.json --runInBand`. Pasaron 349 de 392 pruebas con 43 omitidas y 162 de 162 e2e. El calendario aportó 26 e2e. Los dos calendarios de referencia coincidieron en 36 de 36 fechas y nombres.

Para Orquestación, aplicar las migraciones en PostgreSQL de pruebas, definir `TEST_DATABASE_URL` y ejecutar `npx jest --runInBand test/integration/configuracion/gestionar-calendario-de-festivos.repository.spec.ts`. Se conserva la referencia a la aplicación antes de iniciar, con cierre opcional y 60 segundos en ambos ganchos. En `frontend/` faltan `npm run build` y `npm test`. El orquestador corrió todo esto el 14-dic-2026: integración 7 de 7 (M3: 42 de 42), build de Vite y Vitest 61 de 61.

## Rupturas controladas

Cada cambio se hizo por separado. Se ejecutó `npx jest --runInBand --runTestsByPath <archivo> -t <filtro>` y se restauraron los bytes en un bloque de cierre. Las dos primeras pruebas son de `gestionar-calendario-de-festivos.service.spec.ts`, las siguientes de `prisma-festivo.repository.spec.ts` con cliente simulado y las últimas de `configurar-recargos.service.spec.ts`. Las seis ejecuciones devolvieron 1. Después pasó la suite completa habilitada.

| Cambio y detección | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| Lunes sin traslado. Fallaron los dos calendarios oficiales. | `F0BF39161B569E873C9B5E30A9B8C202294870C781CC8237C48062B892191DD5` | `563272BA00E9FBE46265DB80D6829ABEEEF7CBD534556AD325D692B65362FCE9` | `F0BF39161B569E873C9B5E30A9B8C202294870C781CC8237C48062B892191DD5` |
| Ascensión a +42. Fallaron ambos años por un día. | `F0BF39161B569E873C9B5E30A9B8C202294870C781CC8237C48062B892191DD5` | `2A4868B044185101AB47C10B53D7754D51D7FBA8216049BF0D8724EC1008E338` | `F0BF39161B569E873C9B5E30A9B8C202294870C781CC8237C48062B892191DD5` |
| Retirar ON CONFLICT de la carga. Falló «La carga usa ON CONFLICT». | `62C0E4649F53558E4ABB21C889E472D8848DC0A597451BB6B51C6D39C3369237` | `998C75582FE154CE6B6BC73B4BB2998D4EDA41EF50FB574C49A9FE5AA7DCE731` | `62C0E4649F53558E4ABB21C889E472D8848DC0A597451BB6B51C6D39C3369237` |
| Quitar clinicaId del filtro. Falló «esFestivo filtra». | `62C0E4649F53558E4ABB21C889E472D8848DC0A597451BB6B51C6D39C3369237` | `A8ED65461C279DE983167D5C89C26290632389C1E153BBE3253D611B65E916DD` | `62C0E4649F53558E4ABB21C889E472D8848DC0A597451BB6B51C6D39C3369237` |
| Usar el día UTC. Falló «El sábado a las 23:30». | `C7B9A1EA380BF340074A931FB0A5A8C03F077757F7334C0F7FC71D1813BC6A96` | `4F025D08CF96A285E4D9DF3115B7E63EDA6B647C7709E69EEA2B618BB9A67328` | `C7B9A1EA380BF340074A931FB0A5A8C03F077757F7334C0F7FC71D1813BC6A96` |
| Cambiar h23 por h24. Falló «Medianoche local». | `C7B9A1EA380BF340074A931FB0A5A8C03F077757F7334C0F7FC71D1813BC6A96` | `0589A7FB1DAB2FF9D86134C67371FBDF6BE61A730043960A7C1364ADF400BB68` | `C7B9A1EA380BF340074A931FB0A5A8C03F077757F7334C0F7FC71D1813BC6A96` |

**Ruptura de pantalla, corrida por el orquestador el 14-dic-2026.** En `GestionarCalendarioDeFestivosPage.tsx`, sustituir la comparación con `'FESTIVO_DUPLICADO'` por `'OTRO_ERROR'`. Registrar la huella alterada. En `frontend/`, ejecutar `npm test -- GestionarCalendarioDeFestivosPage -t "Fecha repetida"`. Debe fallar al buscar «Fiesta local» porque se pierde la recarga. Restaurar, comprobar el SHA-256 original `A6B6207A5A40F86509413BAA4B0018AAC38C6601AB6BF67CA5497508AF16E441` y repetir en verde. Resultado: falló «Fecha repetida conserva el aviso y recarga la lista» (1 de 7). Huella alterada `9C0F8BD11CD2C11E604BE86658DBD98D8D0D93C7313ED9A6A446E416D57E7713`; al restaurar volvió la original.

**Rupturas con PostgreSQL, corridas por el orquestador el 14-dic-2026**, sobre `prisma-festivo.repository.ts` (original `62C0E4649F53558E4ABB21C889E472D8848DC0A597451BB6B51C6D39C3369237`, restaurado igual):
- Sin `clinicaId` en `esFestivo` (alterado `A8ED65461C279DE983167D5C89C26290632389C1E153BBE3253D611B65E916DD`). Fallan «Aislamiento», «esFestivo lee la escritura sin confirmar» y «Prueba independiente de 2027».
- Sin `ON CONFLICT` en la carga (alterado `9A736F244B66250202F0CF9F865E62BD5EB5571D37CEAC201D70B8CF5F31B065`). Fallan «Aislamiento», «Dos cargas simultáneas» y «Dos celebraciones en el mismo lunes de 2025».
