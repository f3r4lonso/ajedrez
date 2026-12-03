# Ajedrez

Minijuego de ajedrez independiente. Incluye modos locales, IA con Stockfish,
partidas privadas por enlace, chat, cuatro estilos de piezas y cuatro estilos
de tablero.

## Ejecutarlo

Requiere Node.js 24 o posterior.

```sh
npm ci
npm test
npm start
```

Abre <http://localhost:8080/>. Para invitar a un rival, abre **1 vs 1 por
enlace**, crea una sala y comparte el enlace. Para probar en un solo equipo,
usa dos perfiles de navegador o una ventana privada para el segundo jugador.

## Alojamiento

El cliente y la API se sirven desde el mismo origen. Define `PORT` si el
proveedor lo requiere y usa `CHESS_DB` para dirigir SQLite a un volumen
persistente (por defecto, `server/data/chess.sqlite`). `HOST` admite cambiar
la dirección de escucha (por defecto, `0.0.0.0`). Despliega en una sola
instancia y con HTTPS. No uses `localhost` en un enlace de invitación que
compartas con otro dispositivo.

Las credenciales de asiento quedan en el navegador; el enlace permite
ocupar el asiento libre, pero no contiene esas credenciales.

## Motor de IA

Los archivos de Stockfish.js en `games/vendor/stockfish/` conservan su
licencia GPLv3. El proyecto y código fuente de Stockfish.js están en
<https://github.com/nmrugg/stockfish.js>; para los binarios de esta copia
consulta [el código correspondiente a la publicación 19.0.0](https://github.com/nmrugg/stockfish.js/tree/54fde71d90c7c403964f6cacef48f7bbec495df1).
