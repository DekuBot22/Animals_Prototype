# Especificación de funcionalidad: Iniciar sesión

**Creado**: 2026-11-26  
**Feature**: M0-001 · **Módulo**: M0 · Plataforma (núcleo SaaS) · **Fase global**: 0  
**Caso de uso del diagrama**: «Iniciar sesión» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Usuario (cualquier rol)  
**Pantalla**: Inicio de sesión  

## Resumen

Emite la sesión única que aceptan los cinco módulos, entrega la clave pública para que cada módulo valide la sesión sin llamar a M0 y ofrece inicio de sesión único entre las apps de cada módulo.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El usuario inicia sesión y obtiene su sesión única (Prioridad: P1)

Como usuario de una clínica, quiero iniciar sesión con mi correo y contraseña, para usar las pantallas de los módulos con mis roles y sedes.

**Por qué esta prioridad**: Sin sesión ningún módulo responde: es la puerta de entrada de toda la plataforma.

**Prueba independiente**: Se puede iniciar sesión con un usuario sembrado y verificar que la sesión trae la clínica, los roles, las sedes y la zona horaria.

**Escenarios de aceptación**:

1. **Escenario**: Inicio de sesión exitoso
   - **Dado** un usuario activo de una clínica activa
   - **Cuando** envía su correo y su contraseña correctos
   - **Entonces** recibe una sesión de 60 minutos con sus roles, sus sedes y la zona horaria de su clínica

2. **Escenario**: Usuario inactivo
   - **Dado** un usuario desactivado por el administrador
   - **Cuando** inicia sesión con datos correctos
   - **Entonces** se rechaza con el aviso «El usuario está desactivado»

3. **Escenario**: Credenciales incorrectas
   - **Dado** un correo existente
   - **Cuando** envía una contraseña incorrecta
   - **Entonces** se rechaza con el aviso «Correo o contraseña incorrectos (no se dice cuál de los dos)», sin decir cuál dato falló, y suma un intento fallido

4. **Escenario**: Bloqueo temporal
   - **Dado** un usuario con 4 intentos fallidos seguidos
   - **Cuando** falla por quinta vez
   - **Entonces** queda bloqueado 15 minutos y cualquier intento en ese tiempo responde «Demasiados intentos fallidos; espere 15 minutos»

5. **Escenario**: Clínica suspendida
   - **Dado** un usuario de una clínica suspendida
   - **Cuando** inicia sesión con datos correctos
   - **Entonces** se rechaza con el aviso «La suscripción de la clínica está suspendida»

6. **Escenario**: Primer ingreso
   - **Dado** un usuario creado con contraseña temporal
   - **Cuando** inicia sesión
   - **Entonces** recibe la sesión con cambio de contraseña obligatorio y la app lo lleva a cambiarla antes de seguir

---

### Historia de usuario 2 - Los módulos validan la sesión sin llamar a M0 (Prioridad: P1)

Como módulo de la plataforma, quiero validar la sesión con la clave pública de M0, para no depender de que M0 responda en cada petición.

**Por qué esta prioridad**: Si cada petición consultara a M0, una caída de M0 tumbaría a todos los módulos.

**Prueba independiente**: Se puede emitir una sesión, validarla en otro módulo con la clave pública y comprobar que una vencida o firmada con otra clave se rechaza.

**Escenarios de aceptación**:

1. **Escenario**: Clave pública disponible
   - **Dado** M0 en funcionamiento
   - **Cuando** un módulo pide la clave pública para validar la sesión
   - **Entonces** recibe la clave pública vigente

2. **Escenario**: Sesión vencida
   - **Dada** una sesión ya vencida
   - **Cuando** llega a cualquier módulo
   - **Entonces** el módulo la rechaza y pide iniciar sesión de nuevo

3. **Escenario**: Cambio de clave
   - **Dada** una clave nueva en M0 que conserva la anterior
   - **Cuando** llega una sesión firmada con la anterior antes de vencer
   - **Entonces** se sigue aceptando hasta su vencimiento

---

### Historia de usuario 3 - Inicio de sesión único entre las apps (Prioridad: P2)

Como usuario, quiero pasar de la app de un módulo a la de otro sin volver a escribir mi contraseña, para atender sin interrupciones.

**Por qué esta prioridad**: El veterinario va de la sala de espera (M2) a la atención (M1) varias veces al día.

**Prueba independiente**: Se puede iniciar sesión una vez y abrir la app de otro módulo comprobando que la app reconoce su sesión sin pedir la clave.

**Escenarios de aceptación**:

1. **Escenario**: Paso a otra app
   - **Dado** un usuario con sesión de navegador vigente en M0
   - **Cuando** la app de M1 lo manda a M0 para autorizar el acceso
   - **Entonces** M0 lo devuelve con un código de un solo uso y la app lo cambia por su sesión

2. **Escenario**: URL de retorno no permitida
   - **Dada** una dirección de retorno que no está en la lista de apps permitidas
   - **Cuando** se pide autorizar
   - **Entonces** se rechaza con el aviso «La URL de retorno no está en la lista de apps permitidas»

3. **Escenario**: Código reutilizado
   - **Dado** un código ya canjeado
   - **Cuando** se intenta canjear otra vez
   - **Entonces** se rechaza con el aviso «El código no existe, venció o ya se usó»

---

### Historia de usuario 4 - El usuario cambia su contraseña (Prioridad: P2)

Como usuario, quiero cambiar mi contraseña, para reemplazar la temporal y mantener mi cuenta segura.

**Por qué esta prioridad**: Las cuentas nacen con contraseña temporal (M0-004).

**Prueba independiente**: Se puede cambiar la contraseña y comprobar que la anterior ya no sirve.

**Escenarios de aceptación**:

1. **Escenario**: Cambio exitoso
   - **Dado** un usuario autenticado
   - **Cuando** envía su contraseña actual y una nueva que cumple la política
   - **Entonces** la nueva queda vigente y ya no se le pide cambiarla

2. **Escenario**: Contraseña débil
   - **Dado** un usuario autenticado
   - **Cuando** envía una nueva de menos de 10 caracteres
   - **Entonces** se rechaza con el aviso «La contraseña debe tener al menos 10 caracteres, una letra y un número»

---

### Casos límite

- El correo se compara sin distinguir mayúsculas y sin espacios al inicio o al final.
- Un usuario desactivado mientras tiene una sesión vigente conserva el acceso hasta que esa sesión vence (60 min); la desactivación aplica al siguiente inicio de sesión.
- Un superadministrador no pertenece a ninguna clínica ni tiene sedes: su sesión solo sirve para administrar las clínicas suscritas.
- Cerrar sesión revoca la sesión de navegador; las sesiones ya entregadas a las apps vencen solas.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE autenticar con correo y contraseña y entregar una sesión de 60 minutos con la identidad del usuario, su clínica, sus roles, sus sedes, la zona horaria de la clínica y, si es veterinario, su tarjeta profesional.
- **FR-002**: El sistema DEBE rechazar credenciales incorrectas sin indicar si falló el correo o la contraseña, y bloquear 15 minutos tras 5 intentos fallidos seguidos.
- **FR-003**: El sistema DEBE rechazar el inicio de sesión de usuarios inactivos o de clínicas suspendidas.
- **FR-004**: El sistema DEBE ofrecer la clave pública vigente y la anterior para que los módulos validen la sesión sin consultar a la plataforma.
- **FR-005**: El sistema DEBE permitir el inicio de sesión único: con sesión de navegador vigente, entregar un código de un solo uso (60 s) a una app de la lista permitida y canjearlo por la sesión de esa app.
- **FR-006**: El sistema DEBE permitir al usuario cambiar su contraseña validando la actual y la política (10 caracteres, al menos una letra y un número).
- **FR-007**: El sistema DEBE permitir a las apps consultar los datos del usuario autenticado.
- **FR-008**: El sistema NO DEBE guardar contraseñas en texto plano ni escribirlas en logs.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Usuario**: Persona con correo, contraseña protegida, roles, sedes y estado.
- **Sesión de navegador**: Permite el inicio de sesión único durante 8 horas.
- **Código de autorización**: Puente de un solo uso entre M0 y la app de otro módulo.

### Reglas de negocio

- **BR-001**: Una misma sesión sirve en todos los módulos; ningún módulo emite sesiones propias.
- **BR-002**: La lista de apps permitidas para el retorno la define la plataforma por configuración.
- **BR-003**: Los cambios de roles o sedes se reflejan en la siguiente sesión.

## Requisitos no funcionales

- **NFR-001**: Seguridad: las contraseñas se guardan protegidas, su comparación no revela información y la sesión de navegador no es accesible desde las páginas ni viaja por conexiones no seguras.
- **NFR-002**: Rendimiento: el inicio de sesión se siente inmediato para el usuario.
- **NFR-003**: Disponibilidad: si M0 se cae, las sesiones vigentes siguen funcionando en los demás módulos.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las sesiones emitidas se valida correctamente en los cinco módulos con la clave publicada.
- **SC-002**: El 100% de los intentos con credenciales incorrectas se rechaza sin revelar cuál dato falló.
- **SC-003**: El quinto intento fallido seguido bloquea el usuario durante 15 minutos.
- **SC-004**: Un usuario pasa de la app de M2 a la de M1 sin escribir de nuevo su contraseña.
