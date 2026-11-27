# Especificación de funcionalidad: Facturar cuenta

**Creado**: 2026-11-26  
**Feature**: M3-010 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 2  
**Caso de uso del diagrama**: «Facturar cuenta» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Cajero  
**Pantalla**: Cuentas por facturar  
**Depende de**: [M3-001 Configurar impuestos y facturación](../../001-configurar-impuestos-y-facturacion/1-functional/configurar_impuestos_y_facturacion.md), [M3-004 Registrar cargos de la atención](../../004-registrar-cargos-de-la-atencion/1-functional/registrar_cargos_de_la_atencion.md), [M3-009 Consultar paciente y tutor (M1)](../../009-consultar-paciente-y-tutor-m1/1-functional/consultar_paciente_y_tutor_m1.md)  

## Resumen

El cajero abre la cuenta de un tutor (cargos pendientes en la sede), elige qué facturar y emite la factura: se calcula el impuesto vigente de cada línea, se asigna el consecutivo autorizado y los cargos quedan facturados. La factura es inmutable. «include» M3-009; la extiende M3-013.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El cajero factura la cuenta de un tutor (Prioridad: P1)

Como cajero, quiero facturar los cargos pendientes de un tutor, para cobrarle lo que se le atendió.

**Por qué esta prioridad**: Convierte cargos en ingresos con soporte legal.

**Prueba independiente**: Se puede facturar la cuenta del ejemplo y ver la factura con su número, impuestos y totales.

**Escenarios de aceptación**:

1. **Escenario**: Factura
   - **Dada** una consulta de 60.000 general con 19 % y un producto de 18.000 excluido
   - **Cuando** se factura a nombre del tutor
   - **Entonces** se emite FE-1 con impuesto 11.400 y total 89.400; los cargos quedan «Facturado»

2. **Escenario**: Selección
   - **Dados** tres cargos pendientes
   - **Cuando** se eligen dos
   - **Entonces** el tercero sigue pendiente

3. **Escenario**: Hospitalización en curso
   - **Dado** un cargo de una evolución sin alta
   - **Cuando** se intenta facturar
   - **Entonces** se rechaza con el aviso «Hay cargos de una hospitalización sin alta; se facturan cuando llegue el alta»

4. **Escenario**: Sin configuración
   - **Dada** una clínica sin numeración
   - **Cuando** se intenta facturar
   - **Entonces** se rechaza con el aviso «Faltan los datos del emisor, la numeración vigente o las tarifas de impuesto»

5. **Escenario**: Facturación simultánea
   - **Dados** dos cajeros facturan el mismo cargo a la vez
   - **Cuando** ambos confirman
   - **Entonces** uno emite y el otro recibe «El cargo ya se facturó o se descartó»

6. **Escenario**: Agrupación
   - **Dado** un tutor con cargos de dos mascotas, de dos atenciones distintas
   - **Cuando** el cajero abre su cuenta
   - **Entonces** los cargos se muestran agrupados por mascota y por atención

---

### Historia de usuario 2 - El cajero consulta e imprime facturas (Prioridad: P1)

Como cajero, quiero buscar e imprimir facturas, para entregarlas y responder preguntas.

**Por qué esta prioridad**: El tutor necesita su factura.

**Prueba independiente**: Se puede buscar una factura por número y abrir su vista de impresión.

**Escenarios de aceptación**:

1. **Escenario**: Impresión
   - **Dada** una factura emitida
   - **Cuando** se abre
   - **Entonces** muestra emisor, adquiriente, líneas con recargo e impuesto, totales, estado de pago y, si aplica, CUFE

---

### Historia de usuario 3 - El administrador descarta un cargo (Prioridad: P3)

Como administrador, quiero descartar un cargo que no se debe cobrar, para que no quede pendiente para siempre.

**Por qué esta prioridad**: Una cortesía o un error de registro no se cobra.

**Prueba independiente**: Se puede descartar un cargo con motivo y ver que desaparece de la cuenta.

**Escenarios de aceptación**:

1. **Escenario**: Descartar
   - **Dado** un cargo pendiente
   - **Cuando** el administrador lo descarta por cortesía
   - **Entonces** queda «Descartado» con motivo y responsable

2. **Escenario**: Ya facturado
   - **Dado** un cargo facturado
   - **Cuando** se intenta descartar
   - **Entonces** se rechaza con el aviso «El cargo ya se facturó o se descartó»

---

### Casos límite

- Una factura tiene cargos de un solo tutor y de la sede activa.
- Los cargos de una hospitalización se facturan después de su alta (M3-005).
- El adquiriente puede ser el tutor (datos de M1), consumidor final u otra persona o empresa con sus datos.
- El redondeo es *half-up* a 2 decimales por línea; los totales son la suma de las líneas.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE listar las cuentas con cargos pendientes de la sede activa y mostrar el detalle de cada una agrupado por mascota, atención y hospitalización.
- **FR-002**: El sistema DEBE emitir una factura con los cargos elegidos, validando que estén «Pendiente», sean del mismo tutor y de la sede, y no pertenezcan a una hospitalización sin alta.
- **FR-003**: El sistema DEBE calcular por línea: base = precio × cantidad + recargo; impuesto = base × porcentaje vigente (M3-001); total = base + impuesto.
- **FR-004**: El sistema DEBE asignar el siguiente consecutivo de la numeración activa y copiar los datos del adquiriente (del tutor con M3-009, consumidor final u otro).
- **FR-005**: El sistema DEBE marcar los cargos «Facturado» y dejar la factura «Emitida» con saldo igual al total, todo junto o nada.
- **FR-006**: El sistema DEBE ejecutar, al emitir una factura, los efectos adicionales que registren otras funciones del módulo, como la transmisión electrónica (M3-013).
- **FR-007**: El sistema DEBE permitir buscar facturas e imprimirlas.
- **FR-008**: El sistema DEBE permitir al administrador de clínica descartar un cargo pendiente con motivo.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Factura**: Documento inmutable con líneas, impuestos y totales.
- **Cuenta**: Cargos pendientes de un tutor en una sede.

### Reglas de negocio

- **BR-001**: Una factura nunca se modifica ni se borra; se anula con nota crédito (M3-014).
- **BR-002**: El impuesto se fija al emitir.

## Requisitos no funcionales

- **NFR-001**: Consistencia: dos facturas nunca comparten consecutivo y un cargo nunca queda en dos facturas vigentes.
- **NFR-002**: Rendimiento: emitir una factura se siente inmediato para el cajero, incluida la consulta de los datos del tutor.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 0% de los cargos aparece en dos facturas vigentes.
- **SC-002**: El 100% de las facturas cuadra: suma de líneas = total.
