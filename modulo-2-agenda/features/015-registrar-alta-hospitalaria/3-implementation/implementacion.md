<!-- Feature M2-015 -->
# Implementación de Registrar alta hospitalaria

**Módulo** M2 Agenda y Hospitalización

[Especificación](../1-functional/registrar_alta_hospitalaria.md) · [Plan](../2-technical/plan.md) · [Contrato](../2-technical/contracts/evento-ALTA_REGISTRADA.md) · [Casos de prueba](../4-testing/TC-015-registrar-alta-hospitalaria.md)

## Archivos por capa

| Capa | Archivos y requisitos |
|---|---|
| Dominio | `alta.ts` valida motivo, indicaciones y versión. `noche-cobrable.ts` asigna cada noche a un tramo y conserva sus datos. `alta-registrada.ts` proyecta el sobre del contrato. FR-001, FR-002, FR-004, SC-001 y SC-002. |
| Puertos | `registrar-alta-hospitalaria.use-case.ts` define las dos operaciones. `alta.repository.port.ts` define la lectura para liquidación y el cierre. Reutiliza los puertos de traslado, consulta, transacción y outbox. T006. |
| Aplicación | `registrar-alta-hospitalaria.service.ts` verifica la sede y la versión, cierra el tramo y la estancia, prepara las noches y guarda el evento. La previa comparte el cálculo y suma el precio base en decimal. FR-001 a FR-005 y NFR-001. |
| Persistencia | `prisma-alta.repository.ts` lee los tramos y las copias de ingreso, y actualiza el cierre filtrando por clínica y sede. Reutiliza el bloqueo y el cierre de tramo de M2-014, la lectura repetible de M2-013 y el outbox BASE. T007, T008 y T025. |
| HTTP y configuración | `registrar-alta-hospitalaria.controller.ts` expone el POST y la previa, aplica los guards y documenta OpenAPI. `hospitalizacion.module.ts` conecta los puertos y reutiliza el reloj de la plataforma. T002, T015, T019 y T024. |
| Frontend | `api/hospitalizacion.ts` incorpora ambos endpoints. `App.tsx` registra la ruta por rol. `ConsultarTableroDeHospitalizacionPage.tsx` monta el enlace del ocupante. `RegistrarAltaHospitalariaPage.tsx` muestra detalle, previa, formulario, confirmación y estados de error. T017. |
| Pruebas | `calculadora-noches.spec.ts`, `registrar-alta-hospitalaria.service.spec.ts`, `alta-registrada.publicacion.contract.spec.ts`, `registrar-alta-hospitalaria.e2e-spec.ts`, `registrar-alta-hospitalaria.repository.spec.ts`, `RegistrarAltaHospitalariaPage.test.tsx` y `test/support/alta-hospitalaria.ts`. T009 a T014, T016, T018 de M2-015 y de M2-011, T020 a T026. |

## Recorrido

1. El POST valida el rol, la sede activa y la solicitud. La aplicación lee la estancia filtrada por clínica y sede, y comprueba existencia, estado y versión. Dentro de la transacción bloquea la estancia y repite los controles.
2. Lee los tramos, toma un instante del reloj y exige que sea posterior a `desde` del tramo abierto. Cierra ese tramo, registra el alta y aumenta la versión. Liquida con los datos congelados que leyó antes del cierre, de modo que puede identificar el tramo abierto en un alta del mismo día.
3. Construye el sobre con el offset local, la correlación de la petición y las copias de mascota y tutor. La fila de outbox se guarda en la misma transacción que el cierre. El relevo confirma la publicación a RabbitMQ después del guardado.
4. El GET toma un detalle consistente por clínica, comprueba las sedes del token y devuelve las noches estimadas y el total base. La pantalla carga en paralelo el detalle y la previa, confirma con la versión del detalle y vuelve a cargar ambos tras un conflicto.

## Decisiones y límites

- **Decisión de implementación (por confirmar).** Si una estancia activa carece de tramo abierto, el alta devuelve 409 `VERSION_EN_CONFLICTO` antes de escribir, como en M2-014.
- **Decisión del orquestador (corte de la noche).** El corte de la noche D es el último milisegundo de la fecha local D, `D T23:59:59.999` con el desplazamiento que tiene la zona justo antes de la medianoche siguiente. El tramo inicial siempre cubre la primera noche. Si falta un tramo por datos corruptos, el error de dominio `VersionEnConflictoError` produce 409 `VERSION_EN_CONFLICTO`, nunca 422.
- Las decisiones del orquestador están en las Notes del plan. Se reutilizan Prisma, `decimal.js`, Supertest y los adaptadores BASE. El contrato común de `ALTA_REGISTRADA` coincide con su copia de M2-015.

## Cómo probar

Desde `modulo-2-agenda/`, con las ocho migraciones existentes aplicadas en una base de pruebas, definir `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL` para ejecutar también la publicación real.

```powershell
npm test -- --runInBand test/unit/hospitalizacion/calculadora-noches.spec.ts test/unit/hospitalizacion/registrar-alta-hospitalaria.service.spec.ts test/contract/alta-registrada.publicacion.contract.spec.ts
npm test -- --runInBand test/integration/hospitalizacion/registrar-alta-hospitalaria.repository.spec.ts
npm run test:e2e -- --runInBand registrar-alta-hospitalaria
```

La integración comprueba que la segunda transacción espera a la primera mediante `pg_blocking_pids` antes de liberar la barrera. La prueba de NFR-001 comprueba que el sobre ya existe dentro de la transacción antes del fallo forzado. Después verifica que se revirtieron el tramo, la estancia y el outbox, y que un reintento guarda el alta y su evento.

Desde `frontend/`, el orquestador ejecuta `npm run build` y `npm test -- src/pages/hospitalizacion/RegistrarAltaHospitalariaPage.test.tsx`.

## Rupturas controladas

| Regla alterada | Archivo desde el módulo | Prueba y fallo observado | SHA-256 de la mutación | SHA-256 original y restaurado |
|---|---|---|---|---|
| Usar la tarifa actual de la jaula | `src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-alta.repository.ts` | SC-002 con PostgreSQL recibió `99999.00` en ambas fechas en vez de `80000.00` y `150000.00`. | `4DD57054F1004513416FCFC9972A2F2557F6FB70A21570617ED03617B6307BBF` | `BA23323ACE8B48C077422229CA977A4BFB8F59C8590980D4BD95D62C35B85DA4` |
| Calcular en UTC | `src/domain/model/hospitalizacion/noche-cobrable.ts` | En Tokio se cobraron el 1 y el 2. El traslado a las 23:59:59 y el borde de horario de verano asignaron G-03 en lugar de UCI-01. | `F52700B8E6D910778E83B3A58A5AFF492461A034BAA0EF8BFA50E240448717FD` | `5570B8935004981591802C64416E6780597782F7380972F5207900C9744EFFD6` |
| Confirmar pese al fallo del outbox | `src/application/services/hospitalizacion/registrar-alta-hospitalaria.service.ts` | NFR-001 con PostgreSQL recibió una respuesta de alta cuando esperaba el error forzado tras insertar el sobre. | `F9E7D07DD98C2352942CB6B013A6665B1DFCC0C3A541B5AE0070443C029A7C5F` | `7C12E7BE1F61CF3051A910022873AEEE6D0F4C8A44C68682C8A2630469D579B2` |
| Omitir el cierre del tramo | `src/application/services/hospitalizacion/registrar-alta-hospitalaria.service.ts` | «Alta» e2e recibió el UUID de la jaula entre las ocupadas cuando esperaba el conjunto vacío. | `34B75529955266771C3B9A7A79E2EA1C484066702541639E37D9A1E91F736171` | `7C12E7BE1F61CF3051A910022873AEEE6D0F4C8A44C68682C8A2630469D579B2` |
| Corte de la noche a las 23:59:59.000 en vez del último milisegundo (vuelta 1) | `src/domain/model/hospitalizacion/noche-cobrable.ts` | `calculadora-noches.spec.ts`: fallaron los ingresos a las 23:59:59.500 y 23:59:59.999 con el alta al día siguiente (5 pruebas fallidas en total, entre ellas los traslados a las 23:59:59.500 y .999). | `223C841F95A06CAF840F2397261A56986F4569B3E6DA1C691EB291C0264A2C70` | `782296DEE2C90B4E313784CEFB1654658C6CE5AD13101B69DFFFB94CED4B2E0C` |
| Quitar la comprobación de rol de la ruta del alta (vuelta 1, la hizo el orquestador) | `frontend/src/App.tsx` | Vitest «RECEPCIONISTA que abre directamente la ruta del alta no ve la pantalla ni consulta la estancia» falló. | `D23831AAEBE1D654F5EEBF39009082B03A6BAEE666517B5572F99DC21EE388C1` | `72EBE7372D5736F2FC444AAA069C62DA4F6EA06CAD20C0C371C6126D090C7B25` |

Jest salió con código 1 en las cinco mutaciones. Se restauraron los bytes exactos y se comparó el SHA-256 en cada caso. En la ruptura de la vuelta 1 el SHA-256 original es el del archivo corregido, el mismo que quedó tras restaurar. La mutación cambia el corte a `T23:59:59Z` y el avance de la fecha a 1000 ms.

## Correcciones de la vuelta 1

1. **Corte de la noche.** El corte pasó de las 23:59:59.000 al último milisegundo de la fecha local (`src/domain/model/hospitalizacion/noche-cobrable.ts`). Un ingreso entre las 23:59:59.001 y las 23:59:59.999 con el alta otro día ya tiene tramo en su primera noche. Decisión de implementación (por confirmar): no se usa `inicioDelDiaLocalSiguiente(D, zona) - 1 ms` porque en un día cuya medianoche no existe (São Paulo, 4 de noviembre de 2018) ese instante cae una hora antes del final real de la fecha, y la fecha siguiente no avanzaba, con lo que el cálculo no terminaba. La fecha siguiente se obtiene del calendario. Las dos fallas de la calculadora (cero noches y tramo ausente) lanzan `VersionEnConflictoError`, así que el alta y la vista previa responden 409 y no 422. Pruebas: ingresos a las 23:59:59.000, .500 y .999, traslados a las 23:59:59.000, .500, .999 y 00:00:00.000, el horario de verano de São Paulo, y la falla tipada en el caso de uso del alta y de la vista previa.
2. **Versión.** `validarAlta` exige un entero seguro mayor o igual que 1, como el traslado. Otro valor responde 400 `DATOS_INVALIDOS` con detalle en `version`. La prueba e2e cubre 0, -1 y 1e21.
3. **Frontend.** Prueba de Vitest: `RECEPCIONISTA` abre directamente `/hospitalizacion/h-1/alta`, la guarda de `App.tsx` no muestra la pantalla y no se consulta la estancia. Está escrita y comprobada con TypeScript y Prettier. La ejecución de Vitest queda a cargo del orquestador.

## Cambios en archivos de otras features

| Archivo desde el módulo | Bloque agregado o actualizado por M2-015 |
|---|---|
| `src/infrastructure/config/hospitalizacion.module.ts` | + Marca, imports, `RegistrarAltaHospitalariaController` y proveedores `ALTA_REPOSITORY` y `REGISTRAR_ALTA_HOSPITALARIA`. |
| `frontend/src/App.tsx` | + Marca e importación de la página, permiso `puedeVerAlta` en el tablero, componente de ruta con roles permitidos y ruta `/hospitalizacion/:id/alta`. Es el enrutador propio de M2 con marca BASE. |
| `frontend/src/api/hospitalizacion.ts` | + Marca, tipos `MotivoAlta`, `NocheCobrada`, `LiquidacionPrevia` y `AltaRegistrada`, y funciones `consultarLiquidacionPrevia` y `registrarAlta`. |
| `frontend/src/pages/hospitalizacion/ConsultarTableroDeHospitalizacionPage.tsx` | + Marca, parámetro `puedeVerAlta` desde el tablero hasta la tarjeta, y `Link` «Alta» junto al ocupante si está autorizado. |
| `features/011-cancelar-citas-de-mascota-inactiva/2-technical/plan.md` | T018 pasa de `[ ]` a `[x]` con la evidencia PostgreSQL del cierre por fallecimiento y su evento. |
