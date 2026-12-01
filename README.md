# limites

Mod para Claude Code: muestra cuánto llevas gastado de tus límites de 5 h y semanal y **a qué hora se renuevan**, sin escribir nada. Además: contexto usado, última petición, consumo por agente y si la caché sigue caliente.

- Panel que se abre solo al empezar la sesión (si la terminal es estrecha, sale con tu primer mensaje).
- Franja encima del cuadro de escribir con los dos límites, visible a cualquier ancho.
- `/limites` lo vuelve a abrir y lo escribe en el chat.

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

---

**English:** Claude Code mod that shows your 5-hour and weekly usage limits and when each one resets, plus context, last request, per-agent usage and cache status. Install with `/plugin install limites --marketplace wpdesigndev/limites`.
