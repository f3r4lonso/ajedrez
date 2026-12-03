# Plan de implementación: tablero único y reloj

> Ejecutar por tareas con subagentes; revisar y probar antes de publicar.

**Objetivo:** una sola pantalla para los tres modos, basada en la copia que sirve en el puerto 8090.

**Arquitectura:** una cuadrícula DOM común y adaptadores local/Stockfish y online. Node 24, chess.js y SQLite siguen siendo la autoridad de las partidas online.

## Alcance y comprobaciones

1. **Base:** guardar en Git los cambios preexistentes del puerto 8090 en un commit separado. Aislar el desarrollo en una rama de esa misma copia. Verificar que la copia antigua no contiene trabajo propio antes de retirarla. Publicar en GitLab solo con acceso verificado.
2. **Servidor:** añadir reloj Fischer opcional (`3+2`, `5+0`, `10+5`, o sin reloj). `room.clock` será `null` o `{ preset, whiteMs, blackMs, activeColor, asOfMs }`. Añadir jugadas legales `{ from, to, promotion?, castle? }` solo para el asiento de turno. Inyectar `now()` para verificar límite exacto, incremento único y recuperación de SQLite tras reinicio. Las salas antiguas seguirán sin reloj. Cualquier simplificación de mate imposible se documentará y se distinguirá de una regla FIDE completa.
3. **Tablero y controles:** conservar el tablero del online de la versión 8090, ampliarlo en escritorio y ocupar el ancho útil en móvil. Clásico pixel art por defecto; conservar los estilos nuevos ya disponibles. Quitar el render anterior y el selector de tablero. Local espera «Empezar partida» incluso en IA vs IA. Online empieza al ocupar ambos asientos. Conservar URL de invitaciones, audio de juego, arte de resultados, IA y chat. Coronación con cuatro sprites cuando sea legal; `!` rojo sobre las piezas del enroque legal.
4. **Reloj visible y audio:** sincronizar por versión y marca del servidor, estimar el tiempo entre respuestas y silenciar el tic cuando lo elija el jugador. Tic solo en los últimos diez segundos del turno propio. El cliente no adjudica el resultado.
5. **Verificación:** pruebas de servidor y de dos navegadores, móvil vertical/apaisado, juego local e IA, invitaciones anteriores, promoción, enroque, reconexión y partida sin reloj. Subir los cambios verificados a GitLab cuando esté autenticado, sin publicar otros archivos del portal.
