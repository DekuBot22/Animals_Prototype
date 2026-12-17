<!-- Feature M2-012 -->
# Implementación de Registrar ingreso a hospitalización

[Especificación](../1-functional/registrar_ingreso_a_hospitalizacion.md) · [Plan](../2-technical/plan.md) · [Casos de prueba](../4-testing/TC-012-registrar-ingreso-a-hospitalizacion.md)

## Recorrido

1. `POST /api/hospitalizaciones` exige rol `VETERINARIO` y sede activa. El caso de uso valida la entrada y consulta la ficha de M1 antes de abrir la transacción.
2. En la transacción bloquea la jaula de la clínica, comprueba que exista en la sede activa y siga vigente. Después verifica estancia activa, estado de servicio, ocupación, tamaño y área. Edición y cambios de estado de M2-002 bloquean la misma fila antes de consultar ocupación.
3. El reloj inyectado fija un instante para la estancia y el tramo. Una sola transacción guarda la estancia con las copias y el tramo con la tarifa y categoría vigentes al ingreso. Los índices parciales protegen ambos límites de concurrencia. Para `P2010` con SQLSTATE `23505`, las claves `(clinica_id, jaula_id)` y `(clinica_id, mascota_id)` se traducen a `JAULA_OCUPADA` y `MASCOTA_YA_HOSPITALIZADA`, ambos HTTP 409. También se reconocen los nombres de esos índices. Las demás violaciones, incluida la clave primaria, siguen al manejo general.
4. La pantalla consulta la ficha y la disponibilidad, envía el ingreso con la sede activa y muestra la hora de la clínica. Si el enlace trae un `atencionId` que no es un UUID, lo omite del POST y muestra el aviso de ingreso sin atención. Después del éxito o de un conflicto de disponibilidad de jaula actualiza la lista.

## Archivos por capa

Rutas relativas a `modulo-2-agenda/`. Las listas entre llaves enumeran los archivos de la carpeta.

| Capa | Archivos | Requisito |
|---|---|---|
| Dominio | `src/domain/model/hospitalizacion/{hospitalizacion,tramo}.ts`, `src/domain/errors/{jaula-fuera-de-servicio,mascota-ya-hospitalizada,requiere-aislamiento,tamano-no-compatible}.error.ts` | FR-001 a FR-004, BR-001 y BR-002. Validación y copias de ingreso, reglas de jaula y congelación. |
| Puertos y aplicación | `src/domain/ports/in/hospitalizacion/registrar-ingreso-a-hospitalizacion.use-case.ts`, `src/domain/ports/out/hospitalizacion/{hospitalizacion,tramo-hospitalizacion,jaula}.repository.port.ts`, `src/application/services/hospitalizacion/{registrar-ingreso-a-hospitalizacion,gestionar-jaulas-y-tarifas-de-estancia}.service.ts` | FR-001 a FR-005, NFR-001. Orden de validación, datos de M1, reloj y exclusión mutua con M2-002. |
| Persistencia | `prisma/schema.prisma`, `prisma/migrations/20261212000100_registrar_ingreso_a_hospitalizacion/migration.sql`, `src/infrastructure/adapters/out/persistence/hospitalizacion/{prisma-hospitalizacion.repository,prisma-tramo-hospitalizacion.repository,prisma-jaula.repository,prisma-ocupacion-jaulas.adapter,error-duplicado-hospitalizacion}.ts` | FR-003 a FR-005, BR-002 y NFR-001. Tablas, claves de clínica, ocupación y traducción de duplicados. Se retira `ocupacion-jaulas-libre.adapter.ts`. |
| HTTP y configuración | `src/infrastructure/adapters/in/http/hospitalizacion/registrar-ingreso-a-hospitalizacion.controller.ts`, `src/infrastructure/config/hospitalizacion.module.ts` | FR-001 a FR-005, T022. Rol, sede, DTO, OpenAPI y registro de puertos. |
| Pantalla | `frontend/src/api/hospitalizacion.ts`, `frontend/src/pages/hospitalizacion/RegistrarIngresoAHospitalizacionPage.tsx`, `frontend/src/{App.tsx,lib/roles.ts}` | US1, T018 y lado M2 de T020. Buscador compartido, ficha, errores, formulario y menú. |
| Pruebas | `test/unit/hospitalizacion/registrar-ingreso-a-hospitalizacion.service.spec.ts`, `test/e2e/registrar-ingreso-a-hospitalizacion.e2e-spec.ts`, `test/integration/hospitalizacion/{registrar-ingreso-a-hospitalizacion,gestionar-jaulas-y-tarifas-de-estancia}.repository.spec.ts`, `test/support/{hospitalizaciones,jaulas}.ts`, `frontend/src/pages/hospitalizacion/RegistrarIngresoAHospitalizacionPage.test.tsx` | Escenarios, límites, consulta de ocupación, carreras, controles de PostgreSQL y pantalla. La vuelta 1 incorpora las pruebas descritas abajo. |

Se agrega la marca M2-012 a tres archivos de la base. `prisma/schema.prisma` incorpora los dos modelos. `frontend/src/App.tsx` y `frontend/src/lib/roles.ts` enlazan la pantalla con la sesión y el menú.

## Decisiones y contrato

- Las decisiones del orquestador están en las Notes del plan. El filtro global y el cliente de M2-003 conservan sus códigos y mensajes.
- **Decisión de implementación (por confirmar).** Los campos opcionales aceptan omisión. Un diagnóstico en blanco se guarda como nulo. Se reutiliza el reloj inyectado de Horarios. Su instante se lee después de validar la jaula y antes de persistir los dos registros.
- **Decisión de implementación (por confirmar).** La atención de la URL queda ligada a la selección inicial de la mascota. Al cambiar de mascota manualmente, el formulario abandona esa vinculación.
- El ingreso genera una estancia y su versión inicial. La pantalla recarga disponibilidad de jaulas después de un éxito o de un conflicto de jaula. Los conflictos de versión corresponden a modificaciones posteriores de la estancia.
- El ingreso reutiliza `S-M1-01` de Pacientes. No se agregaron dependencias ni se modificó el contrato entre módulos.

### T020 · Hospitalizar desde una atención de M1

En `modulo-1-pacientes`, `src/infrastructure/config/entorno.ts` valida `AGENDA_FRONT_URL` al arrancar. Acepta HTTP o HTTPS sin consulta ni fragmento. Si falta o está en blanco, `modulo.config.ts` aporta `http://localhost:5172`. En producción se configura la dirección pública de Agenda. `clinica.module.ts` inyecta el valor en `RegistrarAtencionClinicaService`.

El caso de uso quita las barras finales y construye `urlIngresoHospitalizacion` con `URLSearchParams` y los identificadores de la mascota y la atención consultadas. El campo de `AtencionVista` se documenta en `AtencionDetalleDto` para `GET /api/atenciones/{atencionId}`. En `frontend/src/api/atenciones.ts` lo recibe `AtencionApi`. En `RegistrarAtencionClinicaPage.tsx`, «Hospitalizar» llama a `navegador.ir` en la misma pestaña para `VETERINARIO`, tanto en borrador como en finalizada. Agenda valida el ingreso.

En M1, `entorno.spec.ts` cubre el valor local, la URL válida y las inválidas. `registrar-atencion-clinica.e2e-spec.ts` comprueba el destino y OpenAPI. El orquestador debe ejecutar `IngresoYAlertasDeAtencion.test.tsx` en el frontend de M1 antes de marcar T020. El caso de administración monta directamente el editor para comprobar el botón incluso sin la guarda de ruta.

## Cómo probar

En M2 ejecutar `npm run typecheck`, `npm run lint`, `npx prettier --check "src/**/*.ts" "test/**/*.ts"`, `npm test -- --runInBand`, `npm run test:e2e -- --runInBand` y `npm run build`. Validar el esquema con `DATABASE_URL` ficticia para `npx prisma validate`.

En `frontend/` ejecutar `npx tsc --noEmit` y `npm test`, y verificar con Prettier la página y su prueba. En la vuelta 1, la CLI de Vitest falló al resolver `vite.config.ts` con esbuild por permisos. La suite completa pasó mediante la API de Vitest con React, jsdom y la inicialización de pruebas del proyecto configurados en línea.

Con `TEST_DATABASE_URL` y las migraciones aplicadas, ejecutar `npm test -- --runInBand test/integration/hospitalizacion`. La carrera de la misma jaula tiene una variante con ocupación simulada obsoleta para forzar el índice parcial incluso cuando el bloqueo serializa la escritura.

## Correcciones de la vuelta 1

La corrida real del orquestador aprobó 82 de 84 pruebas con PostgreSQL y RabbitMQ. Pasó la integración de aislamiento y ocupación de T017. Fallaron «Dos ingresos simultáneos en la misma jaula» con lectura obsoleta `true` y «La misma mascota en dos jaulas a la vez solo tiene una estancia activa». Ambos errores llegaron a Prisma como `P2010` con `23505` y un `meta.message` con las columnas de la clave. La traducción anterior esperaba el nombre del índice y dejaba escapar el error de Prisma. [Salida de la corrida real](../../../../_orquestacion/resultado-pruebas-reales.txt)

- Las unitarias usan los dos mensajes literales de esa corrida y cubren la compatibilidad con nombres de índice y el manejo general de la clave primaria. La prueba de tarifa registra un ingreso con el servicio y le da una jaula nueva en cada lectura. Después cambia la tarifa en el doble y comprueba que el tramo enviado a persistencia conserva `80000.00`.
- La integración de carrera comparte la espera de `cambiarEstado` mediante `pg_blocking_pids`. La prueba nueva pausa el ingreso tras insertar el tramo y, cuando el administrador está bloqueado, deja confirmar el ingreso. `editar` debe recibir `JAULA_OCUPADA` y la jaula debe conservar el área y el tamaño máximo iniciales. Otra integración llama a `guardar` con una versión obsoleta y exige `false` y una fila idéntica.
- Vitest comprueba el mensaje del POST para `REQUIERE_AISLAMIENTO`, el mensaje y un segundo `GET /api/jaulas` para `JAULA_OCUPADA`, y el aviso y la omisión de `atencionId` con un enlace inválido.
- El orquestador repitió PostgreSQL y RabbitMQ tras la vuelta 1, el 12-dic-2026: **86 de 86**, con las dos carreras corregidas y las integraciones nuevas de edición y versión.

## Rupturas controladas

Los hashes completos de cada fila ejecutada coinciden antes del cambio y después de restaurar los bytes originales.

| Regla | Cambio temporal y prueba | Resultado | SHA-256 original y restaurado |
|---|---|---|---|
| Aislamiento | Quitar la validación del área en `hospitalizacion.ts`. E2e «Infeccioso». | Falló con 201 cuando esperaba 409. | `B6569219BF1AE2F297C29E41212286E24B2421E6AE15C37D3C71C8614F92DF94` |
| Tamaño | Quitar `admiteTamano` en `hospitalizacion.ts`. E2e «Tamaño». | Falló con 201 cuando esperaba 409. | `B6569219BF1AE2F297C29E41212286E24B2421E6AE15C37D3C71C8614F92DF94` |
| Tramo abierto único (orquestador) | Quitar `tramo_hospitalizacion_jaula_abierta_uq` de la migración y recrear la base de pruebas. Integración «Dos ingresos simultáneos en la misma jaula», variante de lectura obsoleta. | Falló esa prueba, y solo esa por esta causa. | `a24a5bc28675231f9332cda368000f2931de9b2690dfc143ec5393b159da018b` (migración) |
| Bloqueo en `editar` y `cambiarEstado` (orquestador) | Cambiar `bloquearJaula` por `buscarJaula`, sin bloqueo, en las dos operaciones de M2-002, en la misma corrida que la fila anterior. Integraciones de carrera con el administrador. | Fallaron las tres: `cambiarEstado` a `FUERA_DE_SERVICIO` y a `ARCHIVADA`, y `editar`. | `b093e8fd25601d8b85eea54386f08d0d10f532a1fbdcf19f6def9806e5546e3f` (servicio de M2-002) |
| Tarifa congelada, implementación inicial | Hacer que el tramo lea la tarifa vigente de la jaula en cada acceso en `tramo.ts`. Unitaria anterior «Tarifa congelada». | Falló con `90000.00` cuando esperaba `80000.00`. Después se reescribió la prueba para pasar por el servicio y usar lecturas sin referencias compartidas. | `3B650077A56A3725B6DDD940C9793EC887DD9F669147829874E9F406AC0EF65F` |

Antes de aplicar las correcciones, las dos unitarias con mensajes de PostgreSQL fallaron porque recibieron `PrismaClientKnownRequestError`. La prueba de enlace inválido falló en Vitest por la ausencia del aviso.

