<!-- Feature M3-010 -->
<!-- Feature M3-005 -->
<!-- Feature M3-013 -->
# Implementación de «Facturar cuenta»

[Especificación](../1-functional/facturar_cuenta.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Casos de prueba](../4-testing/TC-010-facturar-cuenta.md)

## Archivos por capa

Rutas desde `modulo-3-facturacion/`.

| Capa | Archivos | Cobertura |
|---|---|---|
| Dominio | `src/domain/model/facturas/{calculadora-factura,adquiriente-factura,cuenta,factura}.ts`, `src/domain/errors/{cuenta-sin-cargos,cargo-no-pendiente,cargos-de-otro-tutor,hospitalizacion-en-curso,datos-adquiriente-incompletos,factura-no-encontrada,cargo-no-encontrado}.error.ts` | FR-003, BR-002, SC-002, T031 a T034. Cálculo por línea half-up, adquiriente (tutor, consumidor final u otro), agrupación de la cuenta y errores con los códigos del plan. |
| Puertos | `src/domain/ports/in/facturas/facturar-cuenta.use-case.ts`, `src/domain/ports/out/facturas/{cargo-facturacion.repository,factura.repository,factura-linea.repository,estancias-liquidadas,efecto-emision-documento}.port.ts` | T004, T007 y T023. Puerto de entrada, tres accesos a datos, estancias liquidadas y efectos de emisión. |
| Aplicación | `src/application/services/facturas/{facturar-cuenta,emision-factura,cuentas-por-facturar}.service.ts` | FR-001, FR-002, FR-004 a FR-006. `EmisionFacturaService` es la pieza reutilizable por M3-008 y M3-014. |
| Persistencia | `src/infrastructure/adapters/out/persistence/facturas/{prisma-cargo-facturacion,prisma-factura,prisma-factura-linea}.repository.ts`, `prisma/schema.prisma`, `prisma/migrations/20261218000000_facturar_cuenta/migration.sql` | T002 y T008. SQL con `clinica_id` en cada sentencia, restricciones de coherencia e índice único parcial por cargo vigente. |
| Estancias y efectos | `src/infrastructure/adapters/out/persistence/cargos/prisma-estancia.repository.ts` | T004 y T023. Desde M3-005, la cuenta y la emisión consultan la estancia por clínica y hospitalización con la transacción recibida. El efecto neutro que traía esta feature se borró en M3-014, porque M3-013 lo reemplazó en `facturas.module.ts` por `efecto-transmision.ts`, que crea la transmisión dentro de la transacción de la emisión. |
| Entrada HTTP | `src/infrastructure/adapters/in/http/facturas/{facturar-cuenta.controller,facturar-cuenta.dto}.ts` | T017 a T019, T026, T027, T030 y T035. Seis endpoints con roles, sede, ejemplos y errores en OpenAPI. |
| Configuración | `src/infrastructure/config/facturas.module.ts` | T003. Proveedores, token del caso de uso y proveedor propio del acceso a datos del emisor. |
| Frontend | `frontend/src/api/facturas.ts`, `frontend/src/pages/facturas/{FacturarCuentaPage,CuentasLista,CuentaAbierta,FacturasEmitidas,VistaFactura,usarCarga}.ts(x)`, `FacturaImpresion.module.css`, `frontend/src/lib/roles.ts`, `frontend/src/App.tsx` | T024. Pantalla `/caja/cuentas` para `CAJERO` y `ADMIN_CLINICA`. |
| Pruebas | `test/support/facturar-cuenta.ts`, `test/unit/facturas/{calculadora-factura,adquiriente-factura,facturar-cuenta.service}.spec.ts`, `test/e2e/facturar-cuenta{,.configuracion}.e2e-spec.ts`, `test/integration/facturas/facturar-cuenta.repository.spec.ts`, `frontend/src/pages/facturas/FacturarCuentaPage.test.tsx` | Escenarios, errores, roles y sede, redondeo, orden de validaciones, reversión, concurrencia y aislamiento. |

## Recorrido de la emisión

1. `POST /api/facturas` exige `CAJERO` o `ADMIN_CLINICA` y `X-Sede-Id`. Sin cargos responde `CUENTA_SIN_CARGOS`. El adquiriente se valida antes de cualquier consulta: un formato inválido da 400 y un dato faltante de «Otro» da 409.
2. Con adquiriente TUTOR, M1 se consulta antes de abrir la transacción (M3-009): una espera lenta no sostiene bloqueos. Con CONSUMIDOR_FINAL u OTRO no se llama a M1.
3. Dentro de una sola transacción, en este orden fijo (lección 15):
   1. `verificarPuedeFacturar` (emisor, numeración y las cuatro tarifas);
   2. los cargos en una sola sentencia, `ORDER BY id FOR UPDATE`, así dos emisiones que se cruzan los toman en el mismo orden;
   3. `CARGO_NO_ENCONTRADO`, luego `CARGO_NO_PENDIENTE`, luego `CARGOS_DE_OTRO_TUTOR` (tutor o sede distintos) y luego `HOSPITALIZACION_EN_CURSO`;
   4. el emisor y, con facturación electrónica activa, el correo del adquiriente;
   5. un porcentaje por categoría con la fecha local de la clínica;
   6. el cálculo (precio × cantidad + recargo, impuesto por línea, todo half-up a 2 decimales; los totales son la suma de las líneas);
   7. el consecutivo;
   8. la factura, las líneas y los cargos `FACTURADO` (el conteo debe coincidir);
   9. los efectos de emisión con el mismo `tx`.
4. Si cualquier paso falla, no queda factura, ni líneas, ni cargos facturados, ni consecutivo gastado. Un fallo inesperado sale como 422 `ERROR_INESPERADO`, nunca 5xx.
5. La respuesta devuelve importes como texto decimal y `estadoDian: "NO_APLICA"`; la base guarda `estado_dian` nulo mientras no exista transmisión. Con M3-013 y la facturación electrónica activa, el efecto de emisión guarda `cufe` y `estado_dian` (`PENDIENTE`, luego `ACEPTADA`, `RECHAZADA` o `FALLIDA`), y `GET /api/facturas/{id}` y la lista devuelven ese estado; sin transmisión siguen respondiendo `NO_APLICA`. Desde M3-014, la respuesta del propio `POST /api/facturas` también trae el estado real (`PENDIENTE` con la facturación activa): `EmisionFacturaService.emitir` lo lee con el `tx` después de los efectos (`FacturaRepositoryPort.estadoDian`) y lo devuelve en `FacturaEmitida`; la firma de `EfectoEmisionDocumento` no cambió.

El descarte (`ADMIN_CLINICA`) bloquea el cargo con `FOR UPDATE`, exige un motivo de 10 a 500 caracteres y solo actúa sobre cargos `PENDIENTE`. Se permite descartar un cargo de una hospitalización en curso.

## Decisiones y límites

**Decisión de diseño (por confirmar con el equipo).** Están en las Notes del plan: puerto propio de cargos para facturación, proveedor propio del acceso a datos del emisor, errores como clases de `domain/errors`, copia del emisor en la factura, fechas del filtro como días locales y suscripción a la sede activa en la pantalla.

**Cambio de archivo de T013.** «Facturación simultánea» está en la integración con PostgreSQL y no en la e2e: con acceso a datos en memoria no prueba nada. La integración también cubre el cruce A,B y B,A, los consecutivos sin huecos con diez emisiones simultáneas, el índice único parcial, las restricciones de coherencia y el aislamiento por clínica.

**Archivos de otras features cambiados.** `frontend/src/lib/roles.ts` y `frontend/src/App.tsx` (aditivo), `prisma/schema.prisma` y `facturas.module.ts` (aditivo), y las pruebas `App.test.tsx`, `ConfigurarImpuestosYFacturacionPage.test.tsx`, `ConfigurarRecargosPage.test.tsx` y `GestionarCalendarioDeFestivosPage.test.tsx`. En estas cuatro pruebas el rol `CAJERO` representaba «sin pantallas»; con la nueva pantalla del cajero pasaron a `RECEPCIONISTA`.

**Límites.** Sin verificar contra PostgreSQL: la migración, el SQL de los tres accesos a datos (`ANY(ARRAY[...]::uuid)`, los parámetros de fecha, el CTE de cuentas), `FOR UPDATE` y el aislamiento. Sin verificar el `vite build` del frontend. `--maxWorkers=2` falla en Vitest 2.1.8 sin `--minWorkers=1`.

## Cómo probar

Sin las URL de integración: `npm run typecheck`, `npm run lint`, `npx jest --runInBand` y `npx jest --config ./test/jest-e2e.json --runInBand`. En esta corrida pasaron 736 de 823 (87 omitidas: las de PostgreSQL y RabbitMQ) y 223 de 223 e2e. En `frontend/`: `npx vitest run --maxWorkers=2 --minWorkers=1` dio 73 de 73.

Orquestación: aplicar las migraciones en una base de pruebas, definir `TEST_DATABASE_URL` y ejecutar `npx jest --runInBand --runTestsByPath test/integration/facturas/facturar-cuenta.repository.spec.ts`. Cada prueba crea sus clínicas con `randomUUID()` y las borra al terminar.

## Rupturas controladas

Cada cambio se aplicó con un script fuera del repositorio, se corrió la prueba indicada y se restauraron los bytes en `finally`; el SHA-256 restaurado coincide con el original en las ocho.

| Cambio y prueba que lo detectó | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| `calculadora-factura.ts`: el impuesto de la línea sin redondear (el redondeo cae en la suma). «T034 y SC-002» falló. | `3b35176aaf8a46417632a5401569852ede7f7c4a9e0446e149bb97088850a5c0` | `7be2d0f9c8bcdf539047cc98f7f4f3240d05dd5e531c830018ee14583a73c4ea` | `3b35176aaf8a46417632a5401569852ede7f7c4a9e0446e149bb97088850a5c0` |
| `emision-factura.service.ts`: se quitó la validación de la sede. «el cargo de otro tutor o de otra sede» falló (1 de 55). | `73dc0d07b9c62d604487604b0eadb6e47e070bc238ba573236d5906755d9655d` | `f2efc35b78973e81c5392c98146b3b3294ff98cd5fe6a1a5bd28ab95d19aec35` | `73dc0d07b9c62d604487604b0eadb6e47e070bc238ba573236d5906755d9655d` |
| `facturar-cuenta.service.ts`: se consultó a M1 con CONSUMIDOR_FINAL. «CONSUMIDOR_FINAL no consulta a M1» falló en la unitaria y en la e2e. | `59e0d01386b8e5d33c1e397f9ff37a67c3530839d8ec2e8ffbf874c8f55ce603` | `6d6d59b214fce3816b5f273ccb5c3d82db0f853449bd095828fdf7a4f457b680` | `59e0d01386b8e5d33c1e397f9ff37a67c3530839d8ec2e8ffbf874c8f55ce603` |
| `adquiriente-factura.ts`: no se exige el correo con facturación electrónica. Fallaron 3 unitarias y la e2e «el tutor sin correo da 409». | `aa407133a4e5e2fc2cd7586d734810720047bf2f15a0487e3e1a8746d5f08029` | `bc136696010d3042b8ae0d5bcc62eba9b5c716a6be106783c120963545a6fb4f` | `aa407133a4e5e2fc2cd7586d734810720047bf2f15a0487e3e1a8746d5f08029` |
| `emision-factura.service.ts`: no se valida la hospitalización. Fallaron «Hospitalización en curso» y «el orden dentro de la transacción». | `73dc0d07b9c62d604487604b0eadb6e47e070bc238ba573236d5906755d9655d` | `4a0ee7c5579df0866825ccf6a75161362d19cfd2a26193d0f61ba244a83632f6` | `73dc0d07b9c62d604487604b0eadb6e47e070bc238ba573236d5906755d9655d` |
| `emision-factura.service.ts`: el efecto recibe otro `tx`. «se ejecutan con el mismo tx» falló. | `73dc0d07b9c62d604487604b0eadb6e47e070bc238ba573236d5906755d9655d` | `ae8feda34689a41cc72414dfe0292fad82375435528d1e098f7f150e91f8536a` | `73dc0d07b9c62d604487604b0eadb6e47e070bc238ba573236d5906755d9655d` |
| `CuentaAbierta.tsx`: casilla también en la hospitalización sin alta. Falló 1 de 12 en Vitest. | `138a65d81a8b6083823afabbc405c0dacbbab1fb0d765653280ad754a03cc253` | `e5182a4016ab789b7c211d7f66f208436c87e447e9b747f37f01229db34964af` | `138a65d81a8b6083823afabbc405c0dacbbab1fb0d765653280ad754a03cc253` |
| `CuentaAbierta.tsx`: «Descartar» visible para todos los roles. Falló 1 de 12 en Vitest. | `138a65d81a8b6083823afabbc405c0dacbbab1fb0d765653280ad754a03cc253` | `79965b65cd7300629e19fbf292745a047a6c976253b9baeb677c489763e8d614` | `138a65d81a8b6083823afabbc405c0dacbbab1fb0d765653280ad754a03cc253` |

### Dos rupturas para Orquestación con PostgreSQL

Aplicar por separado en `prisma-cargo-facturacion.repository.ts` y `prisma-factura.repository.ts`, guardar el SHA-256 alterado, restaurar siempre los bytes originales y volver a correr en verde la integración. Anotar los SHA-256 iniciales antes de cada cambio.

1. Quitar `FOR UPDATE` del bloqueo de `bloquearPorIds`. Debe fallar «Facturación simultánea»: las dos emisiones del mismo cargo pasarían o la segunda recibiría un error de restricción en lugar de `CARGO_NO_PENDIENTE`.
2. Quitar el filtro `clinica_id` de `buscar` o de `buscarPorId` en `prisma-factura.repository.ts`. Debe fallar «Aislamiento»: la otra clínica vería la factura de la primera.

## Correcciones de auditoría

Cierre conjunto con M3-011. Pasan 760 de 856 pruebas de Jest con 96 omitidas y 242 de 242 e2e. Pasan también TypeScript del frontend y los dos controles de formato. La decisión anterior de esperar cinco segundos queda sustituida por la suscripción.

El esquema refleja las tres claves foráneas con sus nombres y acciones NO ACTION. La migración se conserva. `prisma-factura-linea.repository.ts` cruza cargo y línea por clínica e id para ordenar por fecha de servicio y cargo. La integración usa la categoría CONSULTA solo para servicios, filtra por clínica y fija dos emisiones a ambos lados de la medianoche de Bogotá. Comprueba además T029, SC-002, p95 de 20 emisiones y agotamiento entre la verificación real y el bloqueo de numeración mediante otra conexión. Pendientes PostgreSQL y la comparación del esquema.

`auth/sedeActiva.ts` (BASE) notifica al cambiar la sede. `FacturarCuentaPage` monta las cuentas por sede y evita peticiones sin ella. Se retiró la espera de `api/facturas.ts`. `usarCarga` limpia el error al iniciar, `CuentaAbierta` conserva el conflicto de descarte y las vistas separan estados y muestran CUFE y estado DIAN.

Las dos primeras rupturas fallaron en Jest. Para las dos últimas se montaron los componentes con React y jsdom en Node, con sesión y red simuladas. Se comprobó el texto de la factura y la secuencia de cabeceras al guardar dos sedes. Fallaron las aserciones alteradas y pasaron al restaurar. La ejecución de Vitest queda para Orquestación.

| Ruptura comprobada | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| Eliminar ORDER BY id en el bloqueo, detectado por bloqueo-cargos.spec.ts | `4f96bbfa8fb746017d0885b0c4a5ee71413b7a080bb60f5688ac4436836e6cb4` | `eb24c7ccc42e4497c37e4e234297ed8c1b714b0a5e2ca720d13c4a28c707e4b9` | `4f96bbfa8fb746017d0885b0c4a5ee71413b7a080bb60f5688ac4436836e6cb4` |
| Pasar undefined a porcentaje, detectado por «el orden dentro de la transacción» | `73dc0d07b9c62d604487604b0eadb6e47e070bc238ba573236d5906755d9655d` | `f48f6efc25ee90cd10ae42992b6279f570a8cb59ae6fdc5715a86092ab8e1675` | `73dc0d07b9c62d604487604b0eadb6e47e070bc238ba573236d5906755d9655d` |
| Ocultar el CUFE en VistaFactura | `d29d7ec2739dbf73a2a22f4c755ba5401b42fcdbdfed11bcfc66ffeb202633ed` | `3f842fc82f3949d591557d2cc819d19f0f846076d876e40eec301c32185d8576` | `d29d7ec2739dbf73a2a22f4c755ba5401b42fcdbdfed11bcfc66ffeb202633ed` |
| Usar una clave fija en FacturarCuentaPage e impedir la recarga | `28c9dd4c279af77c4b40868bef071107279802522e1a052015b37987e45b04ac` | `e15822415acca2d7157adf0743e0f6c52c9f036a673f200c05d292ef79a34f1e` | `28c9dd4c279af77c4b40868bef071107279802522e1a052015b37987e45b04ac` |

## Corrección de fechas de M3-010

En `facturar-cuenta.service.ts` el filtro rechaza 9999-12-31 tanto en desde como en hasta porque el día siguiente excede cuatro cifras. La e2e exige 400 DATOS_INVALIDOS con el campo afectado. Las dos rupturas se repitieron en el cálculo compartido de los límites.

| Ruptura detectada | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| Quitar el rechazo de 9999-12-31 en `limite-fecha.ts`. En facturas falló «fecha extrema en desde» con 200. `hasta` conservó el 400 al calcular el día siguiente. | `3BBEA0D717375F0C37F81AFA34DFA021CF9520AF9D5F6DC952C8227937D2C4C8` | `959C31FB2F196D4F36E1BC220F34E5C4CC8B3CCEE7502F473F26387EE3EFED4D` | `3BBEA0D717375F0C37F81AFA34DFA021CF9520AF9D5F6DC952C8227937D2C4C8` |
| Permitir la fecha extrema en facturas devolviendo el inicio de 9999-12-31 para ambos límites en `limite-fecha.ts`. Fallaron «fecha extrema en desde» y «fecha extrema en hasta» con 200 en lugar de 400. | `3BBEA0D717375F0C37F81AFA34DFA021CF9520AF9D5F6DC952C8227937D2C4C8` | `A5189ED7D488636496086BE8152714E427746540C5BDE2822BC58BFCA55B3A6F` | `3BBEA0D717375F0C37F81AFA34DFA021CF9520AF9D5F6DC952C8227937D2C4C8` |

<!-- Feature M3-008 -->
### Uso de la emisión por M3-008

`SolicitudEmision` admite además el origen VENTA_MOSTRADOR con tutor nulo. El tipo de `NuevaFactura` y la exportación de EMISION_FACTURA en FacturasModule permiten reutilizar la misma emisión y transacción. Las cuentas conservan el origen CUENTA y la comprobación de tutor y sede. La búsqueda de facturas y la validación de fechas siguen siendo propias de M3-010.

<!-- Feature M3-008 -->
<!-- Feature M3-012 -->
## Búsqueda, emisión y cobro

El filtro de `facturar-cuenta.service.ts` usa `limiteFecha` para obtener el inicio local y el fin exclusivo. Si no puede calcular el límite, responde 400 DATOS_INVALIDOS con el campo correspondiente. En Bogotá admite 1800-01-01 en `desde`. La emisión directa desde mostrador admite tutor nulo y mantiene la validación de cuentas.

El detalle usa el puerto de pagos registrado en `facturas.module.ts` y la misma transformación del historial que GET /api/facturas/{id}/pagos. Devuelve los movimientos por fecha e identificador y una lista vacía si no hay ninguno. `VistaFactura.tsx` enlaza a «Cobrar» solo para CAJERO con factura EMITIDA y saldo positivo. Ver [M3-012](../../012-registrar-pago/3-implementation/implementacion.md).

<!-- Feature M3-014 -->
## Campos que agrega M3-014 al detalle

`GET /api/facturas/{id}` agrega, sin cambiar los campos anteriores ni sus pruebas:

- `origen`: `CUENTA` o `VENTA_MOSTRADOR`, para que la pantalla sepa si la factura se puede refacturar;
- `notaCredito`: `{ notaCreditoId, numero, facturaReemplazoId }` o `null`, la nota crédito que anuló la factura;
- `reemplazaA`: `{ facturaId, numero }` o `null`, la factura anulada a la que reemplaza esta.

`FacturarCuentaService` los obtiene del puerto de notas crédito (parámetro opcional del constructor). `VistaFactura.tsx` muestra «Anulada · Nota crédito NC-n», «Reemplaza la factura anulada FE-n» y el botón «Anular» solo para `ADMIN_CLINICA` con la factura `EMITIDA`. Ver [M3-014](../../014-anular-factura/3-implementation/implementacion.md).
