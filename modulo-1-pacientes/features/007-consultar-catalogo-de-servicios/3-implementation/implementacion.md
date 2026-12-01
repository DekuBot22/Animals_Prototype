# Implementación: Consultar catálogo de servicios (M1-007)

**Spec**: [consultar_catalogo_de_servicios.md](../1-functional/consultar_catalogo_de_servicios.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato del servicio**: [S-M1-02-consultar-catalogo-de-servicios.md](../2-technical/contracts/S-M1-02-consultar-catalogo-de-servicios.md) (copia de `docs/contratos-integracion.md` de la raíz, que manda)
**Caso de prueba**: [TC-007-consultar-catalogo-de-servicios.md](../4-testing/TC-007-consultar-catalogo-de-servicios.md)
**Rama**: `feature/M1-007-consultar-catalogo-de-servicios` (la crea el usuario)

Mapa de dónde está el código de M1-007 por capas hexagonales. Es el servicio `S-M1-02` que usa M2-004 (la agenda, para la duración de cada servicio) y las pantallas de M1 al registrar servicios aplicados. Es de solo lectura: no crea tablas ni migración, no publica eventos y no usa transacción. Vive en el contexto `catalogos` y reutiliza de M1-002 el modelo `ServicioClinico`, el acceso a datos de servicios (`ServicioRepositoryPort`, `PrismaServicioRepository`), el error `SERVICIO_NO_ENCONTRADO`, el decorador `@UsuarioActual()` y los dobles en memoria.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M1-007`. Los archivos compartidos que esta feature tocó llevan `// Feature M1-007` debajo de su marca original.

**Sin pantalla propia.** La spec no pide pantalla (lección 10): no se creó nada en `frontend/` ni se cambiaron menús o roles. Las pantallas de M1 que consuman este servicio (M1-010) lo harán en su feature; una prueba de arquitectura comprueba que no hay archivos del frontend con este nombre.

---

## 1. Recorrido de una petición

`GET /api/servicios?agendable=true` con el token del usuario de recepción que agenda en M2, y las cabeceras `X-Modulo-Cliente: AGENDA` y `X-Correlacion-Id`:

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId (se devuelve en la respuesta)
     ─► JwtAuthGuard                 token RS256 de M0 (sin token: 401 NO_AUTENTICADO)
     ─► RolesGuard                   @Roles('RECEPCIONISTA','VETERINARIO','ADMIN_CLINICA'): otro rol (caja, farmacia, superadmin) → 403 PROHIBIDO; no usa la sede activa
     ─► ValidationPipe               agendable no booleano, categoria desconocida, q de más de 100 caracteres o un parámetro ajeno → 400 DATOS_INVALIDOS
     ─► ConsultarCatalogoDeServiciosController   solo traduce HTTP
     ─► ConsultarCatalogoDeServiciosService      (la clínica sale del token)
          └─ ServicioRepositoryPort.listarActivos ──► findMany WHERE clinica_id AND activo AND archivado_en IS NULL [AND agendable] [AND categoria] [AND q], ORDER BY nombre
          └─ vistaDeConsulta(servicio)            deja solo los campos del contrato
◄─── 200 { items: [ { servicioId, codigo, nombre, categoria, duracionMin, agendable, requiereConsentimiento, precioBase: "60000.00", preciosPorTamano: {…}, categoriaImpuesto } ] }
```

`GET /api/servicios/{servicioId}`: `ServicioRepositoryPort.buscarNoArchivado` (404 `SERVICIO_NO_ENCONTRADO` si no existe, es de otra clínica o está archivado; un id que no es UUID también es 404 del recurso) y `vistaDeConsulta`.

- **Solo servicios activos (FR-001).** Tres capas: el acceso a datos filtra `activo` y `archivadoEn: null`; el detalle usa `buscarNoArchivado`; y `vistaDeConsulta` lanza `SERVICIO_NO_ENCONTRADO` si recibiera uno archivado (el archivado jamás sale, aunque un acceso a datos fallara).
- **Filtros (FR-002).** `agendable` (`true`/`false`; ausente = todos), `categoria` (una de las 9 categorías) y `q` (código o nombre, sin distinguir mayúsculas), combinables. `q` en blanco equivale a ausente.
- **Sin paginar.** El contrato solo define `items`; M2 necesita el catálogo completo para ofrecer la duración. Un catálogo clínico es de decenas de servicios.
- **El precio es informativo (caso límite, BR-001).** Refleja el precio vigente del catálogo, no el congelado de una atención. `precioBase` y `preciosPorTamano` viajan como texto decimal con 2 decimales (`numeric(12,2)` → `toFixed(2)`), nunca como `number`. La respuesta no trae versión, estado ni auditoría; M2 no guarda el precio, solo código, nombre y duración.
- **Aislamiento.** La clínica sale del token; un token sin clínica es `PROHIBIDO`. El acceso a datos siempre filtra por `clinicaId`.

---

## 2. Archivos por capa

### Dominio
| Archivo | Qué hace | Requisito |
|---|---|---|
| `src/domain/model/catalogos/servicio-vista-consulta.ts` | `ServicioVistaConsulta` y `vistaDeConsulta(servicio)`: solo los campos del contrato; un servicio no activo o archivado es `SERVICIO_NO_ENCONTRADO` | FR-001, BR-001, T003 |
| `src/domain/ports/in/catalogos/consultar-catalogo-de-servicios.use-case.ts` | Puerto de entrada: `listar` y `obtener` | T005 |
| `src/domain/ports/out/catalogos/servicio.repository.port.ts` (modificado) | Método nuevo `listarActivos(clinicaId, filtro)` y el tipo `FiltroDelCatalogo`; lo demás de M1-002 no cambia | T005, FR-002 |

El error `SERVICIO_NO_ENCONTRADO` se reutiliza de M1-002 (T004); no se creó ningún error nuevo.

### Aplicación
| Archivo | Qué hace |
|---|---|
| `src/application/services/catalogos/consultar-catalogo-de-servicios.service.ts` | Caso de uso (1 dependencia, sin transacción): lista los activos con los filtros y entrega la vista; detalle por id |

### Infraestructura
| Archivo | Qué hace |
|---|---|
| `src/infrastructure/adapters/out/persistence/catalogos/prisma-servicio.repository.ts` (modificado) | `listarActivos`: Prisma Client tipado, `clinicaId` + `activo: true` + `archivadoEn: null` siempre, `ILIKE` por `contains … insensitive` en nombre y código, orden por nombre |
| `src/infrastructure/adapters/in/http/catalogos/consultar-catalogo-de-servicios.controller.ts` | 2 `GET` en `api/servicios` con los tres roles, cabeceras `X-Modulo-Cliente` y `X-Correlacion-Id` documentadas y OpenAPI con roles, errores y la nota de que el precio es informativo |
| `src/infrastructure/adapters/in/http/catalogos/catalogo-servicios.dto.ts` | Consulta (`agendable`, `categoria`, `q`) y respuestas con Swagger |
| `src/infrastructure/config/catalogos.module.ts` (modificado) | Cablea el caso de uso (con `SERVICIO_REPOSITORY_PORT`) y el controller (T002) |

No hay migración ni cambio en `prisma/schema.prisma`: usa `servicio` tal como la dejó M1-002. Los índices existentes (`servicio_codigo_activo_uq` parcial por `clinica_id, codigo` y `idx_servicio_clinica_categoria`) cubren el filtro por clínica.

### Pruebas
| Archivo | Cubre |
|---|---|
| `test/contract/s-m1-02.contract.spec.ts` (14) | **Contrato de S-M1-02 del lado proveedor**: lee `docs/contratos-integracion.md` y exige campos exactos y tipos (incluido `preciosPorTamano` con claves opcionales), roles, parámetros, textos de error y cabeceras en los dos endpoints; la copia del módulo igual a la raíz; el verificador detecta un campo que falta, uno que sobra y un tipo equivocado; escenarios «Agendables» y «Servicio archivado» |
| `test/e2e/consultar-catalogo-de-servicios.e2e-spec.ts` (8) | Agendables, archivado, filtros combinados, aislamiento entre clínicas con el mismo código, sin sede activa, caja prohibida, solo lectura y OpenAPI |
| `test/e2e/gestionar-servicios-y-precio-base.e2e-spec.ts` (2 agregadas) | T009 y T021 de M1-002: lo creado aparece y lo archivado deja de aparecer en `GET /api/servicios` |
| `test/unit/catalogos/consultar-catalogo-de-servicios.service.spec.ts` (8) | Dominio (`vistaDeConsulta`) y caso de uso con dobles en memoria |
| `test/integration/catalogos/consultar-catalogo-de-servicios.repository.spec.ts` (6) | Aislamiento real con el verificador de `clinicaId` (T006), agendables, archivado, filtros, importes `numeric(12,2)` y p95 < 150 ms con 500 servicios (T015); **se omite sin `TEST_DATABASE_URL`** |
| `test/architecture/marca-y-aislamiento.spec.ts` (7 de M1-007) | Marcas, solo lectura, filtro de activos y de clínica en el acceso a datos, sin errores nuevos, sin pantalla, nombre y origen del contrato |
| `test/support/servicios-memoria.ts` (modificado) | `listarActivos` en el doble en memoria |

---

## 3. Cómo probar

```bash
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
# Integración (necesita PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://… npm test -- integration/catalogos/consultar-catalogo
```

## 4. Decisiones de implementación (por confirmar)

1. **Nombre del archivo de contrato.** El plan lo nombra `test/contract/s-m1-02.contract-spec.ts`; Jest solo recoge `*.spec.ts`, así que se llama `s-m1-02.contract.spec.ts` (corre con `npm test`; usa la app completa en memoria como las e2e, sin base de datos).
2. **Sin paginación.** La respuesta es solo `{ items }`, como define el contrato; por eso se agregó `listarActivos` al puerto de M1-002 en vez de usar `listar` (que pagina de a 100). Si el catálogo de una clínica creciera a cientos de servicios habría que acordar la paginación en el contrato.
3. **Parámetros.** `agendable` solo acepta `true` o `false`; `categoria` una de las 9 categorías de M1-002; `q` hasta 100 caracteres (el largo del nombre). Cualquier otro valor o un parámetro que no es del contrato (por ejemplo `pagina`) es `400 DATOS_INVALIDOS` (el validador global rechaza lo desconocido).
4. **«10 servicios, 6 agendables y 1 archivado».** La spec admite varias lecturas; las pruebas arman 6 agendables activos, 1 agendable archivado y 3 no agendables (10 en total) y esperan los 6: es la lectura más exigente, porque el archivado también sería agendable.
5. **Roles.** `CAJERO` y `AUX_FARMACIA` reciben 403: el contrato solo da el servicio a recepción, veterinaria y administración (M3 no lo consume). Un token sin clínica (superadministrador) también es 403.
6. **Sede.** No se exige `X-Sede-Id` (el plan dice «Sede activa: No»).
7. **Un id mal formado** es 404 `SERVICIO_NO_ENCONTRADO`, como en M1-002.
8. **Búsqueda `q`.** Igual que M1-002: `contains` insensible a mayúsculas sobre código y nombre, sin quitar tildes y sin escapar `%` y `_` (menor).
9. **Fallas del proveedor.** La traducción a `424 PACIENTES_NO_DISPONIBLE` es del cliente (M2-004); aquí solo se garantiza que el proveedor responde 200, 401, 403, 404 (detalle) y 400 (lista) con los cuerpos del contrato.
10. **Sin migración.** El plan dice «0 tablas»; no hace falta ni siquiera un índice (a diferencia de M1-006).
11. **Pruebas de arquitectura de otras features.** Los nombres de los archivos nuevos contienen «servicio» y están en `catalogos/`, así que caían en las reglas de M1-001 y M1-002 (marca propia, «solo cuatro tablas»); `marca-y-aislamiento.spec.ts` ahora los excluye de esos bloques con `DE_M1_007` y les da el suyo. Las pruebas de M1-001 a M1-006 no cambiaron.

## 5. Cambios a archivos de otras features

Todos aditivos; llevan `// Feature M1-007` y las pruebas anteriores siguen pasando sin modificarlas:

- `src/infrastructure/config/catalogos.module.ts`: un controller y un caso de uso.
- `src/domain/ports/out/catalogos/servicio.repository.port.ts`, `src/infrastructure/adapters/out/persistence/catalogos/prisma-servicio.repository.ts` y `test/support/servicios-memoria.ts`: el método `listarActivos` (los demás métodos de M1-002 no cambian).
- `test/architecture/marca-y-aislamiento.spec.ts`: bloque `M1-007`; los bloques de M1-001 y M1-002 excluyen los archivos de M1-007.
- `test/e2e/gestionar-servicios-y-precio-base.e2e-spec.ts`: dos pruebas nuevas al final (T009 y T021 de M1-002).
- M1-002: `plan.md` (T009 pasa a `[x]`; T021 sigue `[ ]` con la nota actualizada), `implementacion.md` y `TC-002`.

## 6. Dependencias nuevas

Ninguna, ni en el backend ni en el frontend.

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Solo servicios activos: un archivado no se ofrece (FR-001, escenario «Agendables») | El doble en memoria de `listarActivos` dejó de excluir archivados | Fallaron 4: unitaria «Agendables: de 10 servicios…», contrato «Agendables (T007)…», «roles: recepción, veterinaria y administración…» y «las cabeceras del contrato…» (en el contrato, la vista rechaza el archivado: la capa de dominio también protege); en e2e fallaron 5: «Servicio archivado: deja de aparecer…», «filtra por categoría y por texto…», «no depende de la sede activa…», «el mismo servicio lo consultan…» y «Archivar (T021)…» | Sí |
| Solo los campos del contrato (SC-001) | `vistaDeConsulta` agregó `version` | Fallaron 5: unitaria «entrega solo los campos del contrato…», contrato «GET /api/servicios: exactamente los campos…», «GET /api/servicios/{servicioId}…», «Agendables (T007)…» y «casos límite (T013)…» | Sí |
| `agendable=true` filtra | El caso de uso dejó de pasar `agendable` al acceso a datos | Fallaron 2: unitaria «Agendables: de 10 servicios…» y contrato «Agendables (T007)…» | Sí |
| El acceso a datos real filtra activos y no archivados | Se quitaron `activo: true` y `archivadoEn: null` de `listarActivos` en Prisma | Falló la de arquitectura «FR-001: la consulta del catálogo filtra por clínica y solo trae servicios activos y no archivados» (los dobles en memoria no pueden detectarlo; la de integración lo comprobará contra PostgreSQL) | Sí |

## 8. Pendiente

- La prueba de integración (T006, T015) está escrita pero no se ejecutó contra un PostgreSQL real: lo que solo se comprueba allí es el aislamiento real con el verificador de `clinicaId`, `ILIKE` sobre datos reales y el p95 < 150 ms (T006 y T015 siguen `[ ]`).
- No se probó contra M2 (M2-004 no existe aún): el contrato se prueba del lado proveedor contra `docs/contratos-integracion.md`.
- T001 (la rama) la crea el usuario.
- M1-002 T021 sigue `[ ]`: M1 ya deja de mostrar el archivado, pero que la agenda y el registro de servicios aplicados lo usen es de M2-004 y M1-010.
