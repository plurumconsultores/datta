// app/api/accionlab/route.ts  — Sala digital de los laboratorios AcciónLab EXCO (Banconal, dic-2026)
// Mismo esquema de app/api/quantum/route.ts. IMPORTANTE: el import de createClient debe quedar IGUAL al de app/api/radar/route.ts
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

const SECCIONES = ['espera', 'expectativa', 'votacion', 'grupos', 'raiz', 'circulos', 'nudges', 'escalar', 'contrato', 'fin', 'cerrada']
const SALA = /^[a-z0-9]{6,12}$/

// GET ?sala=<token> → respuestas de esa sala + su control · GET sin sala → control de todas las salas
export async function GET(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sin sesión' }, { status: 401 })
  const sala = new URL(req.url).searchParams.get('sala') || ''
  if (!sala) {
    const { data, error } = await supabase.from('accionlab_control').select('sala, lab, nombre, actual, sombras, actualizado').order('lab')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ salas: data ?? [] })
  }
  if (!SALA.test(sala)) return NextResponse.json({ error: 'Sala inválida' }, { status: 400 })
  const [r, c] = await Promise.all([
    supabase.from('accionlab_respuestas')
      .select('id, creado_en, pid, tipo, grupo, nombre, datos')
      .eq('sala', sala).order('creado_en', { ascending: true }).limit(5000),
    supabase.from('accionlab_control').select('sala, lab, nombre, actual, sombras, actualizado').eq('sala', sala).single(),
  ])
  if (r.error) return NextResponse.json({ error: r.error.message }, { status: 500 })
  return NextResponse.json({ respuestas: r.data ?? [], control: c.data ?? { sala, actual: 'espera', sombras: null } })
}

// POST { sala, control: { actual, sombras? } } habilita una sección · POST { sala, limpiar: true } borra las respuestas de la sala (ensayos)
export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sin sesión' }, { status: 401 })
  // Solo el equipo de Plurum (admin o analista) maneja las salas; los usuarios del cliente solo miran
  const [{ data: esAdmin }, { data: esEquipo }] = await Promise.all([supabase.rpc('es_admin'), supabase.rpc('es_equipo')])
  if (esAdmin !== true && esEquipo !== true) return NextResponse.json({ error: 'Solo el equipo facilitador puede cambiar la sala' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const sala = String(body?.sala || '')
  if (!SALA.test(sala)) return NextResponse.json({ error: 'Sala inválida' }, { status: 400 })
  if (body?.limpiar === true) {
    const { error } = await supabase.from('accionlab_respuestas').delete().eq('sala', sala)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    await supabase.from('accionlab_control').update({ actual: 'espera', sombras: null, actualizado: new Date().toISOString() }).eq('sala', sala)
    return NextResponse.json({ ok: true })
  }
  if (body?.control) {
    const cambio: Record<string, unknown> = { actualizado: new Date().toISOString() }
    if (body.control.actual !== undefined) {
      const actual = String(body.control.actual)
      if (!SECCIONES.includes(actual)) return NextResponse.json({ error: 'Sección inválida' }, { status: 400 })
      cambio.actual = actual
    }
    if (body.control.sombras !== undefined) {
      const s = body.control.sombras
      if (s === null) cambio.sombras = null
      else if (Array.isArray(s) && s.length === 3 && s.every((n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 5) && new Set(s).size === 3) cambio.sombras = s
      else return NextResponse.json({ error: 'Sombras inválidas' }, { status: 400 })
    }
    const { error } = await supabase.from('accionlab_control').update(cambio).eq('sala', sala)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }
  return NextResponse.json({ error: 'Nada que hacer' }, { status: 400 })
}
