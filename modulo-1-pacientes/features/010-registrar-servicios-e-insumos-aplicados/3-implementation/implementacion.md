# Implementación: Registrar servicios e insumos aplicados (M1-010)

**Spec**: [registrar_servicios_e_insumos_aplicados.md](../1-functional/registrar_servicios_e_insumos_aplicados.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato del evento**: copia en [contracts/](../2-technical/contracts/) de `docs/contratos-integracion.md` de la raíz, que manda (VACUNA_APLICADA)
**Caso de prueba**: [TC-010-registrar-servicios-e-insumos-aplicados.md](../4-testing/TC-010-registrar-servicios-e-insumos-aplicados.md)

> Para encontrar todos los archivos: buscar `Feature M1-010`. Los archivos compartidos que tocó llevan `// Feature M1-010` debajo de su marca original.

El veterinario agrega y quita servicios del catálogo (M1-002/M1-007) e insumos de Farmacia (M1-008, por `FARMACIA_PORT`) en una atención en borrador; las vacunas llevan lote y dosis del esquema de la especie, con su próxima dosis. Al finalizar (M1-009) se crea una `vacuna_aplicada` por vacuna y se escribe un `VACUNA_APLICADA` en el outbox, todo en la transacción de la finalización.

## 1. Cómo se enchufa a M1-009 (regla 9)

`RegistroDeExtensionesDeServiciosEInsumos` (`onModuleInit`) llama a `registrarEfecto(CrearVacunasAplicadasAlFinalizar)` en el `ExtensionesFinalizacionAtencionRegistro` de M1-009, sin editar su código. El efecto corre después de congelar precios y finalizar, dentro de la misma transacción; si falla, no se finaliza nada. Cambio en M1-009 (aditivo): `FinalizarAtencionService` toma `bloquearBorrador` antes de leer las líneas (ver 3).

## 2. Archivos por capa

| Capa | Archivos |
| ------ | ------ |
| Dominio | `domain/model/clinica/insumo-aplicado.ts` (validaciones, `elegirLote`, `advertenciasDeExistencia`, `resolverDosisAplicada`), `vacuna-aplicada.ts` (`VacunaAplicada`, `datosDeVacunaAplicada`); errores `linea-no-encontrada`, `lote-no-valido`, `dosis-requerida`, `dosis-no-corresponde`, `proxima-dosis-invalida` |
| Puertos | `ports/in/clinica/registrar-servicios-e-insumos-aplicados.use-case.ts`; `ports/out/clinica/vacuna-aplicada.repository.port.ts`, `vacuna-aplicada-eventos.port.ts`; `eliminar` en los puertos de líneas y `bloquearBorrador` en el de atención |
| Aplicación | `registrar-servicios-e-insumos-aplicados.service.ts`, `dosis-del-esquema.ts`, `crear-vacunas-aplicadas-al-finalizar.ts` |
| HTTP | `registrar-servicios-e-insumos-aplicados.controller.ts` (4 endpoints, `@Roles('VETERINARIO')`, `X-Sede-Id` solo al agregar insumo) y `.dto.ts` |
| Datos | `prisma-vacuna-aplicada.repository.ts`; `eliminar`/`bloquearBorrador` en los accesos a datos de M1-009; migración `20261201001000_registrar_servicios_e_insumos_aplicados`; modelo `VacunaAplicada` en `schema.prisma` |
| Mensajería | `vacuna-aplicada-eventos.outbox.ts` (FabricaSobres + outbox, routing `pacientes.vacuna.aplicada`) |
| Módulo | `clinica.module.ts` (proveedores y exports) |
| Frontend | `pages/clinica/ServiciosEInsumosAplicados.tsx` (sección dentro de «Atención clínica», no pantalla nueva), funciones en `api/atenciones.ts` |

## 3. Decisiones

- **Carrera línea / finalización.** Agregar o quitar una línea y finalizar toman el mismo bloqueo de fila del borrador (`updateMany` con `version: { increment: 0 }` y `estado: 'BORRADOR'`). Si pierde el bloqueo: `ATENCION_NO_EDITABLE`, nada se escribe. Así el aviso lleva exactamente las líneas que quedaron.
- **Lote vencido.** Un lote vence después de su fecha: el que vence hoy se usa; el de ayer es `LOTE_NO_VALIDO`. «Hoy» es la fecha de la clínica (reloj inyectado), no la del servidor.
- **Existencia insuficiente** no bloquea: advertencia `EXISTENCIA_INSUFICIENTE` (suma lo ya agregado del lote).
- **Próxima dosis** = hoy + intervalo de la dosis (nula si no tiene), editable a una fecha posterior a hoy; queda guardada en la línea (BR-002).
- **Idempotencia**: índice único `(clinica_id, insumo_linea_id)` en `vacuna_aplicada`; el `aplicacionId` es la clave de idempotencia para M2.
- **Opcionales del contrato** (`tutor.email`, `tutor.telefono`, `proximaDosisFecha`) viajan como `null`.
- **ATENCION_FINALIZADA** lleva los insumos reales (los de la API); su prueba de contrato de M1-009 sigue pasando y se vuelve a comprobar en la prueba de contrato de VACUNA_APLICADA.

## 5. Corrección 2026-12-04: insumos de productos sin manejo de lote

**Por qué.** El contrato exige `loteId` y `codigoLote` en cada insumo de `ATENCION_FINALIZADA`, pero los productos con `manejaLote = false` no tienen lotes que M1 pueda elegir (M4 los guarda en su lote técnico `SIN-LOTE` y no lo ofrece en S-M4-01): el veterinario no podía agregar ninguno (`LOTE_NO_VALIDO`).

**Decisión de diseño (por confirmar con el equipo)**, tomada por el orquestador y escrita en `docs/contratos-integracion.md`: para productos con `manejaLote = false`, en `ATENCION_FINALIZADA` `insumos[]` y en `PRODUCTOS_DISPENSADOS` `items[]`, `loteId` y `codigoLote` van en `null`; para productos con `manejaLote = true` son obligatorios. Farmacia descuenta las unidades sin lote de su lote técnico «sin lote» de la sede. `VACUNA_APLICADA` no cambia (las vacunas siempre manejan lote). En S-M4-01, `lotes[]` nunca incluye el lote técnico (viene vacío si el producto no maneja lote) y `lotes[].fechaVencimiento` es `AAAA-MM-DD`, nunca `null`.

**Qué cambió en M1-010**

- **Reglas** (`elegirLote`, ahora con el producto completo y `loteId: string | null`; devuelve el lote o `null`):
  - Producto sin manejo de lote y sin `loteId` (ausente o `null`): se agrega sin lote.
  - Producto sin manejo de lote con `loteId`: `DATOS_INVALIDOS` (campo `loteId`). Decisión de implementación (por confirmar): se rechaza en vez de ignorarlo, para no guardar un lote que no corresponde.
  - Producto con lote sin `loteId`: `DATOS_INVALIDOS` (campo `loteId`, «Elija el lote: este producto maneja lote»). Con `loteId` se valida como siempre (`LOTE_NO_VALIDO` si no es del producto, no está en la sede o está vencido).
  - Una vacuna siempre exige lote aunque M4 informe `manejaLote = false` (defensivo; `VacunaAplicada.desdeLinea` también lo comprueba).
  - `validarInsumoPedido` ya no exige `loteId`; si viene, debe ser un identificador.
- **Existencia insuficiente sin lote** (decisión de implementación por confirmar): se compara la `existenciaSede` del producto con lo ya agregado de ese producto sin lote más lo nuevo (no hay lote que comparar).
- **DTO y controlador**: `loteId` pasa a opcional y admite `null`; descripción de Swagger actualizada.
- **Dominio y acceso a datos**: `LineaInsumo.loteId`/`codigoLote` y `InsumoFinalizadoDatos` son `string | null`; el acceso a datos de `atencion_insumo` guarda `null`.
- **Base de datos**: migración nueva `prisma/migrations/20261204001600_insumo_sin_lote/migration.sql` (no edita las existentes): `lote_id` y `codigo_lote` de `atencion_insumo` pasan a admitir nulo, con `CHECK atencion_insumo_lote_chk` (los dos nulos o los dos con valor, y el código no vacío). `schema.prisma`: `loteId String?`, `codigoLote String?`. Validada con `prisma validate`; **no aplicada** (sin PostgreSQL).
- **Pantalla** (`ServiciosEInsumosAplicados.tsx`): no pide lote cuando el producto no lo maneja (`manejaLote = false` y no es vacuna) y no envía `loteId`; `ProductoDeFarmaciaApi` trae `manejaLote`.
- **Pruebas**: el caso e2e que fijaba `LOTE_NO_VALIDO` para la jeringa se reemplazó (ahora se acepta sin lote); se agregaron los casos de la tabla TC-010 (filas 17 a 24). Reglas comprobadas rompiéndolas a propósito (producto con lote sin `loteId` pasa; producto sin lote con `loteId` pasa): la prueba falló en ambos casos y se restauró.

## 4. Qué no se pudo verificar en la implementación inicial

PostgreSQL y RabbitMQ no existen en esta sesión: la migración se validó con `prisma validate` pero **no se aplicó**; la prueba de integración (`test/integration/clinica/registrar-servicios-e-insumos-aplicados.repository.spec.ts`) se omite sin `TEST_DATABASE_URL` y no se ejecutó. Los dobles en memoria no modelan concurrencia real: la carrera se prueba simulando que otra transacción cambia la atención antes del bloqueo.

## 7. Cierre 2 (17-dic-2026): pruebas nuevas

El bloque de aislamiento pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas).

No se cambió código de `src/`. Solo pruebas y un apoyo de siembra.

| Archivo | Qué agrega | Tarea |
| ------ | ------ | ------ |
| `test/unit/clinica/registrar-servicios-e-insumos-aplicados.service.spec.ts` (nuevo) | 60 pruebas del caso de uso con puertos simulados. La tabla de los diez errores del plan comprueba clase, `codigo`, `http` y mensaje exacto (`message`). También se comprueban copia del catálogo sin precio, `lineaId` propio, orden de errores (no existe, finalizada, de otro autor, datos), orden de llamadas (Farmacia FUERA de la transacción, bloqueo del borrador antes de escribir), reversión si falla la escritura, lote (vencido ayer, vence hoy con la fecha de la clínica, de otro producto, producto con y sin manejo de lote), advertencia de existencia (suma lo ya agregado del mismo lote aunque cambien las mayúsculas del UUID, o del mismo producto sin lote), dosis y próxima dosis de la vacuna (requerida, de otra especie, retirada, sin esquema, ajustada, dosis sin intervalo), mascota inexistente, `FARMACIA_NO_DISPONIBLE` y `quitar*`. | T014 |
| `test/integration/clinica/registrar-servicios-e-insumos-aplicados.repository.spec.ts` (6 casos nuevos) | Aislamiento con dos clínicas: `listarPorMascota` y `listarPorAtencion` de las vacunas, `agregar`, líneas de servicio (`listarPorAtencion`, `eliminar`, `congelarPrecios`), líneas de insumo (`listarPorAtencion`, `eliminar`), líneas de una atención finalizada (no se quitan ni se congelan) y `bloquearBorrador`. La clínica ajena usa los ids de la otra. | T008, T015 |
| `test/support/sembrar-clinica.ts` (nuevo) | Siembra compartida de las pruebas de integración de M1-010 a M1-015 y del rendimiento de M1-009: clínica con tutor, especie y mascota; atenciones, líneas de insumo y vacunas aplicadas. | apoyo |

### Rupturas comprobadas (cierre 2)

| Regla | Rotura | Resultado | Restaurado |
| ------ | ------ | ------ | ------ |
| El borrador se bloquea antes de escribir una línea (carrera con finalizar) | se quitó `await this.exigirQueSigaEnBorrador(...)` de `agregarServicio` | fallaron 2 pruebas de la unitaria (orden de las llamadas y «bloqueo perdido») | Sí, SHA-256 igual antes y después |
| «Hoy» es la fecha de la clínica, no la de UTC | `fechaLocal(this.reloj.ahora(), 'UTC')` en `agregarInsumo` | fallaron 8 pruebas de la unitaria (lote que vence hoy, próxima dosis, existencia, orden de llamadas) | Sí, SHA-256 igual antes y después |
| El mismo lote se suma aunque el UUID cambie de mayúsculas (FR-006) | Se quitaron ambos `toLowerCase()` de la comparación de `loteId` en `agregarInsumo` | Falló «suma el mismo lote sin distinguir mayúsculas en el loteId». Con 9 previas y 2 nuevas para 10 disponibles, se recibió `undefined` en vez de `['EXISTENCIA_INSUFICIENTE']` | Sí, copia restaurada con SHA-256 idéntico `EC1258C30538D1445E416181DE016E503C6450B180365B4E90B9C6B892292DAE` |
| Aislamiento de lo aplicado (T008, T015) | se quitó `clinicaId` del `where` de `eliminar` (servicios), `listarPorAtencion` (insumos) y `listarPorAtencion` (vacunas) | el orquestador la repitió el 17-dic-2026 con `pruebas-reales.ps1`: fallan 2 de las 6 pruebas nuevas, las de vacunas y de insumos (la clínica ajena veía lo de la otra). La de servicios no falla porque en `eliminar` queda el filtro anidado `atencion: { clinicaId, estado }`, que mantiene el aislamiento; las otras 3 no dependen de esos `where` | Sí, SHA-256 igual antes y después |

<!-- // Feature M1-010 -->
## 8. Tramo de integración (17-dic-2026) · Topes de las líneas que consume Facturación

`docs/contratos-integracion.md` (línea 27, pendiente 16) dice que M3 rechaza un `ATENCION_FINALIZADA` con una línea fuera de estos topes: cantidad mayor que `99999999.99`, o precio o total de la línea (cantidad por precio) mayor que `9999999999.99`. M1 no los aplicaba al servicio (cantidad hasta 2147483647) ni al total: se finalizaba la atención, M2 la marcaba atendida y M4 descontaba, pero M3 rechazaba el evento completo y se perdían todos los cargos. Lo encontró una auditoría de solo lectura de la suite `integracion/`.

| Archivo | Cambio |
| ------ | ------ |
| `src/domain/model/clinica/insumo-aplicado.ts` | La cantidad entera del servicio llega a 99999999. `exigirTopesDeLinea` comprueba por separado cantidad, precio y producto de ambos con decimal.js. Devuelve `DATOS_INVALIDOS` al exceder un límite. |
| `src/application/services/clinica/registrar-servicios-e-insumos-aplicados.service.ts` | `agregarServicio` busca la mascota y comprueba el total con el precio de su tamaño. `agregarInsumo` lo comprueba con el precio de M4. |
| `src/application/services/clinica/finalizar-atencion.service.ts` | Revalida los insumos con el precio copiado y los servicios con el precio que se va a congelar. Protege los borradores anteriores antes de guardar o publicar. |
| `src/infrastructure/adapters/in/http/clinica/registrar-servicios-e-insumos-aplicados.dto.ts` | Descripciones de OpenAPI con los topes. |

Pruebas nuevas (límite exacto: 3 x 3333333333.33 = 9999999999.99 pasa y 3 x 3333333333.34 no; cantidad 99999999 y 99999999.99 pasan, 100000000 no):

- `test/unit/clinica/registrar-servicios-e-insumos-aplicados.dominio.spec.ts` comprueba los dos límites de cantidad, el precio con media unidad, el servicio gratuito de un borrador anterior y el total exacto frente a un centavo de exceso.
- `test/unit/clinica/registrar-servicios-e-insumos-aplicados.service.spec.ts`: 4 pruebas nuevas. Una prueba existente del orden de las llamadas cambió: `agregarServicio` ahora consulta la mascota entre el catálogo y el bloqueo del borrador.
- `test/e2e/registrar-servicios-e-insumos-aplicados.e2e-spec.ts` cubre los nueve casos 27 a 35 del TC. Con dos unidades de 5000000000.00 se supera el máximo en un centavo, tanto en servicios como en insumos.
- Caso 36. `validarServicioPedido` usa `MAXIMO_CANTIDAD_SERVICIO` para indicar el rango completo. Con `0` y `100000000`, las dos pruebas de dominio y las dos e2e fallaron al reponer el mensaje anterior y pasaron al restaurar la copia externa con el mismo SHA-256.

**Decisión de implementación (por confirmar)**. Al agregar, el precio fuera de rango se informa en `precioBase` y el total en `cantidad`. Al finalizar un borrador, el error identifica `servicios` o `insumos`. Se conserva el borrador sin emitir el evento. Los topes de M1 se calculan antes del recargo, que solo conoce M3.

Rupturas de la primera revisión, antes de ampliar `exigirTotalDeLinea` a `exigirTopesDeLinea`. Las copias externas conservaron el mismo SHA-256 al restaurarlas.

| Ruptura | Resultado |
| ------ | ------ |
| Se quitó `exigirTotalDeLinea` de `agregarInsumo` | Fallan 2 de la unitaria del servicio |
| Se quitó `exigirTotalDeLinea` de `agregarServicio` | Fallan 2 de la unitaria del servicio |
| Se quitó `exigirTotalDeLinea` de `congelarPrecios` | Falla 1 de las e2e (finalizar con el precio que subió) |
| El tope del servicio volvió a 2147483647 | Falla 1 de la unitaria del dominio |
| El tope del total pasó a 10000000000.00 | Falla 1 de la unitaria del dominio |

En la retoma se guardó una copia externa antes de cada cambio y se restauró en `finally`. Cada e2e esperaba HTTP 400 y falló por el estado recibido. Se verificó la huella tras cada restauración.

| Ruptura | Resultado | SHA-256 original y restaurado | SHA-256 alterado |
|---|---|---|---|
| M1-R6 | Precio unitario de 10000000000.00 con media unidad. La e2e recibió 201. | `2F8973088BC9F66DF3C967850ECBE1BD8F6029444E7AF7A0786F6550AF423089` | `A428491DEDF30FD8CAC4DE8AB5E3BBF4707E63C0BF4C4ACC4B8B2FEB8A4E54C2` |
| M1-R7 | Revalidación con una unidad fija. La e2e del borrador anterior recibió 200. | `3455BA53C6D7BC793BE1BFE638AB95335BE7289838476A200FB4E707122AE209` | `23ABB5B7BA026EA45A94731C598A6B3EF2E4421293BC8FAB7AD82B2BA9BD71AE` |
| M1-R8 | Tope del total elevado un centavo. La e2e de exceso recibió 201. | `2F8973088BC9F66DF3C967850ECBE1BD8F6029444E7AF7A0786F6550AF423089` | `C453E14EC2BDDA23EB97202EE4A36C82D085A92C56FD1D5BE36BD6FDBD0B31A2` |

Tras restaurar, `npx jest --config ./test/jest-e2e.json --runInBand --runTestsByPath test/e2e/registrar-servicios-e-insumos-aplicados.e2e-spec.ts -t "Topes de las líneas"` dio 9 aprobadas y 59 fuera del filtro. En la ejecución completa pasaron 529 de 529 e2e. Las huellas de la primera revisión están en `_orquestacion/INFORME.md`.
