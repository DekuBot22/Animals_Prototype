<!-- Feature M2-001 -->
# Implementación de Gestionar horarios de veterinarios

[M2-001 en la spec](../1-functional/gestionar_horarios_de_veterinarios.md) · [Plan](../2-technical/plan.md) · [S-M0-01](../2-technical/contracts/S-M0-01-consultar-datos-de-plataforma.md) · [Casos de prueba](../4-testing/TC-001-gestionar-horarios-de-veterinarios.md)

## Recorrido

- La pantalla `/configuracion/horarios` pide en paralelo la lista de veterinarios, los bloqueos y la sincronización de clínica y sedes. Al guardar franjas envía el conjunto semanal completo con la versión que leyó. Si recibe `VERSION_EN_CONFLICTO`, recarga e informa el motivo.
- Las siete rutas pasan por los guards y el contexto de la base. El controlador valida el cuerpo, la consulta y los identificadores y entrega el contexto al caso de uso a través del puerto existente. Los roles y ejemplos están en `/docs`.
- `GET /admin/veterinarios` solicita a M0 los veterinarios activos y sus sedes, actualiza la copia de veterinarios y presenta también a los retirados que conservan franjas. Si Plataforma no está disponible, devuelve `COPIA_LOCAL` con la fecha de la última copia de veterinarios y las sedes de `datos_sede`. La pantalla toma los nombres de esta respuesta. `GET /api/veterinarios` usa el almacenamiento de Agenda y la sede activa del usuario.
- `PUT /admin/veterinarios/{veterinarioId}/franjas` lee veterinarios y sedes de Plataforma antes de guardar. Para asignar franjas, valida al veterinario, sus sedes, las horas y los cruces semanales. La pantalla mantiene las franjas del retirado en solo lectura y ofrece «Quitar todas las franjas» cuando el origen es Plataforma. La lista vacía usa una operación que compara e incrementa la versión y borra las franjas del retirado en una transacción, conservando su estado local. Ambos caminos consultan el puerto de citas y devuelven `citasFueraDeHorario`.
- Un bloqueo se comprueba contra las citas activas del veterinario. Si hay cruce, el filtro devuelve `CITAS_EN_BLOQUEO` con `citas` para que el administrador pueda identificarlas. La lista y el borrado usan la clínica de la petición y funcionan con la copia local. La lista serializa `inicio`, `fin` y `creadoEn` con el offset de la clínica.
- `POST /admin/plataforma/sincronizar` copia la clínica y sus sedes en una transacción después de validar ambas respuestas. El acceso a datos de horarios expone la lectura local para M2-017.

## Archivos por capa

Rutas relativas a `modulo-2-agenda/`.

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `src/domain/model/horarios/franja.ts`, `agenda-veterinario.ts`, `bloqueo.ts`, `cita-en-agenda.ts`, `datos-clinica-sede.ts` | FR-001 a FR-006. Horas, cruces, rangos, definición de cita activa y copias mínimas. |
| Errores | `src/domain/errors/{error-dominio,horarios.error}.ts` | Errores tipados con código, estado, mensaje y datos extra opcionales. |
| Puertos | `src/domain/ports/in/horarios/gestionar-horarios-de-veterinarios.use-case.ts`, `src/domain/ports/out/plataforma.port.ts`, `src/domain/ports/out/horarios/horarios.repository.port.ts` y `citas-en-rango.port.ts` | Entrada HTTP, S-M0-01, persistencia transaccional y extensión para consultar citas. |
| Aplicación | `src/application/services/horarios/gestionar-horarios-de-veterinarios.service.ts` | FR-001 a FR-006 y NFR-001. Orquesta fuentes, versión, fechas y reglas por clínica. |
| HTTP y configuración | `src/infrastructure/adapters/in/http/horarios/gestionar-horarios-de-veterinarios.controller.ts` y `horarios.dto.ts`, `src/infrastructure/adapters/in/http/errores/{error-api,filtro-excepciones}.ts`, `src/infrastructure/config/horarios.module.ts`, `src/app.module.ts` | Siete rutas, documentación, datos extra del error, inyección de puertos y reloj. |
| HTTP saliente | `src/infrastructure/adapters/out/http/plataforma-http.client.ts` | S-M0-01, validación del contrato y reutilización de `ClienteHttpBase` y su fábrica. |
| Persistencia | `src/infrastructure/adapters/out/persistence/horarios/prisma-horarios.repository.ts` y `citas-en-rango-vacio.adapter.ts`, `prisma/schema.prisma`, `prisma/migrations/20261208000100_gestionar_horarios_de_veterinarios/migration.sql` | Cinco tablas, aislamiento por clínica, reemplazo atómico, restricción SQL de cruces y adaptador de citas que sustituirá M2-005. |
| Frontend | `frontend/src/api/{horarios,http}.ts`, `frontend/src/App.tsx`, `frontend/src/lib/roles.ts`, `frontend/src/pages/horarios/{GestionarHorariosDeVeterinariosPage,FranjasSemanales,BloqueosVeterinario}.tsx` y `fecha-bloqueo.ts` | Pantalla de administración, horario local de la clínica, bloqueos, citas, sincronización, carga, vacío y errores legibles. |
| Pruebas | `test/{unit,integration}/horarios/`, `test/unit/infrastructure/http/contexto-y-filtro.spec.ts`, `test/e2e/gestionar-horarios-de-veterinarios.e2e-spec.ts`, `test/contract/s-m0-01.client.contract.spec.ts`, `test/support/horarios.ts`, `test/architecture/marca-y-aislamiento.spec.ts`, `frontend/src/pages/horarios/GestionarHorariosDeVeterinariosPage.test.tsx` | Escenarios funcionales, campos reservados del filtro, contrato, concurrencia, arquitectura e integración real. |

## Decisiones y límites de verificación

- **Decisión de diseño (por confirmar con el equipo).** Un acceso a datos por contexto reúne los cinco modelos. Las claves de negocio incorporan `clinica_id`, los cambios de franjas usan comparación de versión y una exclusión GiST protege la misma semana incluso entre sedes. Las franjas quedan en PostgreSQL como `time`. Se leen y escriben como texto por SQL parametrizado para conservar `24:00`. El script `_orquestacion/pruebas-reales.ps1` ya lista `btree_gist` para Agenda.
- **Decisión de diseño (por confirmar con el equipo).** Los rangos son semiabiertos. Una cita cuya hora de inicio coincide con el fin del bloqueo queda fuera del bloqueo. Si una hora de formulario se repite al cambiar de offset, se toma el primer instante de la zona de la clínica. Se rechazan las horas locales inexistentes.
- **Decisión de diseño (por confirmar con el equipo).** `CITAS_EN_BLOQUEO` entrega `citas: [{ citaId, inicio, mascotaNombre }]` como datos extra. El filtro protege los campos estándar de `ErrorApi`, incluido `detalles` cuando el error lo omite. Sin una copia de veterinarios guardada, la respuesta local trae `sincronizadoEn: null`. Jest recoge el contrato como `s-m0-01.client.contract.spec.ts` y su referencia al contrato se resuelve desde el archivo.
- **Decisión de diseño (por confirmar con el equipo).** La actividad en M0, las sedes y los cruces se validan al asignar franjas. Con una lista vacía y M0 disponible, la copia local permite identificar al retirado y quitar sus franjas con el control de versión. `citasFueraDeHorario` considera las citas futuras y un veterinario sin franjas no se puede bloquear.
- El adaptador de citas está vacío hasta M2-005. El e2e de bloqueos inyecta dos citas y el de franjas comprueba la respuesta de FR-006 con el doble. La comprobación de espacios usa el dominio de horarios. La pantalla de agenda, la reprogramación, las urgencias reales y el envío de recordatorios corresponden a M2-005, M2-006, M2-007 y M2-017.
- SC-001 se comprobó con los casos de cruces y de dos escrituras con la misma versión, incluida la exclusión SQL en PostgreSQL. SC-002 requiere medir el alta real de citas en M2-005 y acordar cómo se cuentan las urgencias, que pueden quedar fuera de horario.
- T004 ya estaba cubierta en la base. `.env.example` incluye ambas variables y `modulo.config.ts` las declara al validador de entorno. La feature usa la fábrica existente. Se emplearon las dependencias instaladas.

## Cómo probar

En Agenda, ejecutar `npm run typecheck`, `npm run lint`, `npx prettier --check "src/**/*.ts" "test/**/*.ts"`, `npm test -- --runInBand`, `npm run test:e2e -- --runInBand` y `npm run build`. El 9 de diciembre de 2026, el orquestador aplicó la migración (T002) y verificó los tres casos originales en PostgreSQL (T009 y T016). `TEST_DATABASE_URL` habilita la suite con la migración aplicada. Tras la vuelta 1, el orquestador aprobó también los dos casos de borrado de franjas y sincronización anterior (26 de 26 pruebas de integración, 9-dic-2026).

En `frontend/`, ejecutar `npm run build` y `npm test -- --maxWorkers=2 --minWorkers=1`. Fuera del entorno aislado de Codex, el orquestador corrió ambos comandos tal cual: el build terminó sin errores y pasaron 44 pruebas en 8 archivos.

## Rupturas controladas

En la retoma se ejecutó cada prueba por separado con Jest e2e y se restauraron los archivos byte por byte. La igualdad SHA-256 se verificó en cada restauración.

| Regla | Cambio temporal | Resultado |
|---|---|---|
| Cruce entre sedes | Comparar únicamente franjas de la misma sede | «Franja superpuesta entre sedes» falló. Esperaba 409 y recibió 200. |
| Múltiplos de 15 | Admitir cualquier minuto | `FRANJA_INVALIDA` con 08:05 falló. Esperaba 400 y recibió 200. |
| Medianoche | Admitir fin anterior al inicio | `FRANJA_INVALIDA` con 23:00–01:00 falló. Esperaba 400 y recibió 200. |
| M0 caído | Permitir que PUT use la copia del veterinario | «M0 no responde» falló. Esperaba 424 y recibió 200. |
| Bloqueo con citas | Desactivar el rechazo de citas activas | «Citas en el rango» falló. Esperaba 409 y recibió 201. |
| Aislamiento de lectura | Listar la copia de la clínica A desde la clínica B | «Aislamiento» falló porque B recibió franjas y una copia que pertenecían a A. |
| Aislamiento de franjas | Escribir en A en una petición de B | «Aislamiento» esperaba 200 al guardar en la agenda de B y recibió 409 por la versión de A. |
| Aislamiento de bloqueos | Usar la clínica A al intentar borrar desde B | «Aislamiento» esperaba 404 y recibió 204. |
| Aislamiento de copias | Guardar en A la clínica y las sedes recibidas para B | «Aislamiento» falló al consultar la copia de A, que contenía el nombre de B. |
| Retiro de franjas en la vuelta 1 | Desviar el borrado del retirado al reemplazo que vuelve a copiarlo como activo | «Quitar las franjas del veterinario retirado conserva la copia inactiva» falló. Esperaba `activoEnM0: false` y recibió `true`. |

Se restauró el servicio de horarios byte por byte tras la ruptura de la vuelta 1. El SHA-256 antes de modificarlo y después de restaurarlo fue `910441B8F2858FD4E4873C9084EFF4202FD0AA64D314D504402E001143DE811A`.

El orquestador también retiró temporalmente el filtro por `clinica_id` de Prisma y comprobó que fallaba el caso de aislamiento en PostgreSQL.

Rupturas del orquestador tras la vuelta 1 (cada archivo se restauró y su SHA-256 coincidió):

| Regla | Ruptura | Resultado |
|---|---|---|
| Extras del error de dominio | Quitar `...extras` del cuerpo en `filtro-excepciones.ts` | Falló «incluye los extras de dominio y reserva todos los campos estándar». |
| Fechas de bloqueos con offset | Devolver `inicio` en UTC en `GET /admin/bloqueos` | Falló la e2e «Bloqueo impide ofrecer un espacio con horario durante las vacaciones». |
| Sedes desde la copia local | Devolver `sedes` vacía cuando M0 no responde | Falló la e2e «GET /admin/veterinarios devuelve los nombres y estados de las sedes de la copia local». |
| Nombres de sede en la pantalla | Pasar una lista vacía de sedes a las franjas | Fallaron tres pruebas de Vitest de la pantalla. |
| Borrado sin reactivar en PostgreSQL | Poner `activoEnM0: true` al quitar franjas en el acceso a datos | Falló en PostgreSQL «Quitar franjas respeta clínica y versión y conserva la copia inactiva». |
