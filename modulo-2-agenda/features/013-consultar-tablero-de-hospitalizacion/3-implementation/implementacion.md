<!-- Feature M2-013 -->
# Implementación de Consultar tablero de hospitalización

**Fecha** 2026-12-12  
**Módulo** M2 Agenda y Hospitalización

[Especificación](../1-functional/consultar_tablero_de_hospitalizacion.md) · [Plan](../2-technical/plan.md) · [Casos de prueba](../4-testing/TC-013-consultar-tablero-de-hospitalizacion.md)

## Archivos por capa

| Capa | Archivos y requisitos |
|---|---|
| Dominio | `tablero.ts` agrupa por área, ordena jaulas y calcula noches por fecha local (FR-001, T003, T017). `hospitalizacion-no-encontrada.error.ts` usa el filtro global para el 404 del detalle (T004). |
| Puertos | `consultar-tablero-de-hospitalizacion.use-case.ts` define los tres resultados y `consulta-hospitalizacion.repository.port.ts` los datos que necesitan (T005). |
| Aplicación | `consultar-tablero-de-hospitalizacion.service.ts` aplica el contexto de clínica y sede, el reloj, el enlace de M1, las fechas locales y la validación de rangos (FR-001 a FR-004). |
| Persistencia | `prisma-consulta-hospitalizacion.repository.ts` consulta el tablero con un JOIN parametrizado. El detalle lee los tramos de la estancia. El historial pagina por el orden descendente de ingreso e identificador (T006, T011, T012, T015). |
| HTTP y configuración | `consultar-tablero-de-hospitalizacion.controller.ts` protege y documenta los tres GET. `hospitalizacion.module.ts` registra el acceso a datos y el caso de uso mediante tokens (T002, T018). |
| Frontend | `api/hospitalizacion.ts`, `ConsultarTableroDeHospitalizacionPage.tsx`, `HistorialHospitalizaciones.tsx` y `TableroHospitalizacion.module.css` muestran el tablero, el detalle modal y el historial. `App.tsx` y `lib/roles.ts` integran la ruta (T013, T016). |
| Pruebas | `test/support/tablero-hospitalizacion.ts` comparte datos fijos. Se agregaron las suites de dominio y servicio, la e2e, la integración y el Vitest de la pantalla (T007 a T010, T014, T016 a T020). |

## Recorrido y decisiones

El tablero usa el contexto autenticado para consultar las jaulas de la sede activa. El JOIN conserva una jaula vacía y solo une un tramo abierto de una estancia activa de la misma clínica y sede. Las áreas presentes respetan el orden del dominio. Dentro de cada área, las jaulas se muestran por código. Por cada ocupante se normaliza la marca de alta y se calcula la URL de M1 con la base configurada para Agenda.

En el detalle se exige que la sede del recurso figure en el token. El historial aplica la sede activa válida cuando existe y las sedes del token en los demás casos. Las fechas filtran por solapamiento. Se usa el inicio de `desde` y el inicio del día posterior a `hasta`. La última jaula se obtiene del tramo más reciente. Las lecturas del detalle y del historial usan una transacción de lectura repetible para mantener consistentes las proyecciones y el total durante escrituras concurrentes.

La pantalla suscribe la sede activa. Una misma clave por sede reinicia el tablero, el detalle abierto y el historial en la misma actualización de React. La vista entra en carga y las nuevas consultas toman la sede seleccionada. Al desmontar la vista anterior, sus efectos descartan las respuestas que aún estén pendientes y limpian el intervalo. El refresco de 60 segundos conserva la vista mientras carga.

**Decisión de implementación (por confirmar).** Las áreas sin jaulas se omiten, una estancia sin tramos devuelve `jaula: null` en el historial y las noches se limitan a cero si el reloj precede al ingreso. Se sigue la regla transversal del plan base. Una cabecera de sede ausente o no permitida devuelve 403 en el tablero. La estancia de una sede fuera del token devuelve 404 en el detalle. El guard común solo toma una cabecera válida para el historial.

## Correcciones de la vuelta 1

- Se restauró `src/domain/model/shared/fechas.ts` desde la base compartida. Las cinco copias coinciden byte a byte. El dominio de hospitalización calcula la fecha siguiente a `hasta` y convierte su medianoche local con `inicioDelDiaLocal`. Para `9999-12-31` conserva el límite anterior calculando la medianoche del año 10000 con el desplazamiento de la zona. La unitaria cubre ese extremo y el cambio de horario de verano. La e2e incluye el alta que coincide con el inicio local y excluye el ingreso que coincide con el fin exclusivo.
- La prueba de refresco deja pendiente la segunda respuesta. Fuera de `act`, exige que la mascota siga visible y que no aparezca el estado de carga. Al resolver la respuesta, exige que aparezca la nueva jaula.
- Dos e2e del historial comprueban que una sede ajena al token y una cabecera mal formada devuelven 200 con las dos estancias autorizadas. Los datos de prueba incluyen una estancia de otra sede de la misma clínica y una de otra clínica con el mismo identificador de sede.
- El tablero ordena numéricamente el código de jaula dentro de cada área. La unitaria exige `G-1`, `G-2`, `G-10` en ese orden.

## Verificación

En `modulo-2-agenda` se ejecutan `npm run typecheck`, `npm run lint`, `npx prettier --check "src/**/*.ts" "test/**/*.ts"`, `npx prisma validate` con URL ficticia, `npm test -- --runInBand`, `npm run test:e2e -- --runInBand` y `npm run build`. Para integración se usa una base de pruebas con las migraciones y `TEST_DATABASE_URL`. La suite nueva usa solo PostgreSQL. La comprobación de urgencia de M2-011 usa también `TEST_RABBITMQ_URL`.

El orquestador aplicó ocho migraciones y aprobó las 125 pruebas con PostgreSQL y RabbitMQ. M2-013 verificó el flujo de alta requerida después de un ingreso de M2-012 y un evento de M2-011. El tablero incluyó todas las estancias activas una vez y registró p95 de 33,79 ms en 30 consultas con 60 jaulas, 45 ocupadas.

El orquestador verificó el build de Vite y 157 pruebas de Vitest antes de esta vuelta. Prettier y TypeScript del frontend pasaron con la corrección de la prueba de refresco. Después, el orquestador ejecutó Vitest con esa corrección; el 14-dic-2026 el frontend de M2 pasó 175 de 175. La prueba de cambio de sede comprueba la desaparición inmediata de la mascota, el detalle y la fila de historial anteriores, ambos estados de carga y la cabecera de las consultas nuevas.

La prueba de M1 en `modulo-1-pacientes/frontend/src/pages/clinica/RegistrarAtencionClinicaPage.test.tsx` comprueba que el enlace selecciona `EVOLUCION` y carga el identificador de hospitalización, y que un enlace con solo la mascota selecciona `CONSULTA`. El 14-dic-2026 el orquestador corrió Vitest de M1 (226 de 226) y las dos rupturas de T009 de la tabla.

La prueba unitaria del tablero comprueba que `inicioDelDiaLocalSiguiente` devuelve el primer instante del 4 de noviembre de 2018 en São Paulo. La corrección está en `inicioDelDiaLocal`, de la BASE de los cinco módulos (pendiente 13). Su prueba BASE cubre también un día que la zona se salta entero (`Pacific/Apia`, 2011-12-30), que lanza `RangeError`. La decisión está en las Notes del plan.

## Rupturas controladas

| Regla alterada | Archivo desde el módulo | Prueba y fallo observado | SHA-256 original y restaurado |
|---|---|---|---|
| Quitar el filtro de sede del tablero | `src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-consulta-hospitalizacion.repository.ts` | «Aislamiento entre clínicas y sedes». La consulta incluyó la jaula G-02 de la otra sede. | `F2D4D8D9300509FE11E4DC000778DE91CEB8EFA20D7D06231932100026919D64` |
| Usar UTC para ambas fechas de las noches | `src/domain/model/hospitalizacion/tablero.ts` | «Medianoche local». Recibió 0 y esperaba 1. | `1D4E6799216BDAD8B97D8FF33A8327CBAEDD79002462ABD8BAB5346FCFD9D2D9` |
| Incluir un tramo cerrado en el tablero | `src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-consulta-hospitalizacion.repository.ts` | «SC-001 y jaula liberada». La jaula G-01 mostró el ocupante anterior. | `F2D4D8D9300509FE11E4DC000778DE91CEB8EFA20D7D06231932100026919D64` |
| Omitir el control de sede del detalle | `src/application/services/hospitalizacion/consultar-tablero-de-hospitalizacion.service.ts` | «404 de otra sede» resolvió la consulta y «Oculta con 404» recibió 200. | `13492441BB9ADA54B84A74EB050EB4442C4742D87188A4FA98CF9269F101E310` |
| Cambiar `REFRESCO_MS` a `120_000` | `frontend/src/pages/hospitalizacion/ConsultarTableroDeHospitalizacionPage.tsx` | El orquestador observó el fallo de «Refresca el tablero a los 60 segundos…» y restauró los bytes. SHA-256 alterado `3D1DDD867418389431710E7EE14CB093B717E4B3AD3C31D96CEAB54E3AD91945`. | `175B1103172EDA176A894997EBE853850F3E5673A032E8A467B2F1F8641A46B1` |
| Quitar `{ numeric: true }` al ordenar jaulas | `src/domain/model/hospitalizacion/tablero.ts` | «Agrupa en orden de dominio, ordena por código y conserva jaulas vacías y fuera de servicio» recibió `G-1`, `G-10`, `G-2`. Jest salió con código 1. SHA-256 alterado `CF18F1FCADA5430A803B16F379DDCC06E9C1339E312D9DEF52472E32EF4E0A07`. | `6855C0E3CE435F0F2F303C1FF6FE156B0CBFAE2D21F0A0B8956F1CAFDA55BAEB` |
| Vaciar el tablero al empezar cada consulta (`setTablero(undefined)` en `cargar`) | `frontend/src/pages/hospitalizacion/ConsultarTableroDeHospitalizacionPage.tsx` | El orquestador observó el fallo de «Refresca el tablero a los 60 segundos sin sustituir la vista por el estado de carga» con la prueba de la vuelta 1, y restauró los bytes. SHA-256 alterado `2E50DD59433FE045E30A6599D94F30121CC584B82C7BA1B090AAA7B69FE6793D`. | `175B1103172EDA176A894997EBE853850F3E5673A032E8A467B2F1F8641A46B1` |
| Restaurar el segundo ajuste de BASE | `src/domain/model/shared/fechas.ts` | La prueba de São Paulo del 2018-11-04 recibió `02:00Z` y esperaba `03:00Z`. Jest salió con código 1. SHA-256 alterado `729AF0B9062B091BEFC7BCBFD0FC040662BD6712A01315550BE9C3F2DFBE7AC8`. | `36C7C6A50301837A623F83B5C8CF7BD11AB032D288EC2B31002EBE9876C27635` |
| Devolver el primer candidato si la fecha local se omitió | `src/domain/model/shared/fechas.ts` | «inicioDelDiaLocal rechaza un día omitido y devuelve el inicio de los días vecinos» esperaba `RangeError` para el 2011-12-30 en `Pacific/Apia`. La función devolvió una fecha. Jest salió con código 1. SHA-256 alterado `CD2B8786086AE110534124CBDF41D3EED2F4EF94BB1DE1A053130DB54ED879D1`. | `36C7C6A50301837A623F83B5C8CF7BD11AB032D288EC2B31002EBE9876C27635` |
| Seleccionar siempre `CONSULTA` al abrir con `hospitalizacionId` | `modulo-1-pacientes/frontend/src/pages/clinica/RegistrarAtencionClinicaPage.tsx` | «el enlace de evolución del tablero selecciona EVOLUCION y llena la hospitalización» falló; Vitest: 1 fallida y 18 aprobadas. SHA-256 alterado `5D67B320437DBD594A3C586F6CC4F5F5991F003F31E905822F01B3AE25A57D8B`. | `5E1F376BE96E38323B770B2452AC06D35F89234833D08F37E3EA952114A88624` |
| Seleccionar siempre `EVOLUCION`, también sin `hospitalizacionId` | `modulo-1-pacientes/frontend/src/pages/clinica/RegistrarAtencionClinicaPage.tsx` | «el enlace con solo la mascota selecciona CONSULTA» falló, junto con dos pruebas previas de apertura; Vitest: 3 fallidas y 16 aprobadas. SHA-256 alterado `DD8FD6A14E75F75742064C769E1EB88E87ED5A384E2E1BE5F780AD3933F7A07D`. | `5E1F376BE96E38323B770B2452AC06D35F89234833D08F37E3EA952114A88624` |

Para repetir la ruptura de refresco, guardar los bytes y el SHA-256 de la página, cambiar `REFRESCO_MS` a `120_000` y usar `npm test -- src/pages/hospitalizacion/ConsultarTableroDeHospitalizacionPage.test.tsx -t "Refresca el tablero a los 60 segundos"` en `frontend/`. Restaurar el archivo y comparar el SHA-256. Las rupturas de backend fallaron en Jest con código 1 y el archivo restaurado coincidió con el original.
