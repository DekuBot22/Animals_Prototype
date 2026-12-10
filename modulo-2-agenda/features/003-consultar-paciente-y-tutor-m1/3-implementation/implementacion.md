<!-- Feature M2-003 -->
# Implementación de Consultar paciente y tutor (M1)

[Especificación funcional](../1-functional/consultar_paciente_y_tutor_m1.md) · [Plan técnico](../2-technical/plan.md) · [Casos de prueba](../4-testing/TC-003-consultar-paciente-y-tutor-m1.md)

## Archivos por capa

| Capa | Archivos en Agenda | Cobertura |
|---|---|---|
| Dominio | `src/domain/model/citas/{ficha-paciente,mascota-atendible}.ts` y `src/domain/errors/{mascota-no-encontrada,mascota-fallecida,tutor-no-encontrado}.error.ts` | Ficha, estados y alertas de S-M1-01. BR-001 y mensajes de negocio. |
| Puertos | `src/domain/ports/in/citas/consultar-paciente-y-tutor-m1.use-case.ts` y `src/domain/ports/out/pacientes.port.ts` | Búsqueda y ficha para Agenda. El puerto de salida ofrece también la consulta directa de tutor. |
| Aplicación | `src/application/services/citas/consultar-paciente-y-tutor-m1.service.ts` | FR-003. Valida el término, pagina y consulta el puerto en cada llamada. |
| Entrada HTTP y configuración | `src/infrastructure/adapters/in/http/citas/consultar-paciente-y-tutor-m1.controller.ts`, `src/infrastructure/config/citas.module.ts` y `src/app.module.ts` | Dos rutas con JWT, roles y OpenAPI. El filtro común convierte los errores tipados a `ErrorApi`. |
| Salida HTTP | `src/infrastructure/adapters/out/http/{pacientes-http.client,contrato-pacientes}.ts` (usa `cliente-http-base.ts` de la base sin cambios) | FR-001, FR-002 y NFR-001. Usa la fábrica, valida las tres respuestas y clasifica los 404 y 424. Comparte circuito con S-M1-02. |
| Pruebas | `test/unit/citas/consultar-paciente-y-tutor-m1.service.spec.ts`, `test/contract/s-m1-01.client.contract.spec.ts`, `test/e2e/consultas-pacientes-m1.e2e-spec.ts` y `test/support/pacientes.ts` | Escenarios de la spec, traducción de errores, roles, recuperación del circuito y documentación HTTP. |

## Recorrido

1. La búsqueda revisa que `q` tenga dos caracteres tras recortar espacios. El puerto envía la página y el tamaño validados. La ficha consulta M1 una vez y devuelve mascota, alertas y tutor.
2. La fábrica usa la configuración de Pacientes ya declarada en Agenda. El cliente base obtiene del contexto el JWT y la correlación y agrega `X-Modulo-Cliente: AGENDA`. Aplica un timeout de 500 ms por defecto. El quinto fallo consecutivo abre el circuito compartido y a los 30 segundos se permite una prueba de recuperación.
3. Las respuestas válidas se convierten a los campos publicados. El cliente base reconoce un 404 de negocio por un `codigoError` de texto no vacío y un `mensaje` de texto. Las respuestas malformadas o fallas de la dependencia responden 424. La ficha se vuelve a consultar en cada petición. La búsqueda y la ficha pueden mostrar el estado fallecida.
4. `MascotaAtendible` queda disponible para M2-005 y M2-012. La prueba unitaria comprueba su error 409. Las copias mínimas requeridas por citas u hospitalizaciones corresponden a esas features.

## Decisiones y dependencias

- **Decisión de diseño (por confirmar con el equipo).** Un identificador de mascota que no es UUID produce localmente `404 MASCOTA_NO_ENCONTRADA` antes de llamar al puerto.
- El puerto expone `obtenerTutor` y el 404 `TUTOR_NO_ENCONTRADO` de S-M1-01 para M2-005 y M2-012. Los endpoints actuales usan la búsqueda y la ficha.
- Las líneas 748, 752, 779–781, 788 y 812 del contrato común omiten los miembros de varios enums. Se verificaron con los DTO y el dominio que M1 publica. La línea 761 enumera `DATOS_INVALIDOS`. M1 también documenta `BUSQUEDA_MUY_CORTA` en `consultar-paciente-y-tutor.controller.ts:60`. Agenda valida el mínimo con el código que fija su propio plan. [Contrato común](../../../../docs/contratos-integracion.md)

## Cómo probar

En Agenda, ejecutar `npm test -- --runInBand test/contract/s-m1-01.client.contract.spec.ts test/unit/citas/consultar-paciente-y-tutor-m1.service.spec.ts` y `npm run test:e2e -- --runInBand test/e2e/consultas-pacientes-m1.e2e-spec.ts`. El stub recibe peticiones HTTP reales en loopback. Las e2e arrancan `AppModule` con JWT RS256 de prueba y un doble de `PacientesPort`.

La corrida de cierre aprobó las 20 pruebas de S-M1-01 y las 7 unitarias de M2-003. En todo Agenda pasaron 360 pruebas Jest en 34 suites y 124 e2e en 6 suites, incluidas las 26 e2e de la suite compartida. Se omitieron 26 pruebas de PostgreSQL, 6 de RabbitMQ y 1 de arquitectura exclusiva de la plantilla.

## Rupturas controladas

Cada variante provocó una aserción fallida en Jest. Se restauraron los bytes originales después de cada ejecución y se comparó el SHA-256.

| Regla | Cambios temporales | Fallo observado |
|---|---|---|
| 404 de mascota con el mismo código, sin reintento ni fallo de circuito | Cambiar el código a `TUTOR_NO_ENCONTRADO`, reintentar una vez y contabilizar los 404 como fallos, en tres ejecuciones. | «No existe» detectó el código incorrecto, dos peticiones en vez de una y el circuito abierto tras el quinto 404. |
| Timeout de 500 ms | Agregar 200 ms al timeout HTTP con un stub que contesta a los 650 ms. | «M1 caído» recibió una respuesta exitosa donde esperaba 424. |
| Respuesta 200 malformada | Omitir la validación de la ficha. | «Cuerpo malformado» recibió la ficha con un texto donde debía haber un booleano. |
| Circuito compartido tras cinco fallos | Elevar el umbral de cinco a seis. | «Cinco fallos seguidos» detectó una sexta petición a M1. |
| Las tres cabeceras | Omitir el token, mandar `PLATAFORMA` y omitir la correlación, por separado. | «Las tres cabeceras» detectó cada cambio. |
| Mascota fallecida | Cambiar el estado que rechaza la regla por `ACTIVA`. | «MascotaAtendible rechaza» indicó que la fallecida fue aceptada. |
| UUID antes de consultar la ficha | Quitar `ParseUUIDPipe` del parámetro `mascotaId`. | La e2e de `abc` recibió 200 donde esperaba `404 MASCOTA_NO_ENCONTRADA`. |
| Búsqueda con `tamanoPagina` mayor que 100 (orquestador) | Quitar la comparación con `TAMANO_PAGINA_MAXIMO` en `contrato-pacientes.ts` | Falló «traduce a 424 una búsqueda con tamanoPagina mayor que 100». |
| 404 sin `mensaje` (orquestador) | Quitar `typeof v.mensaje === 'string'` de `esErrorApi` en `cliente-http-base.ts` (base) | Falló «traduce a 424 un 404 sin mensaje que esErrorApi no reconoce». El archivo de base se restauró idéntico al último commit. |

SHA-256 finales del código restaurado y de los archivos de M2-003 actualizados en la auditoría.

| Archivo | SHA-256 |
|---|---|
| `pacientes-http.client.ts` | `5b22790f41a86c4258f12b996fa1a28a91da6ddd6a30e4b37b099e3aae1ea466` |
| `contrato-pacientes.ts` | `6e3a84a5cc09edf23b03407d67d2df0f0cca3b6c551f97b5080a5d3557af494f` |
| `pacientes.port.ts` | `803990c0dd751068c90f1b435fb2e1305bb892f540bbc502fb10ad071f9db578` |
| `citas.module.ts` | `f066b794f5fb3796e1c438003c7cdd54a70f8d0f05b2a8fe513f23fef0ecf1c0` |
| `s-m1-01.client.contract.spec.ts` | `8be6063090b4330362ac2c662302c2648e8c740fb35fa0aba6ff52520079320c` |
| `consultas-pacientes-m1.e2e-spec.ts` | `b202f2c5738272e3093aed33a4e6c646d36c9b2af3dd2213aed063e88eb5f40d` |
| `consultar-paciente-y-tutor-m1.controller.ts` | `cf720706d6e6d8caa5a1d6d51f636140e91fc0e2bc0d62ab8db09c3886a318bc` |
| `mascota-atendible.ts` | `4d8dc86a64256698b8c47d37c078fbd0aa74620fe4aa920d753ead16a4d115d4` |
