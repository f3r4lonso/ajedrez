# Portada de ajedrez: plan de implementación

**Diseño aprobado:** la portada concentra modos, aspecto, nivel, color, ritmo y enlace. Dos entradas principales anuncian IA y amigo; los modos locales secundarios siguen disponibles. Al comenzar se muestra únicamente la vista de juego con tablero, turno, reloj, rendición y chat online, más el resultado al terminar.

**Enfoque:** reutilizar el HTML y los controladores de la pantalla unificada, alternando dos vistas. Una segunda página de partida duplicaría controles y cambiaría los enlaces existentes.

- [x] Probar que la portada muestra las dos entradas y que la partida oculta toda configuración.
- [x] Separar portada y partida en `index.html`; `index.js` controla la transición y las entradas.
- [x] Hacer que `mountLocal` entre al pulsar Empezar y que `mountOnline` entre cuando ya están ocupados ambos asientos. Mantener la recuperación por enlace y la salida tras el resultado.
- [x] Adaptar pruebas a las nuevas transiciones; verificar el ciclo de una partida local, contra IA y dos navegadores online.
