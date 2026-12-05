# Bitfocus Companion

## Presentación

[Bitfocus Companion](https://bitfocus.io/companion) es el software libre que controla los Stream Deck y otras superficies de botones (X-keys, Loupedeck, sus propios botones web). Con esta integración, su Stream Deck se convierte en un panel de control para la casa: una tecla pulsada lanza una escena de Gladys, una pulsación larga otra, y Gladys puede mostrar una temperatura o un estado en una tecla, o atenuar el Stream Deck de noche.

Todo se queda en su red local: Gladys se comunica con Companion por su protocolo Satellite (puerto 16622) y su API HTTP (puerto 8000). Sin cuenta, sin nube.

## Requisitos

- Gladys Assistant 5.3.0 o posterior.
- Bitfocus Companion 4.1 o posterior, en un ordenador o una Raspberry Pi de la misma red (5.1 o posterior para ver las superficies).
- En Companion, **Settings → Protocols → Satellite → Enable Button Subscriptions API** activado. Está desactivado por defecto: sin él, pulsar botones desde Gladys y las variables funcionan, pero ninguna pulsación llega a Gladys.

## Configuración

| Campo                      | Significado                                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Dirección de Companion     | IP o nombre del ordenador que ejecuta Companion. Vacío: Gladys lo busca en la red.                          |
| Buscar Companion en la red | Búsqueda mDNS cuando la dirección está vacía (activada por defecto).                                        |
| Puerto de la interfaz web  | 8000, salvo si lo cambió en Companion.                                                                      |
| Puerto Satellite           | 16622 (fijo en Companion).                                                                                  |
| Botones que seguir         | `página/fila/columna`, como en Companion, separados por comas. `1/0/0-7` es la primera fila de la página 1. |
| Pulsación larga desde (ms) | Una pulsación mantenida al menos este tiempo es larga (600 ms por defecto).                                 |
| Clave de la API REST       | Opcional. Companion 5.1+: Settings → Protocols → REST API, añada una clave con el alcance «write».          |
| Idioma de los textos       | Nombres de los dispositivos y textos de las escenas. Automático sigue el idioma de su panel.                |

Pulse luego **Probar la conexión**: comprueba las dos API, dice cuántos botones han respondido y lista las superficies.

## Uso

### Dispositivos

Abra la **búsqueda**: cada botón seguido es un dispositivo con el nombre de su texto (por ejemplo «Buenas noches (1/0/4)»), cada superficie (con la clave REST) un dispositivo más.

- **Pulsar**: un botón del panel que pulsa la tecla en Companion.
- **Pulsación**: lo que hizo en la tecla: 39 al pulsarla, 1 para una pulsación corta, 6 para una larga (los valores de los botones de Gladys).
- **Texto**: el texto dibujado en la tecla, como mucho cada 10 segundos.
- **Brillo** y **Página mostrada** de una superficie: atenuarla desde una escena, ver qué página muestra.

Las pulsaciones que hace la propia Gladys nunca le vuelven: una escena puede reaccionar a una tecla y pulsar otra sin bucle.

### Widget del panel

**Página Companion** dibuja los botones de una página como Companion, en directo, con el estado de la conexión y hasta cuatro botones para pulsar. Ajustes: la página y los cuatro botones.

![Ilustración generada del widget Página Companion, no es una captura de pantalla](https://raw.githubusercontent.com/William-De71/gladys-bitfocus-companion/main/docs/assets/widgets.es.png)

### Escenas

Disparadores: **botón pulsado** (al instante), **pulsación corta o larga** (al soltar, con su duración), **conexión perdida o recuperada**. Cada uno puede limitarse a un botón.

Acciones: **pulsar un botón** (cualquiera, seguido o no; pulsar, mantener o soltar), **definir una variable**, **leer una variable**, **cambiar un botón** (texto y colores).

Ejemplos:

- Al pulsar «Buenas noches» → apagar las luces, cerrar las persianas, armar la alarma.
- Cuando cambia la temperatura del salón → definir la variable `salon` con el valor; en Companion, escriba `$(custom:salon)` en el texto de una tecla. Cree antes la variable en Companion (Variables → Custom variables).
- A las 22:00 → poner el brillo del Stream Deck al 10 %.

Para cambiar un botón con **cambiar un botón**, Companion 5 pide **Allow API to modify style** en las opciones de ese botón; una variable mostrada en su texto no pide nada.

### Transporte

Solo local. Gladys hace la búsqueda mDNS (`_comp-sat-tcp._tcp`); la integración abre una conexión con Companion y la mantiene.

## Solución de problemas

- **«no puede informar de los botones»**: active Settings → Protocols → Satellite → Enable Button Subscriptions API en Companion; la integración se vuelve a conectar sola.
- **Ningún dispositivo para un botón**: revise «Botones que seguir» (`página/fila/columna`, la página desde 1, la fila y la columna desde 0); «Probar la conexión» lista lo que no entendió.
- **«No custom variable»**: créela antes en Companion (Variables → Custom variables).
- **«cambiar un botón» no hace nada**: active «Allow API to modify style» en las opciones del botón.
- **Superficies**: «token de API rechazado» significa una clave sin el alcance «write»; «API REST desactivada» significa que Settings → Protocols → REST API está desactivado (Companion 5.1+).
- Informe de los problemas en [GitHub](https://github.com/William-De71/gladys-bitfocus-companion/issues) con sus versiones de Gladys, de la integración y de Companion, y el resultado de «Probar la conexión».
