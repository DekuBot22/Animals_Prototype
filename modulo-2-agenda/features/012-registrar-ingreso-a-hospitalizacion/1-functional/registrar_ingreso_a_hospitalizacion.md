# Especificación de funcionalidad: Registrar ingreso a hospitalización

**Creado**: 2026-11-26  
**Feature**: M2-012 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 3  
**Caso de uso del diagrama**: «Registrar ingreso a hospitalización» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Veterinario  
**Pantalla**: Ingreso a hospitalización  
**Depende de**: [M2-002 Gestionar jaulas y tarifas de estancia](../../002-gestionar-jaulas-y-tarifas-de-estancia/1-functional/gestionar_jaulas_y_tarifas_de_estancia.md), [M2-003 Consultar paciente y tutor (M1)](../../003-consultar-paciente-y-tutor-m1/1-functional/consultar_paciente_y_tutor_m1.md)  

## Resumen

El veterinario hospitaliza una mascota en una jaula disponible y compatible de su sede. Un caso infeccioso solo va a aislamiento. La tarifa de la jaula queda congelada en el primer tramo y los datos del tutor a quien se cobrará se copian de M1. «include» M2-003.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El veterinario hospitaliza un paciente (Prioridad: P1)

Como veterinario, quiero ingresar un paciente a una jaula, para iniciar su estancia y su cobro.

**Por qué esta prioridad**: La estancia genera cargos por noche y por cada evolución.

**Prueba independiente**: Se puede ingresar un paciente y verlo en el tablero (M2-013).

**Escenarios de aceptación**:

1. **Escenario**: Ingreso
   - **Dada** la jaula G-03, libre y de área general, y Luna (mediana)
   - **Cuando** se ingresa a Luna
   - **Entonces** queda una hospitalización «Activa» con su primer tramo en G-03 a 80.000 por noche

2. **Escenario**: Infeccioso
   - **Dado** un caso de parvovirus marcado infeccioso
   - **Cuando** se intenta ingresar en una jaula general
   - **Entonces** se rechaza con el aviso «Un caso infeccioso solo va a jaulas de aislamiento»

3. **Escenario**: Jaula ocupada
   - **Dados** dos veterinarios que eligen G-03 a la vez
   - **Cuando** ambos confirman
   - **Entonces** uno ingresa y el otro recibe «La jaula tiene un paciente»

4. **Escenario**: Tamaño
   - **Dado** un perro gigante
   - **Cuando** se intenta ingresar en una jaula de tamaño máximo mediano
   - **Entonces** se rechaza con el aviso «El tamaño de la mascota supera el máximo de la jaula»

5. **Escenario**: Ya hospitalizada
   - **Dado** Luna con una estancia activa
   - **Cuando** se intenta ingresarla otra vez
   - **Entonces** se rechaza con el aviso «La mascota ya tiene una hospitalización activa»

---

### Casos límite

- La hora de ingreso la fija el servidor.
- Desde una atención de M1 se puede ir directo a la pantalla de ingreso, con la mascota y la atención ya elegidas.
- El tutor copiado al ingresar es a quien se cobra la estancia, aunque la mascota cambie de tutor durante ella.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir al veterinario ingresar una mascota activa (M2-003) que no tenga otra estancia en curso, en una jaula activa, libre y de la sede activa.
- **FR-002**: El sistema DEBE validar tamaño compatible y que un caso infeccioso vaya a una jaula de aislamiento.
- **FR-003**: El sistema DEBE crear la hospitalización «Activa» y su primer tramo con la tarifa y la categoría de impuesto vigentes de la jaula.
- **FR-004**: El sistema DEBE copiar mascota, alertas y tutor (nombre, tipo y número de documento) de M1.
- **FR-005**: El sistema DEBE garantizar un paciente por jaula y una estancia activa por mascota aun con peticiones simultáneas.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Hospitalización**: Estancia de una mascota desde el ingreso hasta el alta.
- **Tramo**: Periodo en una jaula con su tarifa congelada.

### Reglas de negocio

- **BR-001**: Un caso infeccioso solo va a jaulas de aislamiento.
- **BR-002**: La tarifa se congela al abrir cada tramo.

## Requisitos no funcionales

- **NFR-001**: Concurrencia: aunque dos veterinarios actúen a la vez, una jaula nunca recibe dos pacientes ni una mascota queda con dos estancias.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 0% de las jaulas tiene dos pacientes.
- **SC-002**: El 0% de los casos infecciosos queda fuera de aislamiento.
