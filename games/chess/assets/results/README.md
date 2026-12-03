# Carteles de resultado

- `victory.webp`: pantalla de victoria (ejército claro).
- `defeat.webp`: pantalla de derrota (ejército oscuro).

Son WebP con transparencia, de 1400 px de ancho. Se muestran en la pantalla
final del ajedrez local y en el estado de la partida online. En local, contra
la IA el cartel depende del jugador; en 1 vs 1 y en IA vs IA depende del color
ganador. En online depende de si gana o pierde el jugador de este dispositivo.
Las tablas no muestran cartel.

Para sustituirlos, guarda un PNG o WebP con transparencia en esta carpeta con
el mismo nombre (`victory.webp` o `defeat.webp`). No hace falta tocar el código.
