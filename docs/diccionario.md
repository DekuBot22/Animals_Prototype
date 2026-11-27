# Diccionario general de Veterinaria SaaS

**Creado**: 2026-11-26

Glosario compartido por los cinco módulos, para que todos usemos los mismos términos con el mismo significado. Los nombres en `código` son los identificadores que se usan en tablas, campos JSON, eventos y clases (lenguaje ubicuo en español, sin tildes ni ñ).

## Actores

- **Superadministrador SaaS** (`SUPERADMIN`): opera la plataforma; registra clínicas y su suscripción. No pertenece a ninguna clínica. Actúa solo en M0.
- **Administrador de clínica** (`ADMIN_CLINICA`): configura su clínica: sedes, usuarios, catálogos, tarifas, impuestos, recargos, festivos, productos y proveedores. Anula facturas.
- **Recepcionista** (`RECEPCIONISTA`): registra tutores y mascotas, agenda citas, registra llegadas y consulta el carnet de vacunación.
- **Veterinario** (`VETERINARIO`): atiende pacientes, registra atenciones, aplica vacunas, emite recetas, hospitaliza, registra la evolución y da de alta.
- **Cajero** (`CAJERO`): factura cuentas, registra pagos, vende en mostrador y abre y cierra su caja.
- **Auxiliar de farmacia** (`AUX_FARMACIA`): recibe mercancía, controla existencias y lotes, ajusta inventario y dispensa recetas.
- **Tutor**: persona responsable de una o más mascotas; es quien paga. En la Fase 2 tendrá su propio portal; en la versión 1 no usa el sistema directamente.
- **Reloj del sistema**: actor no humano que dispara procesos programados (envío de recordatorios y transmisión de facturas).
- **Servicio de mensajería**: sistema externo que entrega correos (y WhatsApp en la Fase 2).
- **Proveedor de facturación electrónica**: sistema externo que valida facturas ante la DIAN. En la versión 1 se usa un simulador.
- **Proveedor de insumos**: empresa que vende productos a la clínica y recibe órdenes de compra por correo.
- **Módulos como actores**: en los diagramas, cada módulo aparece como actor «módulo» de los otros cuando consulta un servicio REST o publica un evento.

## Plataforma (M0)

- **Clínica** (`clinica`): cliente del SaaS (tenant). Todo dato de negocio pertenece a una clínica y nunca se muestra a otra. Tiene razón social, NIT, zona horaria y plan.
- **Sede** (`sede`): lugar físico de una clínica. Citas, jaulas, caja, inventario y atenciones ocurren en una sede.
- **Usuario** (`usuario`): persona que inicia sesión; tiene uno o varios roles y una o varias sedes.
- **Plan de suscripción** (`plan`): `BASICO` o `PRO`, con límite de sedes y de usuarios.
- **Token de acceso**: JWT RS256 que emite M0 y aceptan todos los módulos.

## Pacientes e Historia Clínica (M1)

- **Tutor** (`tutor`): responsable de la mascota. Se identifica por tipo y número de documento, únicos en la clínica. Guarda sus datos de contacto y de facturación y si acepta recordatorios.
- **Mascota / paciente** (`mascota`): animal atendido. Tiene número de historia consecutivo (`HC-000123`), especie, raza, sexo, fecha de nacimiento, tamaño, peso y alertas. Estados: `ACTIVA`, `FALLECIDA`.
- **Tamaño** (`tamano`): `PEQUENO`, `MEDIANO`, `GRANDE`, `GIGANTE`, `NO_APLICA`. Puede cambiar el precio base de un servicio.
- **Alerta del paciente**: alergia, condición crónica o comportamiento (por ejemplo "muerde") que se muestra en todas las pantallas donde aparece la mascota.
- **Especie y raza** (`especie`, `raza`): catálogos de la clínica.
- **Esquema de vacunación** (`esquema_vacunacion`): dosis recomendadas para una especie; cada dosis (`esquema_dosis`) dice desde qué edad aplica y cada cuántos días se repite.
- **Servicio clínico** (`servicio`): lo que la clínica ofrece (consulta, vacunación, cirugía, laboratorio, peluquería). Tiene precio base (y opcionalmente por tamaño), duración, categoría de impuesto y si requiere consentimiento. Las estancias de hospitalización **no** son servicios de M1: son de M2.
- **Atención clínica** (`atencion`): registro de lo que el veterinario hizo a una mascota en un momento. Tipos: `CONSULTA`, `CONTROL`, `VACUNACION`, `URGENCIA`, `EVOLUCION` (paciente hospitalizado). Estados: `BORRADOR` (editable solo por su autor) y `FINALIZADA` (inmutable).
- **Servicio aplicado** / **insumo aplicado** (`atencion_servicio`, `atencion_insumo`): líneas de la atención; cada una tiene un `lineaId` estable que usan M3 y M4 para no duplicar.
- **Insumo facturable**: producto usado en la atención que se cobra aparte (`facturableEnAtencion` en M4). Los no facturables van incluidos en el precio del servicio.
- **Vacuna aplicada** (`vacuna_aplicada`): aplicación de una vacuna con su lote y la fecha de la próxima dosis.
- **Receta** (`receta`): medicamentos para la casa, con consecutivo (`RX-000123`) y fecha de vencimiento. Se emite al finalizar la atención.
- **Consentimiento informado** (`consentimiento`): aceptación firmada por el tutor antes de una cirugía o anestesia.
- **Adenda** (`adenda`): aclaración o corrección agregada a una atención finalizada; nunca la reemplaza.
- **Historia clínica**: vista cronológica de todo lo anterior para una mascota.
- **Carnet de vacunación**: vista de vacunas aplicadas y próximas dosis.

## Agenda y Hospitalización (M2)

- **Agenda del veterinario** (`veterinario_agenda`): copia mínima de un veterinario de M0 (id, nombre, sedes) a la que se le asignan franjas.
- **Franja** (`horario_franja`) y **bloqueo de agenda** (`bloqueo_agenda`): cuándo atiende cada veterinario en cada sede y cuándo no (vacaciones, permisos, capacitación).
- **Datos de clínica y sede** (`datos_clinica`, `datos_sede`): copias de M0 que M2 usa para validar sedes y escribir los recordatorios sin llamar a M0.
- **Cita** (`cita`): reserva de un servicio para una mascota con un veterinario. Tipos: `PROGRAMADA`, `URGENCIA`. Estados: `PROGRAMADA`, `EN_SALA`, `EN_ATENCION`, `ATENDIDA`, `CANCELADA`, `NO_ASISTIO`.
- **Urgencia**: cita inmediata de tipo `URGENCIA`; entra directo a la sala de espera y puede cruzarse con otras citas.
- **Sala de espera**: citas `EN_SALA` y `EN_ATENCION` de hoy en una sede, con las urgencias primero.
- **Cambio de cita** (`cita_cambio`): reprogramación, cancelación o inasistencia, con quién y cuándo.
- **Aviso de vacuna** (`aviso_vacuna`): mensaje futuro al tutor antes de la próxima dosis. Estados: `PROGRAMADO`, `SIN_AUTORIZACION`, `ENVIADO`, `NO_ENVIADO`, `REEMPLAZADO`, `CANCELADO`.
- **Envío de recordatorio** (`envio_recordatorio`): cada correo enviado o intentado (recordatorio de cita o aviso de vacuna); nunca se repite.
- **Contacto copiado**: correo, teléfono y autorización del tutor guardados en citas y avisos; los mantiene al día el evento `TUTOR_ACTUALIZADO`.
- **Jaula** (`jaula`): lugar de hospitalización de una sede. Áreas: `GENERAL`, `AISLAMIENTO`, `UCI`. Tiene tamaño máximo y **tarifa por noche**.
- **Hospitalización** (`hospitalizacion`): estancia de una mascota desde el ingreso hasta el alta. Estados: `ACTIVA`, `CERRADA`.
- **Tramo** (`tramo_hospitalizacion`): parte de la estancia en una jaula; un traslado cierra un tramo y abre otro. Cada tramo congela la tarifa de su jaula.
- **Noche cobrable**: cada fecha (hora local de la clínica) desde la del ingreso hasta la anterior a la del alta; si el ingreso y el alta son el mismo día se cobra una noche. Se cobra con la tarifa del tramo donde durmió el paciente.

## Facturación y Caja (M3)

- **Configuración fiscal** (`configuracion_fiscal`): datos del emisor tal como están en el RUT, responsabilidad de IVA y si la facturación electrónica está activa.
- **Categoría de impuesto**: `GENERAL`, `REDUCIDA`, `EXENTO`, `EXCLUIDO`; el porcentaje de las dos primeras lo define cada clínica con fecha de vigencia (`tarifa_impuesto`).
- **Numeración** (`resolucion_numeracion`): rango autorizado de facturas o de notas crédito, con su prefijo y su último número usado.
- **Regla de recargo** (`regla_recargo`): porcentaje adicional sobre servicios clínicos según la hora (`NOCTURNO`) o el día (`FESTIVO`, que puede incluir domingos). Si aplican las dos, se usa la mayor; nunca se suman. No aplica a productos ni a estancias.
- **Festivo** (`festivo`): fecha del calendario de la clínica que activa el recargo festivo; los de Colombia se calculan solos.
- **Cargo** (`cargo`): valor por cobrar nacido de una atención, una estancia, una dispensación o una venta de mostrador, con su precio base congelado y su recargo. Estados: `PENDIENTE`, `FACTURADO`, `DESCARTADO`.
- **Cuenta**: los cargos pendientes de un tutor en una sede.
- **Estancia liquidada** (`estancia`): hospitalización cuya alta ya llegó; sus cargos se pueden facturar.
- **Adquiriente**: a nombre de quien sale la factura: el tutor (datos de M1), consumidor final u otra persona o empresa con sus datos.
- **Factura** (`factura`, `factura_linea`): documento con consecutivo oficial (`prefijo + número`), inmutable; calcula el IVA de cada línea con el porcentaje vigente al emitirla. Estados: `EMITIDA`, `ANULADA`. Estado de pago: `PENDIENTE`, `PARCIAL`, `PAGADA`.
- **Nota crédito** (`nota_credito`): anula por completo una factura sin pagos vigentes; sus cargos vuelven a `PENDIENTE`, se descartan o se refacturan en el mismo paso.
- **Pago** (`pago`): abono a una factura con un medio (`EFECTIVO`, `TARJETA_DEBITO`, `TARJETA_CREDITO`, `TRANSFERENCIA`); una **devolución** lo reversa.
- **Sesión de caja** (`sesion_caja`): turno de un cajero en una sede, entre la apertura y el cierre con arqueo.
- **Venta de mostrador** (`venta_mostrador`): venta de productos sin receta (alimentos, accesorios) facturada en el mismo paso, a consumidor final o a quien la pida.
- **Transmisión** (`transmision_documento`): envío de una factura o nota crédito al proveedor tecnológico, con su CUFE o CUDE (SHA-384) y su estado.

## Farmacia e Inventario (M4)

- **Proveedor** (`proveedor`): empresa que vende a la clínica; recibe órdenes de compra por correo.
- **Producto** (`producto`): medicamento, vacuna, insumo, alimento o accesorio, con precio base, categoría de impuesto, si requiere receta, si se cobra aparte cuando se usa en una atención (`facturable_en_atencion`) y su stock mínimo por sede (`producto_sede`).
- **Lote** (`lote`): unidades de un producto con el mismo código de lote y fecha de vencimiento en una sede. Los productos que no manejan lote, y los faltantes de una venta, usan el lote técnico `SIN-LOTE`.
- **FEFO**: "primero en vencer, primero en salir"; regla para elegir el lote de cada salida. Nunca se sale de un lote vencido.
- **Movimiento de inventario / kardex** (`movimiento_inventario`): toda entrada, salida o ajuste, con su origen y el saldo resultante del lote.
- **Existencia**: suma de los lotes no vencidos de un producto en una sede. Puede quedar negativa cuando se registra un hecho físico sin existencia en el sistema; eso genera una alerta.
- **Entrada de mercancía** (`entrada_mercancia`) y **ajuste** (`ajuste_inventario`): lo que llega de un proveedor y las correcciones con motivo.
- **Receta por dispensar** (`receta_por_dispensar`): copia en M4 de una receta emitida en M1, con lo prescrito y lo ya entregado. Estados: `PENDIENTE`, `PARCIAL`, `DISPENSADA`.
- **Dispensación** (`dispensacion`): entrega de productos de una receta, por lote.
- **Alerta de inventario**: `STOCK_BAJO`, `EXISTENCIA_NEGATIVA`, `POR_VENCER` o `VENCIDO`; se calcula en el momento, no se guarda.
- **Orden de compra** (`orden_compra`): pedido a un proveedor, con consecutivo `OC-000123`. Estados: `BORRADOR`, `ENVIADA`, `RECIBIDA_PARCIAL`, `RECIBIDA`, `CANCELADA`.

## Integración

- **Servicio REST entre módulos**: consulta síncrona que un módulo hace a otro durante una acción de un usuario, reenviando su token.
- **Evento**: hecho de negocio publicado en `veterinaria.events` con el sobre estándar. Se nombra en pasado (`ATENCION_FINALIZADA`).
- **Outbox / inbox**: tablas que garantizan que un evento se publique si y solo si el cambio de negocio se guardó, y que se procese una sola vez.
- **Revisión manual**: cola `.dlq` de cada consumidor, para eventos que no se pueden procesar sin intervención.
