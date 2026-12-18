# Arte de tableros

Cada estilo es un WebP de 1024 × 1024 px que contiene exactamente las 64
casillas (8 × 8), sin marco ni coordenadas. La imagen se estira al tablero
completo del juego, así que las casillas deben ocupar todo el lienzo a partes
iguales.

- `dungeon/`: piedra desgastada (predeterminado).
- `crypt/`: marfil y pizarra.
- `frost/`: hielo.
- `magma/`: roca con grietas de lava.
- `clasico/`: madera tallada.
- `elfos/`: piedra élfica con musgo y hiedra.
- `orcos/`: fortaleza de piedra y hierro.
- `infierno/`: roca volcánica con lava.

Los tableros oscuros llevan las sombras levantadas para que las piezas se
distingan mejor; el estilo élfico ya era claro y se conserva tal cual.

El estilo Verde usa los colores de la cuadrícula sin imagen.
Para añadir un mapa ilustrado, crea `assets/boards/<nombre>/board.webp` y
añádelo a la lista de `board-art.js` y al selector de `index.html`.
