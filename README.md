# Ajedrez

Minijuego de ajedrez independiente. Incluye modos locales, IA con Stockfish,
partidas privadas por enlace, chat y cuatro estilos de piezas. El tablero
compartido es verde por defecto y ofrece cuatro mapas ilustrados opcionales.
Clásico pixel art es el estilo inicial de las piezas.

## Ejecutarlo

Requiere Node.js 24 o posterior.

```sh
npm ci
npm test
npm start
```

Abre <http://localhost:8080/>. Para jugar en el mismo dispositivo o contra la
IA, configura el modo y pulsa **Empezar partida**.

Para invitar a un rival, elige **1 vs 1 por enlace**, selecciona el ritmo,
crea una sala y comparte el enlace. La partida empieza al unirse el rival.
Puedes elegir **Sin reloj**, **3+2**, **5+0** o **10+5** (minutos por jugador
y segundos añadidos por jugada legal). El reloj sigue corriendo al
desconectarse. El tic de los últimos diez segundos del turno propio se
puede silenciar. La adjudicación por tiempo contempla casos básicos de
tablas por mate imposible; no evalúa todas las posiciones según FIDE.

Para probar el modo online en un solo equipo, usa dos perfiles de
navegador o una ventana privada para el segundo jugador.

## Pruebas de navegador

```sh
npx playwright install chromium
npm run test:e2e
```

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
