<!-- Feature M3-007 -->
# Implementación de la consulta de productos y existencias

[Especificación](../1-functional/consultar_productos_y_existencias_m4.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Casos](../4-testing/TC-007-consultar-productos-y-existencias-m4.md)

## Archivos por capa

Rutas desde `modulo-3-facturacion/`.

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `src/domain/model/{caja/producto-vendible,shared/campos-contrato}.ts`, `src/domain/errors/producto-no-encontrado.error.ts` | FR-002 y BR-001. Producto, lotes, página y error de negocio. |
| Puertos | `src/domain/ports/in/caja/consultar-productos-y-existencias-m4.use-case.ts`, `src/domain/ports/out/farmacia.port.ts` | FR-001 y FR-002. Búsqueda y detalle. |
| Aplicación | `src/application/services/caja/consultar-productos-y-existencias-m4.service.ts` | FR-002. Recorte, longitud (de 2 a 100 caracteres) e id antes de llamar. |
| Entrada | `src/infrastructure/adapters/in/http/caja/consultar-productos-y-existencias-m4.controller.ts`, `src/infrastructure/config/caja.module.ts`, `src/app.module.ts` | FR-001 y FR-002. Permisos, sede, consulta, OpenAPI y enlace de puertos. |
| Salida | `src/infrastructure/adapters/out/http/{farmacia-http.client,consulta-externa}.ts` | FR-001 y NFR-001. S-M4-01, cabeceras, validación y circuito. |
| Pruebas | `test/support/{farmacia,app-consultas,consulta-http}.ts`, `test/unit/caja/{farmacia-entorno,consultar-productos-y-existencias-m4.service}.spec.ts`, `test/contract/s-m4-01.client.contract.spec.ts`, `test/e2e/consultar-productos-y-existencias-m4.e2e-spec.ts`, `test/e2e/consultar-productos-y-existencias-m4.pila-completa.e2e-spec.ts` | US1, límites y SC-001. |

## Recorrido y decisiones

1. El guard exige CAJERO o ADMIN_CLINICA y una sede permitida. El pipe limita los parámetros. El caso de uso valida el término o el UUID y consulta el puerto.
2. El adaptador usa la fábrica y el cliente base sin modificarlos. Reenvía identidad, correlación, FACTURACION y sede. Un 404 de detalle válido se convierte en el error tipado de M3. El filtro global lo devuelve con el mensaje local. La lista y el detalle comparten circuito.
3. El dominio proyecta solo los campos contratados. Conserva los decimales como texto y aplica los validadores comunes de hasta dos decimales. Verifica fechas civiles y lotes, rechaza el lote técnico y conserva los lotes en el orden en que los entrega Farmacia. No los reordena ni comprueba el orden FEFO o el vencimiento: eso le corresponde a Farmacia. No hay copia local del catálogo, tablas ni dependencias nuevas.

**Decisión de implementación (por confirmar)**. La fábrica se registra con un transporte Axios aislado por destino, sin redirecciones. Así se valida el ErrorApi completo de plataforma (incluidos fecha, ruta y correlación) y el código antes de que el circuito contabilice la respuesta. El sufijo `.client.contract.spec.ts` permite a Jest recoger el contrato.

## Cómo probar

En M3, ejecutar en serie `npx jest --runInBand test/unit/caja test/contract/s-m4-01.client.contract.spec.ts` y `npx jest --config ./test/jest-e2e.json --runInBand consultar-productos-y-existencias-m4`. Pasaron 71 de 71 y 21 de 21. SC-001 cubrió las 25 de 25 pruebas del contrato local.

## Rupturas controladas

Cada ejecución de `npx jest --runInBand --runTestsByPath test/contract/s-m4-01.client.contract.spec.ts -t <filtro>` devolvió 1 con una prueba fallida. Se restauraron los bytes en `finally` y se repitió el contrato en verde.

| Defecto detectado | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| En `farmacia-http.client.ts`, cambiar el código esperado hizo contar el 404 como fallo. «el 404 de negocio no cuenta» encontró el circuito abierto. | `10DAA083B64ADF6812700BD9BC9B284709EC6FEFA0E3CD01600DBB55E6D1D2DE` | `F67F2F450398C380A341EE8637F0E78C1CC71CB8F381EE6641CFE3E1412EE45C` | `10DAA083B64ADF6812700BD9BC9B284709EC6FEFA0E3CD01600DBB55E6D1D2DE` |
| En `producto-vendible.ts`, convertir el precio numérico en texto hizo fallar «rechaza un importe como número JSON». | `576201C8EE2986C57D0C56008B585678CD45F36BAC0A0DCE24F6B98FBF7F2DE2` | `92438FA4AFA376B4A0119825BDD936611A6EB88213EE2D51255933564A4444C8` | `576201C8EE2986C57D0C56008B585678CD45F36BAC0A0DCE24F6B98FBF7F2DE2` |
| En `farmacia-http.client.ts`, desactivar la sede hizo fallar «reenvía X-Sede-Id». | `10DAA083B64ADF6812700BD9BC9B284709EC6FEFA0E3CD01600DBB55E6D1D2DE` | `B27E96FC8874F0979E8587969944837D4E6D4146C04AF17D2A28EE396F21BA56` | `10DAA083B64ADF6812700BD9BC9B284709EC6FEFA0E3CD01600DBB55E6D1D2DE` |

## Correcciones de la auditoría

1. **Tope de la búsqueda.** M4 rechaza `q` de más de 100 caracteres (`@MaxLength(100)`), y M3 lo habría mostrado como `424 FARMACIA_NO_DISPONIBLE`, que además cuenta para el circuito. Ahora `buscar` rechaza, después de recortar, un término de más de 100 caracteres (se cuentan caracteres, no unidades UTF-16) con `DatosInvalidosError` (`campo: 'q'`, «Escriba como máximo 100 caracteres.») sin llamar al puerto, y el DTO publica `maxLength: 100`. Es un hueco del contrato S-M4-01 (pendiente 15): `docs/contratos-integracion.md` no cambia.
2. **Pila completa.** `consultar-productos-y-existencias-m4.pila-completa.e2e-spec.ts` arranca la aplicación sin reemplazar `FARMACIA_PORT` (con `appConPilaCompleta` de `test/support/app-consultas.ts`) y con `FARMACIA_BASE_URL` y `PACIENTES_BASE_URL` en dos servidores HTTP locales distintos. Con una sesión de CAJERO y una sede permitida, el servidor de M4 recibe el mismo `X-Sede-Id`, `Authorization`, `X-Modulo-Cliente: FACTURACION` y `X-Correlacion-Id`, y el cajero recibe el producto traducido. Una búsqueda de 101 caracteres no llega a M4 y no cuenta para el circuito. No se tocaron `e2e-env.ts` ni `jest-env.ts`.
3. **Ramas del interceptor** (`consulta-externa.ts`). Pruebas de contrato: un 201, un 204 y un 302 se traducen a 424 y cuentan como fallo (al quinto, el circuito se abre); un 201 con el cuerpo del producto tampoco se acepta en el detalle; un 404 con el código correcto pero `detalles` mal formado, o `ruta` que no es texto, también da 424; un 404 con `detalles` bien formados sigue siendo 404 de negocio.

Resultados: unitarias y contrato de la selección, 82 de 82 (`test/unit/caja` y `s-m4-01`); e2e de la feature, 26 de 26.

### Rupturas de las correcciones

| Cambio y prueba que lo detectó | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| `consultar-productos-y-existencias-m4.service.ts`: se desactivó el tope de 100. Fallaron 2 unitarias («rechaza q de más de 100…» y «cuenta los caracteres…») y 2 e2e («q de 101 caracteres da 400…» y la prueba de pila completa «una búsqueda de más de 100 caracteres…»). | `c8aaadf24bca0b2729e21be1e541dbeefacb8ac77c60da1e219a7611fb032292` | `65a3a66f58c8b220cc3865e74a2b59f2ea095af734b734519d89a8ef4dda490c` | `c8aaadf24bca0b2729e21be1e541dbeefacb8ac77c60da1e219a7611fb032292` |
| `farmacia-http.client.ts`: `conSede` pasó a `false`. Fallaron las 2 pruebas de la pila completa (la búsqueda y el detalle no envían `X-Sede-Id`) y 1 de contrato («reenvía X-Sede-Id…»). | `10daa083b64adf6812700bd9bc9b284709ec6fefa0e3cd01600dbb55e6d1d2de` | `b27e96fc8874f0979e8587969944837d4e6d4146c04af17d2a28ee396f21ba56` | `10daa083b64adf6812700bd9bc9b284709ec6fefa0e3cd01600dbb55e6d1d2de` |
| `consulta-externa.ts`: el interceptor aceptó cualquier 2xx. Fallaron las pruebas del 201 (búsqueda y detalle de M4, y la de M1), 3 en total. | `b30d4625208d404d46fcddf6849153b478b86dbcaa7d78faff9a8935e96cfe43` | `41a72cc034aa995d65d23ab2ba18f7bcecd428baa214b6fa6a9b0774d6c9362a` | `b30d4625208d404d46fcddf6849153b478b86dbcaa7d78faff9a8935e96cfe43` |

<!-- Feature M3-008 -->
## Unidad del producto

`productoVendibleDesde` valida que quede contenido al recortar `unidad`. Si solo hay espacios, la traducción habitual del cliente de Farmacia devuelve 424 FARMACIA_NO_DISPONIBLE. Una unidad válida mantiene el texto recibido. Así la venta evita publicar líneas que M4 rechazaría. El contrato común solo especifica texto en `docs/contratos-integracion.md:612,918`.
