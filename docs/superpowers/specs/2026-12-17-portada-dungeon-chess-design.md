# Portada Dungeon Chess (diseño breve)

## Intención
Rediseñar solo la portada y el menú inicial (`#chess-cover`) con la ilustración
*Dungeon Chess*. La pantalla de partida, el reloj, el chat y la sala online no cambian.

## Objetivos / no objetivos
- Objetivo: portada con fondo ilustrado, panel de menú legible, estilo pixel art oscuro.
- No objetivo: tocar tablero, reloj, chat, sala online, JS ni IDs. Sin música.
- Antiobjetivo: que la partida cambie de aspecto o que baje la accesibilidad.

## Restricciones
- Estilos aislados en `games/chess/cover.css`; `online.css` no se modifica.
- Tipografía Press Start 2P servida localmente (sin Google Fonts), solo botones y etiquetas.
- Se mantienen foco visible, contraste y textos actuales.

## Enfoques
Una sola forma sensata: CSS nuevo acotado a la portada. Modificar `online.css`
arriesgaba afectar a la pantalla de partida, que comparte esos estilos.

## Diseño (decisiones del asistente salvo aprobación indicada)
- Imagen en `games/chess/assets/cover/dungeon-chess.jpg` (sin recomprimir), fondo
  a pantalla completa con `cover`; solo mientras la portada está visible.
- `<h1>` solo para lectores de pantalla; `<title>` pasa a "Dungeon Chess".
- Panel centrado ~520 px, piedra oscura semitransparente, borde pixel art; botones
  de modo arriba, selectores debajo, "Empezar partida" en naranja antorcha.
- Móvil: panel a ancho completo, fondo centrado en el tablero.
- Aprobado por el usuario en conversación (2026-12-17).
