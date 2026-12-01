# Implementación: Consultar productos y existencias (M4) (M1-008)

**Spec**: [consultar_productos_y_existencias_m4.md](../1-functional/consultar_productos_y_existencias_m4.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato del servicio**: [S-M4-01-consultar-productos-y-existencias.md](../2-technical/contracts/S-M4-01-consultar-productos-y-existencias.md) (copia de `docs/contratos-integracion.md` de la raíz, que manda)
**Caso de prueba**: [TC-008-consultar-productos-y-existencias-m4.md](../4-testing/TC-008-consultar-productos-y-existencias-m4.md)
**Rama**: `feature/M1-008-consultar-productos-y-existencias-m4` (la crea el usuario)

Mapa de dónde está el código de M1-008 por capas hexagonales. Es el **cliente** del servicio `S-M4-01` de Farmacia (M4-006): M1 consulta productos y lotes de la sede en nombre del veterinario, con el cliente HTTP de la base (timeout, circuit breaker, cabeceras, traducción de fallas a `424 FARMACIA_NO_DISPONIBLE`), y lo ofrece a sus pantallas por un proxy propio. Lo usarán M1-010 (insumos y vacunas) y M1-011 (medicamentos de la receta) inyectando `FARMACIA_PORT`. No crea tablas ni migración, no publica ni consume eventos, no usa transacción y **no guarda copia del catálogo de M4**. Vive en el contexto `clinica` (primer archivo del contexto: `clinica.module.ts`).

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M1-008`. Los archivos compartidos que esta feature tocó llevan `// Feature M1-008` debajo de su marca original.

**Sin pantalla propia.** Ni la spec ni el plan piden pantalla (lección 10): no se creó nada en `frontend/` ni se cambiaron menús o roles. «La pantalla permite seguir con los servicios» cuando M4 cae es comportamiento de las pantallas de M1-010; aquí el contrato es el `424 FARMACIA_NO_DISPONIBLE` que esas pantallas manejan. Una prueba de arquitectura comprueba que no hay archivos del frontend sobre farmacia o productos.

**M4 todavía no existe.** Se prueba contra `test/support/farmacia-simulada.ts`, un servidor HTTP real (en `127.0.0.1`) que responde según `docs/contratos-integracion.md`: rutas, campos y tipos, roles, cabeceras, errores con `ErrorApi`, lotes FEFO sin vencidos y con los de cantidad 0 o negativa al final. La prueba de contrato lee las tablas del documento de la raíz.

---

## 1. Recorrido de una petición

`GET /api/farmacia/productos?q=vacuna&categoria=VACUNA` con el token del veterinario y `X-Sede-Id`:

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId, authorization y sedeActiva quedan en el contexto
     ─► JwtAuthGuard / RolesGuard    @Roles('VETERINARIO'): otro rol → 403 PROHIBIDO
     ─► SedeGuard                    @RequiereSede(): sin X-Sede-Id o sede ajena → 403 SEDE_NO_PERMITIDA
     ─► ValidationPipe               parámetros ajenos (por ejemplo soloConExistencia) → 400 DATOS_INVALIDOS
     ─► ConsultarProductosYExistenciasM4Controller   solo traduce HTTP
     ─► ConsultarProductosYExistenciasM4Service      validarConsultaDeProductos: q ≥ 2 caracteres, categoría, paginación (400 DATOS_INVALIDOS, sin llamar a M4)
          └─ FarmaciaPort.buscarProductos ──► FarmaciaHttpClient (único traductor de S-M4-01)
               └─ ClienteHttpBase.get('/api/productos', { q, categoria, pagina, tamanoPagina })
                    cabeceras: Authorization (token del usuario), X-Modulo-Cliente: PACIENTES, X-Correlacion-Id, X-Sede-Id
                    circuit breaker (5 fallos seguidos, 30 s) ► axios con timeout FARMACIA_TIMEOUT_MS (500 ms)
               └─ resultadoDeBusquedaDesde(cuerpo)   valida CADA campo del contrato; cualquier desvío lanza
◄─── 200 { items: [ ProductoDisponible ], pagina, tamanoPagina }
```

`GET /api/farmacia/productos/{productoId}`: un id que no es UUID es `404 PRODUCTO_NO_ENCONTRADO` sin llamar a M4; si no, `FarmaciaPort.obtenerProducto` → `GET /api/productos/{id}`.

### Tabla de traducción (única, en `FarmaciaHttpClient`)

| Respuesta de M4 | M1 |
|---|---|
| 200 con cuerpo que cumple el contrato | los datos (solo los campos del contrato; lotes en el orden de M4) |
| 404 `PRODUCTO_NO_ENCONTRADO` con `ErrorApi` (detalle) | `404 PRODUCTO_NO_ENCONTRADO` «El producto no existe en Farmacia.», una sola llamada, no cuenta para el circuito |
| 404 con otro código o sin `ErrorApi`; 404 en la búsqueda | `424 FARMACIA_NO_DISPONIBLE` |
| 5xx, otro 4xx (400, 401, 403, 409...), timeout, red caída | `424 FARMACIA_NO_DISPONIBLE` |
| 200 con JSON malformado, sin cuerpo, estructura inválida, importes como número JSON o con formato no admitido | `424 FARMACIA_NO_DISPONIBLE` (FR-004: nunca un valor supuesto) |
| Circuito abierto | `424 FARMACIA_NO_DISPONIBLE` sin llamar a M4 |

El mensaje del 424 es siempre el estándar: «Farmacia no respondió a tiempo. Intente de nuevo en unos segundos.»; la causa técnica solo va al registro del servicio.

---

## 2. Archivos por capa

### Dominio
| Archivo | Qué hace | Requisito |
|---|---|---|
| `src/domain/model/clinica/producto-disponible.ts` | `ProductoDisponible`, `LoteDisponible`, categorías; `productoDisponibleDesde` y `resultadoDeBusquedaDesde` validan la respuesta de M4 campo por campo (uuid, textos, booleanos, importe de hasta 2 decimales como texto, existencia y cantidades decimales como texto que pueden ser negativas, fecha `YYYY-MM-DD` real, enums) y lanzan `RespuestaDeFarmaciaInvalidaError` ante cualquier desvío | T004, FR-004, SC-001, T018 |
| `src/domain/model/clinica/consulta-de-productos.ts` | `validarConsultaDeProductos`: `q` de 2 a 100 caracteres, `categoria` entre MEDICAMENTO, VACUNA, INSUMO, paginación estándar; `DATOS_INVALIDOS` con el detalle por campo | FR-001 |
| `src/domain/errors/producto-no-encontrado.error.ts` | `PRODUCTO_NO_ENCONTRADO` (404, «El producto no existe en Farmacia.») | T005, FR-003 |
| `src/domain/ports/in/clinica/consultar-productos-y-existencias-m4.use-case.ts` | Puerto de entrada: `buscar` y `obtener` | T006 |
| `src/domain/ports/out/farmacia.port.ts` | Puerto de salida `FarmaciaPort` (`FARMACIA_PORT`): `buscarProductos` y `obtenerProducto`; lo reutilizan M1-010 y M1-011 | T006, T015 |

### Aplicación
| Archivo | Qué hace |
|---|---|
| `src/application/services/clinica/consultar-productos-y-existencias-m4.service.ts` | Caso de uso (1 dependencia, sin transacción ni estado): valida la consulta y la delega al puerto; un id que no es UUID es `PRODUCTO_NO_ENCONTRADO` sin llamar a M4 |

### Infraestructura
| Archivo | Qué hace |
|---|---|
| `src/infrastructure/adapters/out/http/farmacia-http.client.ts` | `FarmaciaHttpClient implements FarmaciaPort` sobre `ClienteHttpBase`: único traductor de S-M4-01 (tabla de arriba) | 
| `src/infrastructure/adapters/in/http/clinica/consultar-productos-y-existencias-m4.controller.ts` | 2 `GET` en `api/farmacia/productos`, `@Roles('VETERINARIO')` + `@RequiereSede()`, OpenAPI con rol, cabeceras, ejemplos y errores (T013, T014, T020) |
| `src/infrastructure/adapters/in/http/clinica/productos-farmacia.dto.ts` | Consulta y respuestas con Swagger |
| `src/infrastructure/config/clinica.module.ts` | Cablea `FARMACIA_PORT` (con `FabricaClientesHttp.para('FARMACIA')`), el caso de uso y el controller; exporta `FARMACIA_PORT` (T002) |
| `src/app.module.ts` (modificado) | Importa `ClinicaModule` |
| `src/infrastructure/adapters/out/http/cliente-http-base.ts` (modificado, base) | El 424 ya no lleva la causa técnica en el mensaje (ver decisión 1) |
| `.env.example`, `src/infrastructure/config/entorno.ts` | Sin cambios: `FARMACIA_BASE_URL` y `FARMACIA_TIMEOUT_MS` (500 por defecto) ya estaban en `.env.example` y la validación sale de `clientesRest` de `modulo.config.ts`; T003 se comprueba con pruebas (abajo) |

No hay migración ni cambio en `prisma/schema.prisma`: la feature no crea tablas (y una prueba de arquitectura exige que M1 no guarde copia del catálogo de M4).

### Pruebas
| Archivo | Cubre |
|---|---|
| `test/contract/s-m4-01.client.contract.spec.ts` (105) | **Contrato de S-M4-01, lado consumidor**: copia de la feature igual a la raíz; lo que el cliente asume (rutas, rol, cabeceras, tabla de traducción) leído del documento; el simulador cumple el contrato; escenarios «Consulta exitosa», «Producto inexistente», «M4 caído»; cabeceras y parámetros; tabla de traducción (14 fallas × detalle y búsqueda); 27 respuestas mal formadas o con importes no admitidos × detalle y búsqueda; sin caché |
| `test/unit/clinica/farmacia-circuito.spec.ts` (14) | Configuración (500 ms por defecto, `FARMACIA_TIMEOUT_MS`, URL); timeout; circuit breaker con **reloj simulado** (4 fallos no abren, el 5.º sí, abierto no llama, a los 30 s prueba, la prueba fallida reabre, un éxito reinicia, el 404 de negocio no cuenta, la respuesta mal formada sí cuenta) |
| `test/unit/clinica/consultar-productos-y-existencias-m4.service.spec.ts` (23) | Dominio y caso de uso con el puerto simulado |
| `test/e2e/consultar-productos-y-existencias-m4.e2e-spec.ts` (27) | App real de M1 + Farmacia simulada: 200, reenvío de cabeceras, 400, 404, 401, 403 por rol y por sede, 424 (timeout, 5xx, mal formada), circuito abierto, OpenAPI |
| `test/architecture/marca-y-aislamiento.spec.ts` (9 de M1-008) | Marcas, sin copia del catálogo, solo lectura y solo veterinario, único traductor, sin valores supuestos, sin coma flotante, sin pantalla, contrato leído de la raíz |
| `test/support/farmacia-simulada.ts`, `contrato-s-m4-01.ts`, `app-clinica.ts` | Simulador de M4, lector del contrato y app e2e |

**Sin esperas reales largas (lección 4).** El timeout contra un servidor real se prueba con 50 u 80 ms frente a un servidor que *nunca* responde (no depende de la velocidad de la máquina); los 500 ms por defecto y los 750 ms de corte del breaker, los 5 fallos y los 30 s se prueban con el transporte simulado y el reloj simulado de Jest, con los valores reales. Ninguna prueba usa la fecha u hora reales.

---

## 3. Cómo probar

```bash
npm test -- test/contract/s-m4-01 test/unit/clinica
npm run test:e2e -- consultar-productos
npm test -- test/architecture
```

Contra una Farmacia real (cuando exista M4-006): `FARMACIA_BASE_URL=http://localhost:3004` y `GET /api/farmacia/productos?q=...` con el token de un veterinario y `X-Sede-Id`.

## 4. Comprobaciones de que las pruebas detectan el fallo

Se rompió la regla a propósito, se corrió la prueba, se vio fallar y se restauró:

1. **Solo el 404 `PRODUCTO_NO_ENCONTRADO` del detalle es «producto inexistente»**: en `FarmaciaHttpClient.traducir` se cambió `&&` por `||` (cualquier 404 de negocio pasaba por inexistente). Fallaron «detalle: 404 con otro código de error → 424» y «un 404 PRODUCTO_NO_ENCONTRADO en la búsqueda… también es FARMACIA_NO_DISPONIBLE» (2 de 105). Restaurado: 105 de 105.
2. **Importes en formato no admitido son falla de M4 (nunca un valor supuesto)**: se quitó la validación de `precioBase` en `productoDisponibleDesde`. Fallaron 18 pruebas entre contrato y unitarias (todas las de importe/precio). Restaurado.
3. **Circuito tras 5 fallos seguidos (NFR-001)**: se cambió el umbral por defecto de la base de 5 a 6. Fallaron 5 de las 14 de `farmacia-circuito.spec.ts`. Restaurado.

## 5. Decisiones de implementación (por confirmar)

1. **Mensaje del 424 en la base.** `ClienteHttpBase.noDisponible` armaba el mensaje con `«FARMACIA_NO_DISPONIBLE: Sin respuesta…: <causa técnica>»`, que llegaba al usuario (lección 3: mensajes claros, sin códigos ni nombres técnicos). Ahora el error lleva el mensaje estándar de `errores-globales` y la causa va a `Logger.warn` (sin cabeceras ni cuerpos). Es un cambio en un archivo de la base (marcado `// Feature M1-008`); las pruebas de la base siguen pasando sin modificarlas.
2. **Nombre de la prueba de contrato.** El plan dice `s-m4-01.client.contract-spec.ts`; Jest solo recoge `*.spec.ts`, así que se llama `s-m4-01.client.contract.spec.ts`.
3. **Formato de las cantidades de M4.** El contrato solo dice «decimal». `precioBase`: texto decimal ≥ 0 con hasta 2 decimales (convención de importes); `existenciaSede` y `cantidadDisponible`: texto decimal con hasta 2 decimales, pueden ser 0 o negativos (como dice el contrato). Más decimales o un número JSON se tratan como respuesta mal formada. Si M4 necesita más decimales, se cambia `CANTIDAD` en `producto-disponible.ts`.
4. **Sobre de la búsqueda.** El contrato de M4 solo define `items[]`. El proxy responde `{ items, pagina, tamanoPagina }` (los valores pedidos) y `total` solo si M4 lo envía (entero ≥ 0; si viene mal, falla). M1 no calcula ni supone el total.
5. **`q`.** Mínimo 2 caracteres (plan) con `DATOS_INVALIDOS` (no `BUSQUEDA_MUY_CORTA` de M1-003, porque el plan de esta feature lista `DATOS_INVALIDOS`); el máximo de 100 caracteres es de M1 (no está en spec ni plan).
6. **Filtros del proxy.** `categoria` solo admite MEDICAMENTO, VACUNA o INSUMO (plan), aunque M4 puede devolver también ALIMENTO y ACCESORIO en lo que responda. `soloConExistencia` no se expone (el plan no lo lista): un parámetro ajeno es 400.
7. **Orden FEFO y vencimientos.** M1 no reordena ni filtra los lotes: conserva el orden de M4 y no revisa vencimientos (M4 es la dueña: «nunca incluye lotes vencidos»). Así no hay reloj en esta feature. M1-010 decide qué advertencias muestra.
8. **Campos de más.** Un campo que M4 agregue y no esté en el contrato se ignora (el resultado trae solo los campos del contrato).
9. **404 con otro código.** Se trata como falla de Farmacia (`424`), como pide el plan («otro 4xx»); como el cliente de la base lo clasifica como resultado de negocio, ese caso no cuenta para el circuito.
10. **Id que no es UUID** es `PRODUCTO_NO_ENCONTRADO` sin llamar a M4 (como en M1-007).
11. **Plan.** `plan.md` lista 24 tareas (T001 a T024); T001 (rama) la ejecuta el usuario.
12. **Ejemplos de T016.** El contrato no trae ejemplos JSON: el simulador se arma con la tabla de campos y la prueba lo verifica contra ella.
