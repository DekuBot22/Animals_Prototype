# Implementación: Registrar fallecimiento (M1-005)

**Spec**: [registrar_fallecimiento.md](../1-functional/registrar_fallecimiento.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato del evento**: [evento-MASCOTA_INACTIVADA.md](../2-technical/contracts/evento-MASCOTA_INACTIVADA.md) (copia de `docs/contratos-integracion.md` de la raíz, que manda)
**Caso de prueba**: [TC-005-registrar-fallecimiento.md](../4-testing/TC-005-registrar-fallecimiento.md)
**Rama**: `feature/M1-005-registrar-fallecimiento` (la crea el usuario)

Mapa de dónde está el código de M1-005 por capas hexagonales. Es una extensión («extend») de M1-004: no crea tablas ni contexto nuevo; reutiliza el contexto `registro` (`registro.module.ts`), el `MascotaRepositoryPort` y el estado `FALLECIDA` que M1-004 ya tenía (M1-004 dejó dicho que el paso a «Fallecida» no era de su alcance), el outbox con `FabricaSobres`, el patrón de versión con `updateMany` y el decorador `@UsuarioActual()`.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M1-005`. Los archivos de M1-004 o de la base que esta feature tocó llevan `// Feature M1-005` debajo de su marca original.

---

## 1. Recorrido de una petición

`POST /api/mascotas/{mascotaId}/fallecimiento` con el token de una recepcionista que registra el fallecimiento de Luna con fecha de ayer:

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId
     ─► JwtAuthGuard                 token RS256 de M0
     ─► RolesGuard                   @Roles('RECEPCIONISTA','VETERINARIO'): ADMIN_CLINICA y CAJERO reciben 403 PROHIBIDO
     ─► ParseUUIDPipe + ValidationPipe   id mal formado → 404 MASCOTA_NO_ENCONTRADA; cuerpo → 400 DATOS_INVALIDOS
     ─► RegistrarFallecimientoController  solo traduce HTTP
     ─► RegistrarFallecimientoService     (la clínica y el responsable salen del token)
          └─ TransaccionPort.ejecutar ──► una transacción:
                MascotaRepositoryPort.buscar            404 MASCOTA_NO_ENCONTRADA si no existe o es de otra clínica
                Mascota.exigirActiva                    409 MASCOTA_FALLECIDA (un segundo registro termina aquí: sin cambio ni aviso)
                versión leída ≠ versión enviada         409 VERSION_EN_CONFLICTO
                Mascota.registrarFallecimiento          Fallecimiento.registrar: DATOS_INVALIDOS (fecha o causa mal formadas)
                                                        o 400 FECHA_FALLECIMIENTO_INVALIDA (fuera de nacimiento..hoy)
                MascotaRepositoryPort.guardar           UPDATE … WHERE id AND clinica_id AND version; escribe estado, fecha, causa, quién y cuándo
                MascotaEventosPort.mascotaInactivada    ──► FabricaSobres.crear (clínica, zona y correlación de la petición)
                                                            └─ OutboxPort.agregar ──► INSERT en outbox_evento (misma transacción)
     ─► se vuelve a leer la mascota y se responde
◄─── 200 { mascotaId, estado: "FALLECIDA", version }
```

El relevo del outbox de la base (cada segundo, con *publisher confirms*) publica la fila en `veterinaria.events` con la routing key `pacientes.mascota.inactivada`; M2-011 la consume en `agenda.mascota-inactivada` y cancela las citas y recordatorios.

- **Atomicidad (NFR-001).** El cambio de estado y la fila del outbox van en una sola transacción: si el outbox falla, la mascota sigue `ACTIVA` (prueba unitaria, e2e y de integración con rollback real).
- **Un aviso por fallecimiento (SC-001).** `exigirActiva` va antes de guardar y de publicar: una fallecida no genera otro aviso. Con dos peticiones a la vez con la misma versión, el `UPDATE … WHERE version` deja pasar una sola (la otra recibe `VERSION_EN_CONFLICTO`) y solo esa publica.
- **Irreversible (BR-001).** No hay endpoint, método de dominio ni escritura que devuelva una mascota a `ACTIVA`; `PUT` y `PATCH …/tutor` de M1-004 ya rechazan a una fallecida con `MASCOTA_FALLECIDA`. Una prueba de arquitectura lo vigila.
- **Historia conservada (BR-002).** No se borra nada: la ficha sigue en la lista del tutor con su número de historia, que no se reutiliza (el contador solo avanza).
- **Quién y cuándo (FR-004).** `fallecimiento_registrado_por` (id de usuario del token) y `fallecimiento_registrado_en` (el mismo instante del `ocurridoEn` del aviso). Se devuelven en `fallecimiento` dentro de la ficha (`GET /api/tutores/{tutorId}/mascotas`, `PUT`, `PATCH …/tutor`).
- **Fechas.** La fecha de fallecimiento es una fecha de calendario (`YYYY-MM-DD`) y «hoy» es el de la zona de la clínica del token (no UTC ni el de la máquina). `registradaEn` y `ocurridoEn` llevan el offset de esa zona. La pantalla muestra la fecha de calendario sin pasarla por la zona horaria (si pasara, en Bogotá mostraría el día anterior).
- **Privacidad.** Ningún archivo de la feature usa `Logger` ni `console`; el adaptador de Prisma sigue reemplazando cualquier error inesperado por un mensaje sin datos.

---

## 2. Archivos por capa

### Dominio
| Archivo | Qué hace | Requisito |
|---|---|---|
| `src/domain/model/registro/fallecimiento.ts` | `Fallecimiento` (fecha, causa, quién, cuándo) y `Fallecimiento.registrar`: valida el dato (`DATOS_INVALIDOS` con todos los problemas) y después el rango de la fecha entre el nacimiento (si se conoce) y hoy | FR-001, FR-004 |
| `src/domain/model/registro/mascota.ts` (modificado) | `fallecimiento` en `DatosMascota`; `Mascota.registrarFallecimiento` (exige activa, pasa a `FALLECIDA`) | FR-002, FR-003, BR-001 |
| `src/domain/model/registro/mascota-inactivada.ts` | `MascotaInactivadaDatos` y `datosDeMascotaInactivada` (mapeador con los campos del contrato; `motivo = FALLECIMIENTO`) | FR-002, T008 |
| `src/domain/errors/fecha-fallecimiento-invalida.error.ts` | `FECHA_FALLECIMIENTO_INVALIDA` 400, «La fecha debe estar entre el nacimiento y hoy.» | T005 |
| `src/domain/ports/in/registro/registrar-fallecimiento.use-case.ts` | Puerto de entrada, comando y respuesta | T006 |
| `src/domain/ports/out/registro/mascota-eventos.port.ts` | Puerto de salida de la publicación del aviso | T006 |
| `src/domain/ports/in/registro/gestionar-mascotas.use-case.ts` (modificado) | `FallecimientoVista` y `MascotaVista.fallecimiento` | FR-004 |

Reutiliza `MascotaFallecidaError` y `MascotaNoEncontradaError` de M1-004 y `VersionEnConflictoError` de la base.

### Aplicación
| Archivo | Qué hace |
|---|---|
| `src/application/services/registro/registrar-fallecimiento.service.ts` | Caso de uso: busca, exige activa, versión, registra, guarda y publica, todo en una transacción |
| `src/application/services/registro/gestionar-mascotas.service.ts` (modificado) | La vista de la ficha trae `fallecimiento` (con `registradaEn` en la zona de la clínica) |

### Infraestructura
| Archivo | Qué hace |
|---|---|
| `src/infrastructure/adapters/in/http/registro/registrar-fallecimiento.controller.ts` | 1 endpoint con `@Roles('RECEPCIONISTA','VETERINARIO')` y OpenAPI |
| `src/infrastructure/adapters/in/http/registro/fallecimiento.dto.ts` | Cuerpo (`fecha`, `causa`, `version`) y respuesta, con Swagger |
| `src/infrastructure/adapters/in/http/registro/mascotas.dto.ts` (modificado) | `FallecimientoDto` en la ficha |
| `src/infrastructure/adapters/out/messaging/mascota-eventos.outbox.ts` | Arma el sobre con `FabricaSobres` y lo escribe con `OutboxPort.agregar` en la transacción |
| `src/infrastructure/adapters/out/persistence/registro/prisma-mascota.repository.ts` (modificado) | Lee el fallecimiento y `guardar` escribe estado y fallecimiento en el mismo `updateMany` con clínica y versión en el `where` (sigue habiendo un solo `updateMany`, sin SQL crudo) |
| `src/infrastructure/config/registro.module.ts` (modificado) | Cablea `MASCOTA_EVENTOS_PORT`, el caso de uso y el controller (T002) |
| `src/infrastructure/config/modulo.config.ts` | Sin cambios: `MASCOTA_INACTIVADA` → `pacientes.mascota.inactivada` ya estaba declarado en la base (T003) |
| `prisma/schema.prisma` (modificado), `prisma/migrations/20261201000500_registrar_fallecimiento/migration.sql` | Columna `fallecimiento_registrado_en`; CHECK de datos de fallecimiento solo si falleció (ahora con el instante), fecha no anterior al nacimiento y causa de hasta 500 caracteres. No crea tablas |

### Frontend
| Archivo | Qué hace |
|---|---|
| `frontend/src/pages/registro/RegistrarFallecimiento.tsx` | Ventana: advertencia de que no se puede deshacer, fecha (`min` = nacimiento, `max` = hoy en la zona de la clínica), causa opcional con contador, errores del servidor; ante `VERSION_EN_CONFLICTO`, `MASCOTA_FALLECIDA` o `MASCOTA_NO_ENCONTRADA` avisa, cierra y recarga |
| `frontend/src/pages/registro/GestionarMascotasPage.tsx` (modificado) | Botón «Registrar fallecimiento» solo en mascotas activas y para recepción y veterinaria (no para administración); en una fallecida muestra «Falleció el … · causa · registrado …» |
| `frontend/src/api/mascotas.ts` (modificado) | `FallecimientoApi` y `registrarFallecimiento` |
| `frontend/src/pages/registro/etiquetasDeMascotas.ts` (modificado) | `formatearFechaDeCalendario` |

### Pruebas
| Archivo | Cubre |
|---|---|
| `test/e2e/registrar-fallecimiento.e2e-spec.ts` (19) | Los 3 escenarios, validación del cuerpo, roles, aislamiento entre clínicas, versión, atomicidad, no hay «deshacer», historia conservada, SC-001 (también con envíos simultáneos), zona horaria y OpenAPI |
| `test/unit/registro/registrar-fallecimiento.service.spec.ts` (18) | Dominio (`Fallecimiento`, `Mascota.registrarFallecimiento`) y caso de uso con puertos simulados |
| `test/contract/mascota-inactivada.publicacion.spec.ts` (10) | **Contrato del evento**: lee `docs/contratos-integracion.md` (routing key, consumidores, tabla de campos y sobre de ejemplo) y lo compara con lo que el adaptador real escribe en el outbox, también el que sale del `POST` por la API |
| `test/integration/registro/registrar-fallecimiento.repository.spec.ts` (4) | Rollback real con el outbox, un solo aviso con dos peticiones a la vez, CHECK de la migración, aislamiento; **se omite sin `TEST_DATABASE_URL`** |
| `test/architecture/marca-y-aislamiento.spec.ts` (9 de M1-005) | Marcas, sin reactivación, orden dentro de la transacción, roles del controller, un solo `updateMany`, sin logs, evento declarado, migración |
| `test/support/contrato-mascota-inactivada.ts` | Lector del contrato y comprobación de un sobre contra él |
| `frontend/src/pages/registro/RegistrarFallecimiento.test.tsx` (12) | Permisos, ventana, reglas de la fecha, envío, errores del servidor y la ficha de una fallecida, con `fetch` simulado |

---

## 3. Cómo probar

```bash
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
cd frontend && npm test && npm run build
# Integración (necesita PostgreSQL con las migraciones aplicadas, incluida 20261201000500):
TEST_DATABASE_URL=postgresql://… npm test -- integration/registro/registrar-fallecimiento
```

## 4. Decisiones de implementación (por confirmar)

1. **Roles.** El plan y la spec dan `RECEPCIONISTA` y `VETERINARIO`; `ADMIN_CLINICA` recibe 403 (M1-004 sí deja a la administración editar mascotas, pero esta acción no se le da). Si la administración también debe registrarlo, es agregar el rol al `@Roles` y al botón.
2. **Columna nueva `fallecimiento_registrado_en`.** El plan dice «no crea tablas» y M1-004 ya había creado `fecha_fallecimiento`, `causa_fallecimiento` y `fallecimiento_registrado_por`, pero FR-004 pide también el «cuándo». `actualizado_en` no sirve: lo mueve cualquier cambio posterior (por ejemplo, el peso al finalizar una atención en borrador, M1-009). Por eso una migración propia (`20261201000500`) agrega la columna; no toca la migración de M1-004.
3. **Orden de los errores.** `MASCOTA_FALLECIDA` va antes de `VERSION_EN_CONFLICTO` (como en `PUT` de M1-004): a quien intenta registrarlo otra vez no se le invita a recargar y reintentar. Después, la versión, y por último la fecha.
4. **Qué es una fecha mal formada y qué es imposible.** Ausente, vacía, irreal (`2026-02-30`), con otro formato o que no es texto es `DATOS_INVALIDOS` (400 con el campo). Una fecha real fuera de «nacimiento..hoy» es `FECHA_FALLECIMIENTO_INVALIDA` (400, «La fecha debe estar entre el nacimiento y hoy.»). Los extremos valen: el día del nacimiento y hoy. Sin fecha de nacimiento solo se exige que no sea futura (el mensaje es el mismo de la spec).
5. **Causa.** Opcional; se recorta; en blanco es ausente; más de 500 caracteres o un valor que no es texto es `DATOS_INVALIDOS`. También hay un CHECK de 500 en la base.
6. **Nombre del archivo de contrato.** El plan lo nombra `test/contract/mascota-inactivada.publicacion.contract-spec.ts`; Jest solo recoge `*.spec.ts`, así que se llama `mascota-inactivada.publicacion.spec.ts` (como en M1-003 y M1-004).
7. **`MASCOTA_INACTIVADA` lleva el nombre de la mascota** (campo del contrato), tomado de la ficha en el momento del registro.
8. **Respuesta.** `200 { mascotaId, estado: "FALLECIDA", version }` con la versión releída de la base. La ficha completa, con `fallecimiento`, se consulta por `GET /api/tutores/{tutorId}/mascotas`; el contrato de la ficha de M1-004 ganó el campo `fallecimiento` (nulo si está activa).
9. **Sede.** No se exige `X-Sede-Id` (el plan dice «Sede activa: No»). Un token sin clínica (superadministrador) recibe 403.
10. **Id mal formado** es 404 `MASCOTA_NO_ENCONTRADA`, como en M1-001 a M1-004.
11. **Prisma.** `guardar` del acceso a datos de M1-004 ahora escribe también estado y datos de fallecimiento en el mismo `updateMany` (en lugar de agregar un segundo método): así la concurrencia se resuelve con la misma versión y la prueba de arquitectura de M1-004 (un solo `updateMany` con clínica y versión) sigue valiendo. En una edición normal esos campos se reescriben con los mismos valores (`ACTIVA` y nulos), porque una fallecida no se edita.
12. **Pantalla.** El botón está en cada fila de mascota activa (no hay una pantalla propia, como dice el plan). La fecha usa `<input type="date">` con `min` y `max`; la validación local repite la del servidor para no enviar un caso imposible, y el servidor sigue siendo quien manda.

## 5. Cambios a archivos de otras features

Los pide la integración; todos llevan `// Feature M1-005` y las pruebas anteriores siguen pasando:

- `src/domain/model/registro/mascota.ts`: `fallecimiento` opcional en `DatosMascota` (las mascotas que ya se construían sin él no cambian) y `registrarFallecimiento`.
- `src/domain/ports/in/registro/gestionar-mascotas.use-case.ts`, `src/application/services/registro/gestionar-mascotas.service.ts`, `src/infrastructure/adapters/in/http/registro/mascotas.dto.ts`: `fallecimiento` en la vista de la ficha.
- `src/infrastructure/adapters/out/persistence/registro/prisma-mascota.repository.ts`: lectura y escritura del fallecimiento.
- `src/infrastructure/config/registro.module.ts`: cableado.
- `prisma/schema.prisma`: una columna en `Mascota`.
- `test/unit/registro/mascotas-infraestructura.spec.ts`: la fila simulada trae `fallecimientoRegistradoEn: null`.
- `test/architecture/marca-y-aislamiento.spec.ts`: bloque nuevo `M1-005 · registrar fallecimiento`; los bloques de M1-003 y M1-004 excluyen los archivos de M1-005 (sus nombres contienen «mascota» o «registro/»).
- `frontend/src/pages/registro/GestionarMascotasPage.tsx`, `frontend/src/api/mascotas.ts`, `frontend/src/pages/registro/etiquetasDeMascotas.ts`. Al guardar con Prettier (`printWidth` 100 de la raíz del módulo), `GestionarMascotasPage.tsx` se reacomodó en varias líneas sin cambio de comportamiento.
- Notas de M1-004: `implementacion.md` (decisión 7 apunta aquí).

## 6. Dependencias nuevas

Ninguna, ni en el backend ni en el frontend.

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Una mascota ya fallecida se rechaza con `MASCOTA_FALLECIDA` y no publica otro aviso (FR-003, SC-001) | Se quitó `exigirActiva()` del caso de uso y de `Mascota.registrarFallecimiento` | Fallaron 3 unitarias y de arquitectura («BR-001: una fallecida no se vuelve a registrar…», «Doble registro: se rechaza con MASCOTA_FALLECIDA y NO se publica otro aviso (SC-001)» y «NFR-001: el aviso se escribe dentro de la transacción, después de guardar…») y 1 e2e («Doble registro: una mascota ya «Fallecida» se rechaza con MASCOTA_FALLECIDA y no se envía otro aviso») | Sí; 18 unitarias y 19 e2e verdes |
| El aviso sale si y solo si el cambio se guardó (NFR-001, FR-002) | Se movió la publicación fuera de la transacción | Fallaron 1 de arquitectura («NFR-001: el aviso se escribe dentro de la transacción…»), 1 unitaria («NFR-001 atomicidad: si el aviso no se puede escribir, la mascota sigue ACTIVA») y 1 e2e («NFR-001 atomicidad: si el aviso no se puede escribir en el outbox, la mascota sigue «Activa»») | Sí |

## 8. Pendiente

- La migración `20261201000500` y la prueba de integración no se han ejecutado contra un PostgreSQL real (solo `prisma validate` con motores falsos). Lo que solo se comprueba allí: la columna y los CHECK nuevos, el rollback real del cambio con el outbox, que dos peticiones a la vez dejen una sola fila en `outbox_evento` y el aislamiento entre clínicas (T007 sigue `[ ]`).
- No se probó RabbitMQ ni el efecto en M2-011 (cancelar las citas futuras y los recordatorios): aquí se prueba que el aviso correcto queda en el outbox y cumple el contrato (T009 y SC-002 siguen `[ ]`).
- T016 (finalizar una atención en borrador, no iniciar nuevas) se completó en M1-009 (`MASCOTA_FALLECIDA` al iniciar; finaliza el borrador aunque la mascota fallezca); T017 (alta con motivo `FALLECIMIENTO`) es de la hospitalización de M2 (M2-015). Aquí queda el estado `FALLECIDA` consultable (`Mascota.fallecida`) y el `motivo` del aviso.
- La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real.
- T001 (la rama) la crea el usuario.

## Corrección del orquestador

- `RegistrarFallecimientoService` recibe un reloj opcional (`() => Date`, por defecto la hora real) y la prueba «la fecha «hoy» y el límite son los de la zona de la clínica» usa un instante fijo (2026-06-15 15:00 UTC: 15 de junio en Bogotá, 16 en Auckland). Antes dependía de la hora de la corrida y podía no comprobar nada. Se verificó que falla si el servicio usa UTC en vez de la zona de la clínica.
