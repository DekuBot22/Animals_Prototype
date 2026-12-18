// Feature INTEGRACION
// Feature M2-005

# Integración de los cinco servicios veterinarios

Desde esta carpeta, con Node 22 o superior, npm y Docker Compose v2 disponibles, ejecute `npm test`. Para un solo recorrido use `npm test -- --flujo 2` con un número de 1 a 5. También puede invocar `node correr.mjs --flujo 2`. Instale antes las dependencias de cada módulo con `npm ci` en su carpeta. La suite no requiere instalación propia. Se presupone el entorno local del proyecto sin archivos `.env`.

**Cada ejecución elimina y recrea las cinco bases de integración y el vhost de integración**, incluso con un único flujo. No lance dos corridas simultáneas. Los puertos 3000–3004 deben estar libres. Compose usa 5432, 5672, 15672, 1025 y 8025. Los contenedores se mantienen en ejecución al terminar. El lanzador apaga los procesos de las aplicaciones tanto al terminar como al fallar o al recibir Ctrl+C.

Una corrida completa de los cinco flujos, con las imágenes ya descargadas, tardó 171 s medidos el 17-dic-2026 en el equipo de desarrollo; el flujo 1 tardó 53 s, casi todo esperando la transmisión de la factura. El flujo 1 puede tardar hasta 100 s más según cuándo el proceso de M3 transmita la factura. La primera descarga puede tardar más. Cada efecto asíncrono se consulta cada 250 ms durante un máximo de 15 s, salvo la factura electrónica. El arranque tiene un límite de 60 s por servicio.

Los registros de la última ejecución están en `os.tmpdir()/veterinaria-integracion/`, normalmente `%TEMP%\veterinaria-integracion\` en Windows. Los archivos son `plataforma.log`, `pacientes.log`, `agenda.log`, `facturacion.log` y `farmacia.log`. El lanzador muestra sus rutas y, si falla, las últimas 40 líneas de cada servicio iniciado. Las peticiones incluyen un identificador de correlación para localizar un error.

## Medición de NFR-002 (M2-005)

Desde `integracion/`, ejecute `npm run medir` (equivale a `node correr.mjs --medir`). Se recrean las bases y el vhost y se preparan los cinco servicios como en la corrida normal. Solo se mide `GET /api/disponibilidad` con la sesión de recepción, el servicio de consulta, el veterinario y la fecha local de hoy en la sede. La medición queda fuera de `npm test` porque depende de la carga del equipo.

**Decisión de diseño (por confirmar con el equipo)**. Se descartan 20 peticiones de calentamiento y se miden 200 en serie. El p95 usa el rango más cercano, la posición `ceil(0.95 × n)` contando desde 1 en los tiempos ordenados de menor a mayor (190 de 200). Puede comprobar el cálculo sin Docker con `node --test medicion/percentiles.test.mjs`.

El cliente mide hasta recibir el cuerpo completo e informa p50, p95, p99 y máximo en milisegundos. Cada petición, incluido el calentamiento, debe devolver HTTP 200 con espacios. Solo en esta corrida, un observador de Node registra en `pacientes.log` las consultas de Agenda al detalle del servicio (S-M1-02). Se exige una coincidencia por cada una de las 200 correlaciones medidas y un p95 inferior a 400 ms.

**Resultado del 17-dic-2026**, en el equipo de desarrollo: la primera corrida dio p50 de 55,0 ms, p95 de 83,3 ms, p99 de 97,8 ms y máximo de 105,3 ms. Las siguientes dieron un p95 de 19 a 20 ms. M1 registró 220 consultas: las 20 de calentamiento y las 200 medidas. Con el umbral en 1 ms, o con el observador de M1 sin registrar, la medición falla. Cierra M2-005 T039.

## Cobertura

| Flujo | Comprobaciones |
|---|---|
| 1. Consulta | Disponibilidad, cita, llegada, sala, atención, precios congelados, cargos con el recargo festivo y salida del lote elegido aunque otro venza antes. Caja, factura con los datos vigentes del tutor y totales fijados por las reglas (subtotal, recargos, impuestos y total), pago, aceptación y correo con el número, el adquiriente, los totales y el CUFE. |
| 2. Hospitalización | Ingreso en su propia jaula, tablero, evolución con insumo sin lote y recargo festivo en la consulta, rechazo de facturación anticipada, traslado, alta, liquidación, factura conjunta con totales fijados y pago. |
| 3. Receta | Emisión, recepción en Farmacia, sugerencia FEFO, entrega y kardex. Cargo al precio de M4, consulta con recargo festivo y cobro conjunto con totales fijados. |
| 4. Mostrador | Consulta de existencias desde M3, dos ventas, consumo FEFO, saldo negativo en el lote técnico, alerta y ambos pagos. |
| 5. Vacuna | Aplicación y próxima dosis en el carnet, salida del lote VAC-A en el kardex y aviso de M2-016 con su fecha de envío. Retiro y restitución de autorización en M1, cambios de correo en la cita futura y en el aviso (`PROGRAMADO`, `SIN_AUTORIZACION`, `PROGRAMADO`), fallecimiento, cancelación de cita y aviso (`CANCELADO`) y estancia que requiere alta, en su propia jaula. |

Se verifica la integración por sus efectos públicos. No se inspeccionan directamente el contenido de las colas ni el outbox. La única lectura de una tabla es la de los avisos de vacuna del flujo 5 (decisión 9). Quedan fuera el navegador, los frontends, el envío de recordatorios y los proveedores fiscales reales.

### Decisión de diseño (por confirmar con el equipo)

1. La suite vive en la carpeta `integracion/` de la raíz, con su propio `package.json`. Usa archivos `.mjs`, las API nativas de Node y `node:test` en serie. El primer campo de `package.json` contiene el marcador de la feature porque JSON no admite comentarios.
2. Los identificadores propios se escriben en español sin tildes ni eñe. Los mensajes de error incluyen flujo, paso y feature. Se respetan los nombres de los contratos públicos.
3. Se recrean `plataforma_integracion`, `pacientes_integracion` con `pg_trgm` y `unaccent`, `agenda_integracion` con `btree_gist`, `facturacion_integracion` y `farmacia_integracion`. La API de gestión de RabbitMQ recrea el vhost `integracion` y sus permisos para `vet`. Mailpit se comparte y se consulta por destinatario único y asunto.
4. La pareja RSA se genera en memoria en cada ejecución y solo la recibe M0. Los demás módulos validan los tokens con `http://localhost:3000/.well-known/jwks.json`.
5. La configuración se entrega por entorno a cada hijo, con las credenciales locales `vet`/`vet` de Compose. La semilla recibe correo y contraseña aleatorios por entorno. No se crean archivos de secretos.
6. La preparación y los recorridos usan REST con las sesiones de M0 y la API de Mailpit. Las operaciones de infraestructura, migraciones y semilla preceden a la preparación. `INTEGRACION_CONTEXTO` transmite por JSON las URL, los tokens operativos y los datos comunes.
7. M2 usa `RECORDATORIOS_ACTIVOS=false`. No se esperan los ciclos de 15 minutos de M2-017. La entrega de recordatorios a Mailpit se prueba por separado en M2.
8. M3 usa `TRANSMISION_FE_ACTIVA=true` y su simulador. El flujo 1 concede un único plazo de 100 s para encontrar la factura aceptada y su mensaje en Mailpit.
9. Excepción a la caja negra, por confirmar con el equipo: M2 no expone los avisos de vacuna por REST y ninguna spec lo pide, así que el flujo 5 los lee de la tabla `aviso_vacuna` de `agenda_integracion` con un `SELECT` de solo lectura (`docker compose exec -T postgres psql -U vet -d agenda_integracion`), filtrado por `clinica_id`, `mascota_id` y `dosis_codigo`. Comprueba la secuencia `PROGRAMADO`, `SIN_AUTORIZACION` al retirar la autorización, `PROGRAMADO` al volver a darla y `CANCELADO` tras el fallecimiento, con la fecha de envío (la próxima dosis menos 7 días), la zona y el contacto copiado. No se agregó ningún endpoint.
10. Recargo: el recargo festivo de M3-002 al 10 % para la categoría `CONSULTA` y la fecha local de hoy cargada como festivo propio (M3-003). Así todo cargo de consulta lleva un recargo que no depende de la hora ni del día de la corrida, y no hay regla nocturna que pueda sumar otro. El valor esperado es precio por cantidad por 10 % (60000.00 x 1 x 10 % = 6000.00) y el impuesto se calcula sobre la base con el recargo, como dice M3-010. Los flujos 1, 2 y 3 lo incluyen en sus totales esperados.
11. Cada flujo que hospitaliza (2 y 5) usa su propia jaula, creada en la preparación: la falla de uno no ocupa la jaula del otro.

### Decisión de implementación (por confirmar)

- M0 crea la sede junto con la clínica. Se elige una zona IANA entre Bogotá, Nairobi y Numea que sitúe el reloj local entre las 08:00 y las 15:59. Hay franjas de 08:00 a 18:00 todos los días. M2 ofrece el espacio de hoy y se reserva uno con más de media hora de margen. Cada fecha procede del mismo calendario local.
- Se usa la especie canina inicial de M1 y se configura su esquema. Los servicios requieren una cantidad entera JSON. Las cantidades de productos y los importes se envían como texto decimal. Se configuran tarifas del 19 % y del 5 % y el recargo festivo de la decisión 10, sin recargo nocturno. Se reutiliza la sesión de caja abierta en los flujos siguientes.
- La primera venta consume dos unidades del lote próximo y una del siguiente. La segunda agota el resto y deja una unidad faltante. Vender todo de una vez impediría distinguir FEFO del orden inverso por el saldo final.
- En una hospitalización de unas horas pueden haber transcurrido cero medianoches. **Se cobra una noche** del tramo vigente al alta según M2-015. M3-005 agrupa las noches por tramo, por lo que solo se espera un cargo de estancia, a la tarifa de la segunda jaula. El contrato exige al menos una noche.

## Hallazgos de la revisión estática

**Límite del flujo 5 (resuelto con la decisión 9).** M2-016 y M2-018 declaran cero endpoints en sus respectivos `2-technical/plan.md` y el detalle de cita omite los avisos. Por eso el flujo 5 lee la tabla `aviso_vacuna` con un `SELECT`, y ya no queda ningún `test.todo`.

**Precisión del contacto (corregida).** M1 trunca los milisegundos de `actualizadoEn`. M2-018 descarta solo los eventos anteriores al último aplicado. El flujo 5 usa correos distintos y comprueba el efecto de cada edición antes de enviar la siguiente. Las consultas a Agenda y a PostgreSQL pueden cruzar el límite de un segundo. La prueba T022 de M2-018 fija dos eventos distintos con la misma hora y comprueba también el reenvío del primero.

**Esperas HTTP.** Se reintenta un 404 durante la espera. Los demás estados inesperados fallan al recibirlos. Durante el arranque se espera la conexión inicial y se admite el 424 de `/health` mientras Nest establece la conexión con RabbitMQ: los cinco módulos responden 424, nunca 5xx, cuando una dependencia no responde.

### Eventos y servicios revisados

Las referencias siguientes usan M0 a M4 para identificar el módulo y el nombre único del archivo dentro de su `src/`. Se compararon los datos de la versión 1, los identificadores, la nulabilidad, las cantidades e importes decimales como texto, las fechas locales y los instantes con offset. Las ocho claves de `modulo.config.ts` coinciden entre publicadores y consumidores sobre `veterinaria.events`.

| Evento y clave | Construcción | Lectura y diferencias |
|---|---|---|
| ATENCION_FINALIZADA · `pacientes.atencion.finalizada` | M1 `atencion-finalizada.ts:68–114` | M2 `atencion-finalizada.consumer.ts:32–53` lee cita, atención, sede, fin y usuario. M4 `salida-atencion.ts:113–139` lee atención, sede, fin e identificadores y cantidad del insumo. M3 `leer-atencion.ts:26–63` y `campos-evento.ts:43–76` leen los campos de cobro, sin exigir el lote, el producto, el identificador del servicio, la cita, el fin ni el veterinario. M3 trata `hospitalizacionId` ausente como nulo, porque el contrato lo declara opcional (línea 55), y lo exige solo en evoluciones. |
| VACUNA_APLICADA · `pacientes.vacuna.aplicada` | M1 `vacuna-aplicada.ts:160–180` | M2 `vacuna-aplicada.consumer.ts:34–85` valida la dosis, el lote, las referencias, el contacto y la fecha opcional. Sin diferencias de formato. |
| RECETA_EMITIDA · `pacientes.receta.emitida` | M1 `receta.ts:246–270` | M4 `receta-dispensar.ts:307–365` admite producto nulo o ausente y exige consecutivo RX con seis o más dígitos. Coincide con M1. |
| TUTOR_ACTUALIZADO · `pacientes.tutor.actualizado` | M1 `tutor-actualizado.ts:35–46`, `fechas.ts:55–60` | M2 `tutor-actualizado.consumer.ts:41–83`, `contacto-copiado.ts:19–34` y `prisma-contacto-copiado.repository.ts:24`. Valida ambos motivos y trata el tipo documental como texto no vacío. El empate temporal quedó corregido (`<=`). |
| MASCOTA_INACTIVADA · `pacientes.mascota.inactivada` | M1 `mascota-inactivada.ts:29–33` | M2 `mascota-inactivada.consumer.ts:34–66` valida identificador, nombre, motivo, fecha e instante. Sin diferencias. |
| ALTA_REGISTRADA · `agenda.alta.registrada` | M2 `alta-registrada.ts:35–46`, `noche-cobrable.ts:22–55` | M3 `leer-alta.ts:24–54` valida cabecera y noches. Impone un máximo de 1000 noches que no figura en el contrato, línea 446, ni en el cálculo de M2. |
| PRODUCTOS_DISPENSADOS · `farmacia.productos.dispensados` | M4 `productos-dispensados.ts:47–68` | M3 `leer-dispensacion.ts:20–35`, `campos-evento.ts:43–76`. Valida los datos de cobro y omite la validación de receta, código, producto, lote y unidad. |
| VENTA_MOSTRADOR_REGISTRADA · `facturacion.venta-mostrador.registrada` | M3 `registrar-venta-de-mostrador.service.ts:96–106`, `venta-mostrador.ts:47–67,118` | M4 `salida-venta.ts:126–155` admite el detalle publicado, sin diferencias para los valores emitidos. |

M4 comprueba el tipo esperado de la cola y la estructura general del sobre, pero sus adaptadores entregan los datos sin restringir origen y versión a los productores actuales (`procesar-evento.service.ts:63–68`, `sobre-evento.ts:127–139`, `atencion-finalizada.consumer.ts:42–43`, `receta-emitida.consumer.ts:56–57`, `venta-mostrador-registrada.consumer.ts:55–60`).

M3 rechaza el evento con una línea fuera de los topes del contrato, línea 27 (`cargo.ts:67–78`, `estancia-liquidada.ts:69–71`, `cargo-dispensacion.ts`, `campos-evento.ts:49–53`). M1 ya los aplica al agregar la línea: cantidad hasta 99999999.99 y total de la línea hasta 9999999999.99 (`insumo-aplicado.ts`), y en un servicio otra vez al congelar el precio. Los datos de la suite caben dentro de esos límites.

| REST | Resultado |
|---|---|
| S-M0-01 | M0 `consultar-datos-de-plataforma.service.ts:43–98` y M2 `plataforma-http.client.ts:11–65` concuerdan en las tres consultas. Ciudad y dirección ausentes llegan como cadenas vacías, válidas para el cliente. |
| S-M1-01 | M1 `ficha-resumida-paciente.ts:123–169`, M2 `contrato-pacientes.ts:71–162` y M3 `datos-adquiriente.ts:20–31` concuerdan en los datos compartidos. M3 solo consulta el tutor. Para búsquedas demasiado cortas M1 devuelve `BUSQUEDA_MUY_CORTA` (`consultar-paciente-y-tutor.service.ts:45–46`, `consultar-paciente-y-tutor.controller.ts:60`). El contrato, línea 762, solo enumera `DATOS_INVALIDOS` para 400. |
| S-M1-02 | M1 `servicio-vista-consulta.ts:31–41` entrega el catálogo completo. M2 `contrato-pacientes.ts:165–188` valida solo identificador, código, nombre, duración y, para detalle, agendable. Omite categoría, consentimiento, precios e impuesto. |
| S-M4-01 | M4 `consultar-productos-y-existencias.service.ts:59–77,184–205` y `producto-con-existencia.ts:55–66` coinciden con ambos clientes. M1 `producto-disponible.ts:120–135,154–166` reconstruye página y tamaño, acepta total ausente y no rechaza expresamente lotes técnicos o lotes en productos sin manejo de lote. M3 `producto-vendible.ts:39–54,78–89` exige las tres cifras de paginación y rechaza esos lotes. |

Estas diferencias de validación no implican por sí solas que fallen los ejemplos válidos. Las correcciones de este tramo se documentan en M1-010, M2-018 y M3-004.
