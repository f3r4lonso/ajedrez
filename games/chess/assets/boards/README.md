# Arte de tableros

Cada estilo es un WebP de 1024 × 1024 px que contiene exactamente las 64
casillas (8 × 8), sin marco ni coordenadas. La imagen se estira al tablero
completo del juego, así que las casillas deben ocupar todo el lienzo a partes
iguales.

- `clasico/`: madera tallada.
- `elfos/`: piedra élfica con musgo y hiedra.
- `orcos/`: fortaleza de piedra y hierro.
- `infierno/`: roca volcánica con lava.

Los tableros oscuros llevan las sombras levantadas para que las piezas se
distingan mejor; el estilo élfico ya era claro y se conserva tal cual.

Los nombres coinciden con los del selector «Estilo de tablero». Para añadir un
estilo nuevo, crea `assets/boards/<nombre>/board.webp` y añádelo a la lista de
`board-art.js` y a los selectores de `index.html` y `online.html`.
