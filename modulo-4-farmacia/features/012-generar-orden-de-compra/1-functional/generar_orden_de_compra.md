# Especificación de funcionalidad: Generar orden de compra

**Creado**: 2026-11-26  
**Feature**: M4-012 · **Módulo**: M4 · Farmacia e Inventario · **Fase global**: 3  
**Caso de uso del diagrama**: «Generar orden de compra» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Administrador de clínica, «externo» Proveedor de insumos  
**Pantalla**: Órdenes de compra  
**Depende de**: [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md), [M4-011 Consultar alertas de stock y vencimiento](../../011-consultar-alertas-de-stock-y-vencimiento/1-functional/consultar_alertas_de_stock_y_vencimiento.md)  

## Resumen

El administrador arma una orden de compra para un proveedor (con sugerencia a partir de los productos bajo el mínimo), la envía por correo y farmacia registra su recepción, que crea la entrada de mercancía (M4-003) y actualiza lo recibido.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El administrador pide mercancía (Prioridad: P1)

Como administrador de clínica, quiero generar y enviar órdenes de compra, para reponer a tiempo.

**Por qué esta prioridad**: Las alertas de stock deben terminar en una compra.

**Prueba independiente**: Se puede generar una orden sugerida, enviarla y ver el correo en Mailpit.

**Escenarios de aceptación**:

1. **Escenario**: Sugerencia
   - **Dados** tres productos del proveedor bajo el mínimo
   - **Cuando** se pide la sugerencia
   - **Entonces** se propone cada uno con cantidad = 2 × mínimo − existencia

2. **Escenario**: Enviar
   - **Dada** una orden en borrador
   - **Cuando** se envía
   - **Entonces** recibe el número OC-000001, queda «Enviada» y el proveedor recibe el correo con el detalle y la dirección de entrega

3. **Escenario**: Sin correo
   - **Dado** un proveedor sin correo
   - **Cuando** se intenta enviar
   - **Entonces** se rechaza con el aviso «El proveedor no tiene correo para enviar la orden»

4. **Escenario**: Editar enviada
   - **Dada** una orden «Enviada»
   - **Cuando** se intenta editar
   - **Entonces** se rechaza con el aviso «La orden ya no está en borrador o está cerrada»

5. **Escenario**: Cancelar
   - **Dada** una orden en borrador o enviada
   - **Cuando** el administrador la cancela con un motivo
   - **Entonces** queda cancelada y ya no se puede recibir

---

### Historia de usuario 2 - Farmacia recibe la orden (Prioridad: P1)

Como auxiliar de farmacia, quiero registrar lo que llega de una orden, para que entre al inventario y se sepa qué falta.

**Por qué esta prioridad**: Cierra el ciclo de compra.

**Prueba independiente**: Se puede recibir parte de una orden y ver «Recibida en parte».

**Escenarios de aceptación**:

1. **Escenario**: Recepción parcial
   - **Dada** una orden de 100 unidades de un producto y 50 de otro
   - **Cuando** llegan las 100 del primero y 20 del segundo
   - **Entonces** se crea la entrada y la orden queda recibida en parte

2. **Escenario**: Completa
   - **Dado** lo que faltaba
   - **Cuando** llega
   - **Entonces** la orden queda «Recibida»

3. **Escenario**: Producto ajeno
   - **Dado** un producto que no está en la orden
   - **Cuando** se recibe
   - **Entonces** se rechaza con el aviso «El producto recibido no está en la orden»

---

### Casos límite

- La dirección de entrega la precarga la app con la sede de M0 (la consulta de datos de plataforma de M0 desde el frontend) y se guarda en la orden; el backend de M4 no llama a M0.
- La sugerencia usa la existencia tal cual está, incluso si es negativa: la fórmula no la corrige.
- Recibir más de lo pedido se permite con advertencia.
- Una orden cancelada no se reabre.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE sugerir para un proveedor y una sede los productos bajo el mínimo (proveedor preferido) con cantidad = 2 × mínimo − existencia.
- **FR-002**: El sistema DEBE permitir al administrador de clínica crear y editar órdenes en «Borrador» con al menos un producto, y cancelarlas mientras no estén recibidas.
- **FR-003**: El sistema DEBE enviar la orden: asignarle su número consecutivo, enviar el correo al proveedor y dejarla enviada.
- **FR-004**: El sistema DEBE registrar recepciones de una orden enviada o recibida en parte, creando la entrada de mercancía (M4-003) y acumulando lo recibido.
- **FR-005**: El sistema DEBE pasar la orden a «Recibida en parte» o «Recibida» según lo recibido.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Orden de compra**: Pedido a un proveedor con su estado y su recepción.

### Reglas de negocio

- **BR-001**: Una orden enviada no se edita.
- **BR-002**: La recepción es una entrada de mercancía con referencia a la orden.

## Requisitos no funcionales

- **NFR-001**: El correo al proveedor se envía solo cuando la orden ya quedó guardada; si el envío falla, la orden queda enviada con la opción de reenviar.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las recepciones crea su entrada y actualiza la orden.
