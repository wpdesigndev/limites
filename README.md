# limites

Mod para Claude Code: muestra cuánto llevas gastado de tus límites de 5 h y semanal y **a qué hora se renuevan**, sin escribir nada. Además: contexto usado, última petición, consumo por agente y si la caché sigue caliente.

- Panel que se abre solo al empezar la sesión (si la terminal es estrecha, sale con tu primer mensaje).
- Franja encima del cuadro de escribir con los dos límites, visible a cualquier ancho.
- `/limites` lo vuelve a abrir y lo escribe en el chat.
- Opcional: aviso por Telegram cuando se renueva el límite (ver abajo).

## Instalar

En Claude Code, escribe:

```
/plugin install limites --marketplace wpdesigndev/limites
```

Responde `y` para añadir el marketplace y pulsa Enter para elegir el alcance. Listo.

Desde una terminal normal:

```
claude plugin install limites --marketplace wpdesigndev/limites
```

En la app de escritorio: botón **+** junto al cuadro de escribir → **Plugins** → **Add marketplace** con `wpdesigndev/limites` → **Add plugin**.

## Aviso por Telegram (opcional)

Si llegas al 100 % de un límite, el mod programa una tarea en la nube de Claude Code para 2 minutos después de la renovación. Esa tarea es la que te manda el mensaje, aunque tengas el PC apagado. Sin esto, el mod funciona igual, solo que sin aviso.

Para activarlo:

1. Crea un bot de Telegram con @BotFather y apunta su token y tu chat id.
2. En Claude Code, pide a Claude: «crea una tarea en la nube de una sola vez, desactivada, que mande por Telegram “Ya se renovó tu límite de Claude” con curl a api.telegram.org» (con tu token y chat id). En el entorno de la nube, permite `api.telegram.org`. Apunta el id de la tarea (`trig_...`).
3. Guarda ese id en `~/.claude/limites-aviso.json`:
   ```json
   { "tarea": "trig_..." }
   ```
4. Permite la herramienta: `/permissions` → regla de permitir `RemoteTrigger` → ajustes de usuario.
5. Abre una sesión nueva. Al llegar al límite verás «Límites: aviso por Telegram hoy a las HH:MM».

También puedes pedirlo antes de llegar al límite: `/limites semana` (aviso cuando se renueve la semana) o `/limites 5h` (cuando se renueve el de 5 h). Un aviso pedido para más tarde no se adelanta aunque luego se agote el de 5 h.

---

**English:** Claude Code mod that shows your 5-hour and weekly usage limits and when each one resets, plus context, last request, per-agent usage and cache status. Optional: a Telegram message when a limit resets (needs your own bot, a one-off Claude Code cloud task and `~/.claude/limites-aviso.json` with its id). Install with `/plugin install limites --marketplace wpdesigndev/limites`.
