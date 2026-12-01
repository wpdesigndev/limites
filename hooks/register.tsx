// limites · panel que se abre solo al empezar cada sesión:
//   límites de 5 h y semanal con su hora de renovación, contexto, última petición,
//   lo que gasta cada agente y si la caché sigue caliente.
//   Si la terminal es estrecha al empezar, se abre con el primer mensaje que escribas.
//   /limites lo vuelve a abrir y lo escribe en el chat.
import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface, SessionRateLimit } from 'claude-code'
import type { Estado, Contexto, Paso, Ventana } from '../types'

const PANEL = 'limites-panel'
const TITULO = 'Límites'
const estado = atom({ plugin: 'limites', key: 'estado' } as const, { cinco: null, semana: null }, { shape: 'estado-1' })
const contexto = atom({ plugin: 'limites', key: 'contexto' } as const, { tokens: 0, ventana: 0, pct: 0 }, { shape: 'contexto-1' })
const pasos = atom({ plugin: 'limites', key: 'pasos' } as const, [], { shape: 'pasos-1' })
// la persona cerró el panel a mano en esta sesión: no se vuelve a abrir solo
const cerrado = atom({ plugin: 'limites', key: 'cerrado' } as const, false, { shape: 'cerrado-1' })
const tipos: Record<string, string> = {}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const dos = (n: number) => (n < 10 ? '0' : '') + n

// número con punto de miles y coma decimal
function num(n: number, d = 0): string {
  const [ent, dec] = Math.abs(n).toFixed(d).split('.')
  return (n < 0 ? '-' : '') + (ent ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (dec ? ',' + dec : '')
}
const k = (n: number) => (n >= 999500 ? num(n / 1e6, 1) + ' M' : n >= 1000 ? num(Math.round(n / 1000)) + ' mil' : num(n))
const pct = (x: number) => num(Math.round(x)) + ' %'
const plural = (n: number, uno: string, varios: string) => num(n) + ' ' + (n === 1 ? uno : varios)
export const corto = (m: string) =>
  (m || '?').replace(/^claude-/, '').replace(/-(\d+)-(\d+).*$/, ' $1.$2').replace(/^(\w)/, c => c.toUpperCase())

// «hoy a las 15:30 (en 2 h 10 min)» o «lun 8 a las 09:00 (en 6 d 3 h)»
export function cuando(iso: string | null, ahora: number): string | null {
  const t = iso ? Date.parse(iso) : NaN
  if (isNaN(t)) return null
  const d = new Date(t)
  const hora = dos(d.getHours()) + ':' + dos(d.getMinutes())
  const falta = Math.max(0, t - ahora)
  const h = Math.floor(falta / 3600000)
  const m = Math.floor((falta % 3600000) / 60000)
  const rel = h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : h ? `${h} h ${m} min` : `${m} min`
  const hoy = new Date(ahora).toDateString() === d.toDateString()
  return (hoy ? 'hoy a las ' : `${DIAS[d.getDay()]} ${d.getDate()} a las `) + hora + ` (en ${rel})`
}

// la caché dura 1 h con suscripción dentro del plan; 5 min sin límites (API) o pagando créditos
export function ttlMin(e: Estado): number {
  if (!e.cinco && !e.semana) return 5
  if ((e.cinco?.pct ?? 0) >= 100 || (e.semana?.pct ?? 0) >= 100) return 5
  return 60
}

const ventana = (rs: readonly SessionRateLimit[], kind: string): Ventana | null => {
  const r = rs.find(x => x.kind === kind)
  return r ? { pct: r.percentUsed, reset: r.resetsAt ?? null } : null
}

// cuando un límite llega al 100 %, la hora en que vuelve a haber uso (la más tardía de los agotados)
export function horaAviso(e: Estado, ahora: number): number | null {
  const ts = [e.cinco, e.semana]
    .filter((v): v is Ventana => !!v && v.pct >= 100 && !!v.reset)
    .map(v => Date.parse(v.reset as string))
    .filter(t => !isNaN(t) && t > ahora)
  return ts.length ? Math.max(...ts) : null
}

// aviso por Telegram: programa la tarea en la nube (RemoteTrigger) para 2 min después de la renovación.
// El id de la tarea se lee de ~/.claude/limites-aviso.json ({ "tarea": "trig_..." }); sin ese archivo no hace nada.
// no adelantar un aviso ya programado para más tarde (p. ej. pedido a mano para la semana)
export function moverAviso(armado: string | undefined, nuevo: string, ahora: number): boolean {
  if (armado === nuevo) return false
  const a = armado ? Date.parse(armado) : NaN
  return isNaN(a) || a <= ahora || Date.parse(nuevo) > a
}

async function casa($: EngineInterface) {
  return (await $.env.get('USERPROFILE')) || (await $.env.get('HOME')) || ''
}

// programa la tarea en la nube para t + 2 min; devuelve el texto para la persona
async function programar($: EngineInterface, t: number, forzar: boolean): Promise<string | null> {
  const cuandoISO = new Date(t + 120000).toISOString().replace(/\.\d{3}Z$/, 'Z')
  const armado = (await $.store.get('aviso-armado')) as string | undefined
  if (!forzar && !moverAviso(armado, cuandoISO, await $.clock.now())) return null
  const c = await casa($)
  let tarea = ''
  try {
    tarea = (JSON.parse(await $.fs.read(`${c}/.claude/limites-aviso.json`)) as { tarea?: string }).tarea ?? ''
  } catch {
    // sin archivo
  }
  if (!tarea) return forzar ? 'Límites: falta ~/.claude/limites-aviso.json con el id de la tarea' : null
  const r = await $.tool.call({ tool: 'RemoteTrigger', action: 'update', trigger_id: tarea, body: { run_once_at: cuandoISO, enabled: true } })
  if (r.deny || r.isError) return 'Límites: no se pudo programar el aviso por Telegram'
  await $.store.set('aviso-armado', cuandoISO)
  return `Límites: aviso por Telegram ${cuando(cuandoISO, await $.clock.now())?.replace(/ \(en .*\)$/, '')}`
}

async function avisar($: EngineInterface, e: Estado) {
  try {
    const t = horaAviso(e, await $.clock.now())
    if (t === null) return
    const msg = await programar($, t, false)
    if (msg) await $.ui.toast(msg)
  } catch {
    // sin la herramienta: nada que hacer
  }
}

// estado para que Claude lo lea si se le pide el aviso en el chat
async function guardarEstado($: EngineInterface, e: Estado) {
  try {
    const c = await casa($)
    if (c) await $.fs.write(`${c}/.claude/limites-estado.json`, JSON.stringify(e))
  } catch {
    // no se pudo escribir: no importa
  }
}

async function leer($: EngineInterface, rs?: readonly SessionRateLimit[]) {
  try {
    const u = await $.session.usage()
    const lista = rs ?? u.rateLimits
    if (lista.length) {
      await update($, estado, () => ({ cinco: ventana(lista, 'five_hour'), semana: ventana(lista, 'seven_day') }))
      const e = await read($, estado)
      void guardarEstado($, e)
      void avisar($, e)
    }
    await update($, contexto, c => ({
      tokens: u.context.tokens ?? c.tokens,
      ventana: u.context.window ?? c.ventana,
      pct: u.context.percent ?? c.pct,
    }))
  } catch {
    // sin datos de uso en este entorno
  }
}

export function lineas(e: Estado, c: Contexto, ps: readonly Paso[], ahora: number): string[] {
  const out: string[] = []
  // línea en blanco entre secciones para leerlo bien
  const sec = () => { if (out.length) out.push('') }
  const una = (nombre: string, v: Ventana | null) => {
    if (!v) return
    sec()
    out.push(`${nombre}: ${pct(v.pct)} usado`)
    const cu = cuando(v.reset, ahora)
    out.push(cu ? `  se renueva ${cu}` : '  hora de renovación: sin dato')
  }
  una('Límite de 5 h', e.cinco)
  una('Límite semanal', e.semana)

  if (c.ventana && ps.length) sec(), out.push(`Contexto: ${k(c.tokens)} de ${k(c.ventana)} tokens (${pct(c.pct)})`)
  const ult = [...ps].reverse().find(p => p.agente === 'principal')
  if (ult) sec(), out.push(`Última petición: ${corto(ult.modelo)} · ${k(ult.entrada)} de entrada · ${pct(ult.cache)} desde la caché`)

  const grupos: Record<string, { tipo: string; modelo: string; n: number; ent: number; sal: number }> = {}
  for (const p of ps) {
    const g = (grupos[p.agente] ??= { tipo: p.tipo, modelo: p.modelo, n: 0, ent: 0, sal: 0 })
    g.n++
    g.ent += p.entrada
    g.sal += p.salida
    g.modelo = p.modelo
  }
  const filas = Object.entries(grupos).sort(([a], [b]) => (a === 'principal' ? -1 : b === 'principal' ? 1 : 0))
  if (filas.length) {
    sec()
    out.push('Por agente (esta sesión):')
    for (const [id, g] of filas)
      out.push(
        `  ${id === 'principal' ? 'Principal' : g.tipo + ' ' + id.slice(0, 5)} · ${corto(g.modelo)} · ` +
          `${plural(g.n, 'petición', 'peticiones')} · ${k(g.ent)} de entrada · ${k(g.sal)} de salida`,
      )
  }
  if (ult) {
    const min = Math.floor((ahora - ult.t) / 60000)
    const ttl = ttlMin(e)
    sec()
    out.push(`Caché: ${min < ttl ? 'caliente' : 'fría'} (última actividad hace ${plural(min, 'minuto', 'minutos')}; dura ${ttl} min)`)
  }
  if (!out.length) out.push('Aún no hay datos: salen tras la primera respuesta de Claude.')
  return out
}

// una línea: «Límites · 5 h: 63 % (se renueva hoy a las 18:50) · Semana: 10 % (se renueva jue 3 a las 12:00)»
export function franja(e: Estado, ahora: number): string | null {
  const p = (nombre: string, v: Ventana | null) => {
    if (!v) return null
    const cu = cuando(v.reset, ahora)?.replace(/ \(en .*\)$/, '')
    return `${nombre}: ${pct(v.pct)}` + (cu ? ` (se renueva ${cu})` : '')
  }
  const partes = [p('5 h', e.cinco), p('Semana', e.semana)].filter(Boolean)
  return partes.length ? 'Límites · ' + partes.join(' · ') : null
}

async function abrir($: EngineInterface) {
  try {
    if (await read($, cerrado)) return
    const ya = (await $.ui.panes()).find(p => p.id === PANEL)
    if (ya?.isPlaced) return
    await $.ui.open({ id: PANEL, title: TITULO })
  } catch {
    // sin superficie que dibuje paneles
  }
}

async function texto($: EngineInterface) {
  return lineas(await read($, estado), await read($, contexto), await read($, pasos), await $.clock.now())
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command
      .register({ name: 'limites', description: 'Límites y su renovación. «/limites semana» o «/limites 5h»: aviso por Telegram cuando se renueve' })
      .catch(() => undefined)
    void abrir($)
    void leer($)
    return next(e)
  })

  // con la terminal estrecha el panel no se dibuja al empezar: el primer mensaje que escribes lo abre a cualquier ancho
  on('prompt.submit', async ($, e, next) => {
    if (!e.isMeta && !e.turnId) await abrir($)
    return next(e)
  }).catch(($, e, next) => next(e))

  // cerrado a mano: respetarlo hasta la próxima sesión
  on('ui.close', { id: PANEL }, async ($, e, next) => {
    if (e.origin.kind === 'person') await update($, cerrado, () => true)
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) await leer($, e.rateLimits)
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    if ('agentId' in r && r.agentId) tipos[r.agentId] = e.subagentType
    return r
  }).catch(($, e, next) => next(e))

  // apunta cada petición al modelo
  on('turn.step', async function* ($, e, next) {
    const r = yield* next(e)
    const u = r.usage
    if (u) {
      const leido = u.cache_read_input_tokens ?? 0
      const entrada = (u.input_tokens ?? 0) + leido + (u.cache_creation_input_tokens ?? 0)
      const p: Paso = {
        t: await $.clock.now(),
        agente: e.agentId ?? 'principal',
        tipo: e.agentId ? tipos[e.agentId] ?? 'subagente' : 'principal',
        modelo: String(u.model ?? e.model),
        entrada,
        cache: entrada ? Math.round((100 * leido) / entrada) : 0,
        salida: u.output_tokens ?? 0,
      }
      await update($, pasos, l => [...l, p].slice(-300))
      if (!e.agentId) await leer($)
    }
    return r
  })

  on('command.run', { command: 'limites' }, async ($, e) => {
    // «/limites semana» o «/limites 5h»: aviso por Telegram cuando se renueve esa ventana, aunque no esté al 100 %
    const pide = e.args.trim().toLowerCase()
    if (pide) {
      await leer($)
      const s = await read($, estado)
      const v = /^sem/.test(pide) ? s.semana : /^5/.test(pide) ? s.cinco : undefined
      if (v === undefined) return { text: 'Usa /limites semana o /limites 5h' }
      const t = v?.reset ? Date.parse(v.reset) : NaN
      if (isNaN(t)) return { text: 'Límites: aún no hay hora de renovación (sale tras la primera respuesta de Claude)' }
      return { text: (await programar($, t, true)) ?? 'Límites: ya estaba programado' }
    }
    await update($, cerrado, () => false)
    await leer($)
    await abrir($)
    return { text: (await texto($)).join('\n') }
  })

  // franja sobre el prompt, a cualquier ancho, mientras el panel no se ve
  // (terminal estrecha al empezar, o cerrado a mano)
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    if ((await $.ui.panes()).find(p => p.id === PANEL)?.isPlaced) return next(e)
    const t = franja(await read($, estado), await $.clock.now())
    if (!t) return next(e)
    const { Text } = $.ui.resolve(e)
    return <Text dimColor>{t}</Text>
  })

  on('ui.render', { component: 'Pane', requestId: PANEL }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const ls = await texto($)
    return (
      <Box flexDirection="column">
        {ls.map(l => (
          <Text dimColor={l.startsWith('  se renueva') || l.startsWith('  hora')}>{l || ' '}</Text>
        ))}
      </Box>
    )
  })
}
