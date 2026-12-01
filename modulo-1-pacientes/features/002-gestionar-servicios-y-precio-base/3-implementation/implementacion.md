# Implementación: Gestionar servicios y precio base (M1-002)

**Spec**: [gestionar_servicios_y_precio_base.md](../1-functional/gestionar_servicios_y_precio_base.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-002-gestionar-servicios-y-precio-base.md](../4-testing/TC-002-gestionar-servicios-y-precio-base.md)
**Rama**: `feature/M1-002-gestionar-servicios-y-precio-base` (la crea el usuario)

Mapa de dónde está el código de M1-002, repartido por capas hexagonales en `src/`, `test/`, `prisma/` y `frontend/`. La feature vive en el contexto `catalogos`, junto a M1-001, y reutiliza de ella el módulo `catalogos.module.ts`, el decorador `@UsuarioActual()`, `GeneradorIdCrypto`, el patrón de versión con `updateMany` y los dobles en memoria.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M1-002`. Los archivos de M1-001 o de la base que esta feature tocó (`src/infrastructure/config/catalogos.module.ts`, `prisma/schema.prisma`, `test/support/app-catalogos.ts`, `test/architecture/marca-y-aislamiento.spec.ts`, `frontend/src/App.tsx`, `frontend/src/lib/roles.ts`) llevan `// Feature M1-002` debajo de su marca original.

---

## 1. Recorrido de una petición

`PUT /admin/servicios/{servicioId}` con el token de un administrador que cambia el precio:

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId
     ─► JwtAuthGuard                 token RS256 de M0
     ─► RolesGuard                   @Roles('ADMIN_CLINICA'): otro rol → 403 PROHIBIDO (no usa la sede activa)
     ─► ParseUUIDPipe + ValidationPipe   id mal formado → 404 SERVICIO_NO_ENCONTRADO; cuerpo → 400 DATOS_INVALIDOS
     ─► GestionarServiciosYPrecioBaseController   solo traduce HTTP
     ─► GestionarServiciosYPrecioBaseService      (caso de uso; la clínica sale del token)
          └─ TransaccionPort.ejecutar ──► una transacción:
                ServicioRepositoryPort.buscarNoArchivado   404 si no existe, es de otra clínica o está archivado
                versión leída ≠ versión de la base          409 VERSION_EN_CONFLICTO
                ServicioClinico.conDatos                    valida FR-002 (PRECIO_INVALIDO / DATOS_INVALIDOS)
                ServicioRepositoryPort.guardar              UPDATE … WHERE id AND clinica_id AND version AND archivado_en IS NULL
                HistorialPrecio.registrar + agregar         solo si cambió el precio base o algún precio por tamaño
     ─► se vuelve a leer el servicio y se responde
◄─── 200 { servicioId, codigo, …, precioBase: "65000.00", preciosPorTamano, version, actualizadoEn }
```

- **Atomicidad (T024, NFR-001).** El servicio y su entrada de historial se guardan en una sola transacción; si el historial falla, el precio no cambia.
- **Concurrencia.** `updateMany` con `clinicaId`, `version` y `archivadoEn: null`, y `version: { increment: 1 }`; `count = 0` → `VERSION_EN_CONFLICTO` (409). Así una carrera con un archivado tampoco revive el servicio.
- **Importes exactos (NFR-002).** El importe viaja como texto (`"60000.00"`), se valida y compara con `decimal.js` (`PrecioBase`) y se guarda en `numeric(12,2)`. Nunca pasa por `number`.
- **Nada se borra (BR-002).** Archivar es `activo = false` y `archivado_en`; archivar es definitivo. El historial solo se agrega.
- **Código único entre los no archivados.** Índice único parcial `servicio_codigo_activo_uq`; la violación (también en una carrera) se traduce de `P2002` a `CODIGO_SERVICIO_DUPLICADO`.
- **Fechas.** `actualizadoEn`, `archivadoEn` y `cambiadoEn` se devuelven con el offset de la zona de la clínica; la pantalla las formatea con `formatearFechaHora(…, sesion.zonaHoraria)`.

---

## 2. Archivos por capa

### Dominio
| Archivo | Qué hace | Requisito |
|---|---|---|
| `src/domain/model/catalogos/precio-base.ts` | VO `PrecioBase`: texto decimal >= 0, máx. 2 decimales, hasta `9999999999.99`; normaliza a 2 decimales; compara con `decimal.js` | FR-002, NFR-002 |
| `src/domain/model/catalogos/precios-por-tamano.ts` | VO `PreciosPorTamano` (`PEQUENO`, `MEDIANO`, `GRANDE`, `GIGANTE`) y `resolverPrecio(base, tamano)`: el del tamaño o, si no tiene, el base | FR-001, FR-005 |
| `src/domain/model/catalogos/servicio-clinico.ts` | `ServicioClinico`: código `^[A-Z0-9-]{2,20}$`, duración 5–480 en múltiplos de 5, categorías, `requiereConsentimiento` por defecto en `CIRUGIA`, `conDatos`, `cambioElPrecioRespectoDe`, `archivar`, `resolverPrecio` | FR-001, FR-002, BR-001, BR-002 |
| `src/domain/model/catalogos/historial-precio.ts` | `HistorialPrecio.registrar(antes, despues, quién)` | FR-003, NFR-001 |
| `src/domain/errors/{servicio-no-encontrado,codigo-servicio-duplicado,precio-invalido}.error.ts` | `SERVICIO_NO_ENCONTRADO` 404, `CODIGO_SERVICIO_DUPLICADO` 409, `PRECIO_INVALIDO` 400 | FR-002 |
| `src/domain/ports/in/catalogos/gestionar-servicios-y-precio-base.use-case.ts` | Puerto de entrada con vistas y comandos | todos |
| `src/domain/ports/out/catalogos/servicio.repository.port.ts`, `servicio-precio-historial.repository.port.ts` | Puertos de salida | todos |

### Aplicación
| Archivo | Qué hace |
|---|---|
| `src/application/services/catalogos/gestionar-servicios-y-precio-base.service.ts` | Caso de uso: listar, crear, editar (con historial en la misma transacción), archivar, historial |

### Infraestructura
| Archivo | Qué hace |
|---|---|
| `src/infrastructure/adapters/out/persistence/catalogos/prisma-servicio.repository.ts` | Prisma tipado; siempre filtra por `clinicaId`; `P2002` → `CODIGO_SERVICIO_DUPLICADO`; `guardar` con versión y sin archivar en el `where` |
| `src/infrastructure/adapters/out/persistence/catalogos/prisma-servicio-precio-historial.repository.ts` | Solo `create` y `findMany` |
| `src/infrastructure/adapters/in/http/catalogos/servicios.dto.ts` | DTOs con `class-validator` y Swagger |
| `src/infrastructure/adapters/in/http/catalogos/gestionar-servicios-y-precio-base.controller.ts` | 5 endpoints con roles y OpenAPI |
| `src/infrastructure/config/catalogos.module.ts` | Cableado de los puertos de esta feature; exporta `SERVICIO_REPOSITORY_PORT` para M1-007, M1-009 y M1-010 |
| `prisma/schema.prisma`, `prisma/migrations/20261201000200_gestionar_servicios_y_precio_base/migration.sql` | Modelos `Servicio` y `ServicioPrecioHistorial`; índice único parcial, CHECK de formato, duración, categorías, precio y `activo = (archivado_en IS NULL)` |

### Frontend
| Archivo | Qué hace |
|---|---|
| `frontend/src/pages/catalogos/GestionarServiciosYPrecioBasePage.tsx` | Pantalla «Servicios y tarifas» (`/configuracion/servicios`): filtros, tabla, paginación, confirmación de archivado |
| `frontend/src/pages/catalogos/FormularioDeServicio.tsx` | Ventana de alta y edición; validación local; cirugía marca el consentimiento |
| `frontend/src/pages/catalogos/HistorialDePrecios.tsx` | Ventana del historial de precios, en la zona de la clínica |
| `frontend/src/pages/catalogos/etiquetasDeServicios.ts`, `GestionarServiciosYPrecioBase.module.css` | Textos y estilos |
| `frontend/src/api/servicios.ts` | Cliente de los 5 endpoints |
| `frontend/src/lib/importes.ts` | `formatearPesos("60000.00") → "$ 60.000"` con texto, sin `number` |
| `frontend/src/lib/roles.ts`, `frontend/src/App.tsx` | Ruta y menú para `ADMIN_CLINICA` |

### Pruebas
| Archivo | Cubre |
|---|---|
| `test/e2e/gestionar-servicios-y-precio-base.e2e-spec.ts` (33; 2 de M1-007) | Todos los escenarios, casos límite, roles, NFR-001/002, SC-001/002, OpenAPI |
| `test/unit/catalogos/servicios-dominio.spec.ts` (51), `gestionar-servicios-y-precio-base.service.spec.ts` (24), `servicios-infraestructura.spec.ts` (12) | Dominio, caso de uso con puertos simulados, adaptadores Prisma con cliente falso y DTOs |
| `test/integration/catalogos/gestionar-servicios-y-precio-base.repository.spec.ts` (11) | Índice parcial, CHECK, rollback real, versión en carrera, aislamiento; **se omite sin `TEST_DATABASE_URL`** |
| `test/architecture/marca-y-aislamiento.spec.ts` | Marcas, sin `delete`, solo `servicio` e historial, historial sin `update`, versión y `archivadoEn` en el `where`, sin coma flotante |
| `test/support/servicios-memoria.ts`, `app-catalogos.ts` | Dobles en memoria y app de prueba |
| `frontend/src/pages/catalogos/GestionarServiciosYPrecioBasePage.test.tsx` (22), `frontend/src/lib/importes.test.ts` (16) | Pantalla con `fetch` simulado; formato de importes |

---

## 3. Cómo probar

```bash
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
cd frontend && npm test && npm run build
# Integración (necesita PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://… npm test -- integration/catalogos/gestionar
```

## 4. Decisiones de implementación (por confirmar)

1. **Contrato de lectura.** `GET /admin/servicios` responde `{ items, pagina, tamanoPagina, total }` con la `version` de cada servicio; archivados solo con `incluirArchivados=true`; `q` busca en código y nombre sin distinguir mayúsculas (sin quitar tildes); orden por nombre. Los POST, PUT y PATCH responden el servicio completo (incluye `servicioId` y `version`).
2. **PUT reemplaza completo.** Cada PUT reemplaza todos los campos editables; un `preciosPorTamano` ausente o `{}` borra los precios por tamaño. El `codigo` en el cuerpo es 400 (el validador rechaza campos desconocidos); `activo` tampoco existe.
3. **Importes.** Solo texto decimal; un número JSON es `PRECIO_INVALIDO`. Máximo `9999999999.99` (lo que cabe en `numeric(12,2)`; si no, la base daría un error 5xx). Se devuelven siempre con 2 decimales. Un tamaño desconocido en `preciosPorTamano` es `DATOS_INVALIDOS`; un importe malo, `PRECIO_INVALIDO` con el campo en `detalles` (`precioBase` o `preciosPorTamano.GRANDE`).
4. **Historial.** Solo un cambio del precio base o de algún precio por tamaño deja entrada; crear no deja (no hay valor anterior). Se agregó `cambiado_por_nombre` y `clinica_id` a `servicio_precio_historial` (el plan solo trae `cambiado_por`): M1 no guarda usuarios y la pantalla debe mostrar «quién» sin consultar a M0. El historial de un servicio archivado responde 404 (el plan dice «no existe o está archivado»), aunque las filas se conservan.
5. **Estado.** `activo` y `archivado_en` van juntos (CHECK `activo = (archivado_en IS NULL)`); archivar los cambia a la vez. Archivar dos veces o editar un archivado es 404 `SERVICIO_NO_ENCONTRADO`.
6. **Auditoría de `servicio`.** Se agregaron `creado_por`, `creado_en`, `actualizado_por` y `actualizado_en` (el plan solo dice «auditoría»); `actualizado_en` se mantiene con `@updatedAt` de Prisma, como en M1-001.
7. **Sede.** No se exige `X-Sede-Id` (el plan dice «Sede activa: No»); un token sin sedes entra igual. Un `SUPERADMIN` sin clínica recibe 403 (no tiene rol `ADMIN_CLINICA`).
8. **Paginación.** La normaliza el dominio (`normalizarPaginacion`): `pagina` desde 1 y `tamanoPagina` de 1 a 100 (20 por defecto); un valor malo es `DATOS_INVALIDOS`.
9. **Lo que depende de otras features.** `GET /api/servicios` es de M1-007 (hecho: T009 y la parte de M1 de T021 se verifican con dos pruebas e2e agregadas al final de `gestionar-servicios-y-precio-base.e2e-spec.ts`, marcadas `// Feature M1-007`); la congelación del precio en la línea de la atención es de M1-009/M1-010; que la agenda no ofrezca un archivado es de M2-004. Aquí se entrega la regla (`resolverPrecio`) y el dato (`precioBase`, `preciosPorTamano`, `activo`, `archivadoEn`) que esas features consumen. Los escenarios de la spec que las involucran se prueban con la parte propia de esta feature (ver TC-002).
10. **Pantalla.** Archivar pide confirmación y avisa que es definitivo; ante `VERSION_EN_CONFLICTO` o 404 al archivar se muestra el aviso del servidor y se vuelve a leer.
11. **Prisma `contains`.** La búsqueda `q` usa `contains` con `mode: 'insensitive'`; los comodines `%` y `_` del texto no se escapan (menor).

## 5. Cambios a archivos de M1-001

Solo los que el contexto compartido exige; sus pruebas siguen pasando:

- `src/infrastructure/config/catalogos.module.ts`: segundo controlador, tres proveedores y un `export` más.
- `prisma/schema.prisma`: dos modelos nuevos al final.
- `test/support/app-catalogos.ts`: los dos dobles nuevos y `servicios` en `AppCatalogos`.
- `test/architecture/marca-y-aislamiento.spec.ts`: la prueba de M1-001 «solo cuatro tablas» y la de marcas ahora excluyen los archivos de M1-002 (`DE_M1_002`), que tienen su propio bloque.

## 6. Dependencias nuevas

Ninguna: `decimal.js` (10.4.3) ya estaba en la base. El frontend no agrega nada.

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Cada cambio de precio deja historial (FR-003, SC-001) | La condición `cambioElPrecioRespectoDe` del servicio se cambió por `cambiado.nombre !== actual.nombre` | Fallaron 5 unitarias y 6 e2e («Cambio de precio…», «…precios por tamaño también queda en el historial…», «NFR-001…», «SC-001…», «Un precio 0…», «Archivar…») | Sí; 24 unitarias y 31 e2e verdes |
| Precio con máximo 2 decimales, decimal exacto (FR-002, NFR-002) | `PrecioBase.de` aceptaba hasta 3 decimales (`maxDecimales: 3`) | Falló 1 unitaria («rechaza "10.123" con PRECIO_INVALIDO») y 1 e2e («un precio negativo, con más de 2 decimales…») | Sí |
| Un archivado no se revive ni se edita en una carrera (BR-002) | Se quitó `archivadoEn: null` del `where` de `guardar` | Fallaron 1 unitaria del adaptador y 1 de arquitectura («…compara clínica, versión y que siga sin archivar en el where») | Sí |

## 8. Pendiente

- La migración y la prueba de integración no se han ejecutado contra un PostgreSQL real (solo `prisma validate` con motores falsos). Lo que solo se comprueba allí: el índice único parcial, los CHECK, la traducción real de `P2002`, `numeric(12,2)`, el rollback de la transacción y el filtro de aislamiento.
- La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real.
- Las partes «agenda y atención» de la spec dependen de M2-004, M1-009 y M1-010 (M1-007 ya existe: el catálogo `GET /api/servicios` muestra lo creado y deja de mostrar lo archivado).
