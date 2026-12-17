<!-- Feature M2-009 -->
# Implementación de Consultar sala de espera

La sala reúne las citas en espera y en atención de hoy de la sede activa. Los veterinarios pueden tomar una cita y abrir la atención de Pacientes. Quien la tomó puede devolverla.

## Archivos por capa

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `sala-espera.ts`, `no-es-quien-atiende.error.ts` | FR-001, FR-002, FR-004 y BR-001. Día local, orden, copia de alertas, espera y error de autor. |
| Puertos | `consultar-sala-de-espera.use-case.ts`, `sala-espera.repository.port.ts`, `cita-cambio.repository.port.ts` | FR-001 a FR-004. Lectura, toma y devolución. El bloqueo entrega la mascota y el veterinario que atiende. |
| Aplicación | `consultar-sala-de-espera.service.ts` | FR-001 a FR-004. Consulta con reloj inyectado, transición, autor, versión y enlace a M1. |
| Persistencia | `prisma-sala-espera.repository.ts`, `prisma-cita-cambio.repository.ts` | FR-001 a FR-004 y NFR-001. Consulta por clínica, sede y rango. Bloqueo por clínica y cita, escritura por versión y auditoría en `cita`. |
| HTTP y configuración | `consultar-sala-de-espera.controller.ts`, `citas.module.ts`, `entorno.ts`, `modulo.config.ts` | Validación, roles, sede activa, OpenAPI y validación de la URL del frontend de Pacientes al arrancar. |
| Frontend | `ConsultarSalaDeEsperaPage.tsx`, `api/sala-espera.ts`, `App.tsx`, `roles.ts` | Orden del backend, alertas, llegada en la zona clínica, espera, responsable, refresco y acciones por rol con la hora de llegada en el nombre accesible. |
| Pruebas | `test/unit/citas/`, `test/e2e/`, `test/integration/citas/`, `test/support/cita-cambio.ts` y `ConsultarSalaDeEsperaPage.test.tsx` | Escenarios, permisos, contrato, persistencia, concurrencia y rendimiento. [TC-009](../4-testing/TC-009-consultar-sala-de-espera.md) |

## Recorrido

1. El guard verifica rol y sede activa. La consulta calcula el intervalo local de hoy con el reloj inyectado y selecciona las citas de esa clínica y sede en `EN_SALA` o `EN_ATENCION` cuyo inicio cae en ese intervalo. Ordena urgencias por llegada y programadas por inicio, con desempate por comparación de texto de `citaId`. La espera se redondea hacia abajo, tiene un mínimo de cero y se congela al iniciar la atención.
2. El controlador de las escrituras valida cuerpo, consulta y UUID. La transacción bloquea la fila y valida clínica y sede, transición, autor si se devuelve y versión. A diferencia de estas escrituras, M2-007 y M2-008 comprueban la versión antes de la transición.
3. Atender guarda la hora con el identificador y el nombre del veterinario del token, aun cuando la cita esté asignada a otro. Devuelve la versión y el enlace con `mascotaId` y `citaId`. Devolver vuelve a `EN_SALA`, limpia los datos de atención y conserva la llegada. Ambas escrituras actualizan auditoría y versión. El historial de `cita_cambio` sigue usando sus tipos actuales.
4. `/sala-espera` conserva el orden recibido y cambia de lista al cambiar la sede. Refresca cada 25 segundos y limpia el intervalo al desmontarse. Conserva la tabla durante la recarga automática o posterior a una acción. Los mensajes de conflicto de estado, versión o autor siguen visibles al recargar. Atender abre la URL recibida en la misma pestaña.

## Decisiones de implementación por confirmar

- El enlace usa la ruta `/atenciones?mascotaId=…&citaId=…` que recibe el formulario de M1. La fábrica de la sala llama a `configurarPacientesFrontUrl`, una función aparte en `entorno.ts` como la de M4-012. `parsearEntorno` conserva la validación común de los cinco módulos. La función admite HTTP y HTTPS sin consulta ni fragmento y emite `EntornoInvalidoError` al arrancar si la URL es inválida. Si la variable falta o está en blanco, usa `PACIENTES_FRONT_URL_LOCAL` de `modulo.config.ts` (`http://localhost:5171`). En producción se debe definir `PACIENTES_FRONT_URL`.
- Si un dato anterior carece de la hora de llegada o del instante de inicio de atención que requiere el cálculo, la espera es cero. Una llegada ausente se representa como nula.
- La implementación inicial amplió `App.tsx` y `lib/roles.ts` para registrar la ruta y el menú. El filtro global existente traduce `NO_ES_QUIEN_ATIENDE` a 403.
- La sala muestra solo citas que iniciaron en el día local. Una cita de ayer que continúe `EN_ATENCION` deja de verse a medianoche. El aviso de M2-010 cierra la cita.
- Si una cita carece de hora de llegada, el nombre accesible de su acción indica «sin hora de llegada».
- La verificación de `ATENCION_FINALIZADA` corresponde a M2-010 según el contrato. El enlace a M1 usa los parámetros que lee su pantalla. La suite verifica el enlace y la navegación simulada. Queda pendiente comprobar la apertura y las alertas vigentes con ambas aplicaciones en ejecución.

### T020 · Alertas vigentes en la atención de M1

**Decisión de diseño (por confirmar con el equipo; anotada en las Notes del plan).** En `modulo-1-pacientes/frontend/src`, la consulta individual existente es `fichaResumida` de `api/historia.ts`. Se completó el tipo de `mascota.alertas` con `tipo` y `texto` según `GET /api/pacientes/{mascotaId}`. En `api/mascotas.ts` la lectura es por tutor y usa `descripcion`. Se reutilizan su tipo de alerta y las etiquetas de Registro. El backend y el contrato se conservan.

En `pages/clinica/RegistrarAtencionClinicaPage.tsx`, el detalle consulta la ficha en cuanto conoce la mascota. La carga es independiente del formulario. El aviso muestra cada tipo y su texto, se oculta si la lista está vacía y recomienda revisar la ficha si la consulta falla. Al cambiar de mascota se descarta la respuesta anterior. La sala de M2 conserva la copia de la cita.

El orquestador debe ejecutar `pages/clinica/IngresoYAlertasDeAtencion.test.tsx` en el frontend de M1 antes de marcar T020.

## Cómo probar

En `modulo-2-agenda`, ejecutar `npm run typecheck`, `npm run lint`, `npx prettier --check "src/**/*.ts" "test/**/*.ts"`, `npm test -- --runInBand`, `npm run test:e2e -- --runInBand` y `npm run build`.

En `frontend/`, ejecutar `npm run build` y `npm test -- --maxWorkers=2 --minWorkers=1`. En esta corrida, TypeScript pasó y esbuild recibió un error de acceso al cargar `vite.config.ts` desde las CLI. La compilación de producción y las pruebas pasaron en procesos separados mediante las API de Vite y Vitest con la configuración del proyecto y dos trabajadores como máximo para Vitest.

### Pruebas de la vuelta 1

- Jest verifica el valor local de `PACIENTES_FRONT_URL`, la aceptación de una barra final, el rechazo de `ftp:`, consulta y fragmento, la espera de cero cuando la llegada es posterior al reloj y el orden existente.
- Las e2e envían `1e20` y `9007199254740993` como números en el JSON para atender y devolver. Los cuatro casos reciben HTTP 409 con `VERSION_EN_CONFLICTO` y conservan el estado y la versión de la cita.
- Vitest distingue las acciones de dos mascotas llamadas Luna por la hora local. Comprueba que se limpia el intervalo al desmontar y que la tabla sigue visible hasta que responda la recarga automática o posterior a devolver.

La prueba de SC-001 de M2-008 registra la llegada inmediatamente después de cargar la sala. Comprueba que a los 24.999 ms sigue pendiente el refresco y que a los 25.000 ms Luna aparece con la respuesta simulada, antes de 30.000 ms. Pasó mediante la API de Vitest.

### PostgreSQL

La suite `test/integration/citas/consultar-sala-de-espera.repository.spec.ts` requiere PostgreSQL con las migraciones existentes y `TEST_DATABASE_URL`. El orquestador reportó 63 de 63 pruebas de integración aprobadas en la corrida previa. Pasaron los cuatro casos de M2-009. Se verificaron el aislamiento con UUID compartido, dos tomas simultáneas, una devolución contra una toma y el p95 inferior a 200 ms para 30 listas de 50 citas y 30 tomas.

La vuelta 1 agregó «Tomar contra cancelar la misma versión en sala: solo se aplica la acción ganadora». La prueba comprueba que el intento rechazado recibe `VERSION_EN_CONFLICTO` o `TRANSICION_NO_PERMITIDA` y que el estado final y la versión reflejan la acción que ganó. Pasó en PostgreSQL el 12-dic, en una corrida de 64 de 64 pruebas de integración.

## Rupturas controladas

Cada cambio temporal hizo fallar la prueba indicada. Se restauraron los bytes originales y se comparó el SHA-256 antes y después de cada ruptura.

| Regla alterada | Prueba que falló | SHA-256 restaurado |
|---|---|---|
| Orden de urgencias | Orden: urgencias por llegada, programadas por inicio y desempate por citaId | `5bf95a4e8e7e1e2aafa4209b5a67227bfed1e4ccae1e1a1d84f3dee2ed4f54b9` |
| Filtro de hoy | El acceso a la sala acota clínica, sede, hoy local y los dos estados | `a20ec72b1abc25f7c30f488fa6fc7617acabc06ad1d217d540989c9ac7dabc1a` |
| Filtro de sede | El acceso a la sala acota clínica, sede, hoy local y los dos estados | `a20ec72b1abc25f7c30f488fa6fc7617acabc06ad1d217d540989c9ac7dabc1a` |
| Transición de atender | Comprueba las dos transiciones para PROGRAMADA | `d2edaef32abfc44a6f06e2917d3a9627155c91578574277cae2c6a791ad1fa13` |
| Transición de devolver | Comprueba las dos transiciones para EN_SALA | `d2edaef32abfc44a6f06e2917d3a9627155c91578574277cae2c6a791ad1fa13` |
| Quién puede devolver | De otro: comprueba al responsable antes de la versión | `5391c381c19f6cef36fac9fc44359383a966fd5937ffc3e2f10542cdce469b38` |
| Prioridad transición antes de versión | Ya tomada: la transición se comprueba antes de la versión | `5391c381c19f6cef36fac9fc44359383a966fd5937ffc3e2f10542cdce469b38` |
| Campos SQL de quien atiende | El UPDATE de atender escribe los tres campos de atención y conserva la llegada | `c647299ceb21e6c442557346f5ae3580f8a12fe4d7f2aaff760327c0ed25c07e` |
| Conservar llegada | El UPDATE de devolver conserva llegada_en y limpia los tres campos de atención | `c647299ceb21e6c442557346f5ae3580f8a12fe4d7f2aaff760327c0ed25c07e` |
| URL de atención | Atender: escribe al veterinario del token aunque la cita esté asignada a otro y devuelve el enlace | `5391c381c19f6cef36fac9fc44359383a966fd5937ffc3e2f10542cdce469b38` |
| Clínica en la lista | El acceso a la sala acota clínica, sede, hoy local y los dos estados | `a20ec72b1abc25f7c30f488fa6fc7617acabc06ad1d217d540989c9ac7dabc1a` |
| Clínica en el bloqueo | Bloqueo y UPDATE filtran por clínica y el UPDATE usa la versión esperada | `c647299ceb21e6c442557346f5ae3580f8a12fe4d7f2aaff760327c0ed25c07e` |
| Clínica en el UPDATE | Bloqueo y UPDATE filtran por clínica y el UPDATE usa la versión esperada | `c647299ceb21e6c442557346f5ae3580f8a12fe4d7f2aaff760327c0ed25c07e` |
| Refresco a 25 segundos | SC-001 de M2-008 falló con 30 segundos. A los 25.000 ms solo se había consultado la carga inicial. | `c2e0f9a2e42bce07e0a24e609469b7dba1428de4fcbdacfd10a4d78f3cdbc1bf` |
| Mínimo de cero para los minutos de espera | La espera es cero si la llegada es posterior al reloj de la consulta. Sin el recorte recibió −1. | `5bf95a4e8e7e1e2aafa4209b5a67227bfed1e4ccae1e1a1d84f3dee2ed4f54b9` |
| Zona clínica en el nombre accesible de los botones | La llegada usa la zona de la clínica y puede caer el día siguiente | `ffbab7a70e1f1ac69cc34462e3731c073330973cafd60221ce3ab3a56e362361` |

En la vuelta 2 se repitió la ruptura de orden con el código actual. Al quitar el desempate por `citaId`, la prueba recibió `programada-b` antes de `programada-a`. Al omitir `zona` en la llamada a `formatearHora` dentro de `pacienteConLlegada`, los botones mostraron «llegó 16:05» y la prueba falló al buscar «Atender a Luna, llegó 11:05» en `Pacific/Kiritimati`.

En PostgreSQL, el orquestador también invirtió las comprobaciones de versión y transición. La ruptura hizo fallar «Dos veterinarios intentan tomar la misma versión, uno gana y el otro recibe el error de transición».
