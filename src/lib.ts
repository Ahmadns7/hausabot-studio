// HausaBot Studio — core rule engine, validation, templates & code generation.
// Original code by Ahmad Nasir Sadiq / MercuReal Tech Solutions. MIT.
// No network calls, no unofficial WhatsApp automation: manual wa.me links only.

export type Lang = 'en' | 'ha'
export type NodeType = 'welcome' | 'menu' | 'faq' | 'catalog' | 'order' | 'payment' | 'handoff' | 'message'
export interface FlowOption { id: string; labelEn: string; labelHa: string; targetId: string }
export interface FlowNode {
  id: string; type: NodeType; titleEn: string; titleHa: string
  bodyEn: string; bodyHa: string; keywords: string[]; options: FlowOption[]
}
export interface Faq { id: string; keywords: string[]; qEn: string; qHa: string; aEn: string; aHa: string }
export interface CatalogItem { id: string; nameEn: string; nameHa: string; price: number; descEn: string; descHa: string }
export interface BotProfile {
  name: string; business: string; channel: 'whatsapp' | 'telegram' | 'both'
  lang: 'en' | 'ha' | 'both'; phone: string; telegram: string; hoursEn: string; hoursHa: string
}
export interface SavedTest { id: string; name: string; createdAt: string; messages: { from: 'user' | 'bot'; text: string }[] }
export interface StudioData {
  version: 1; sample: boolean; bot: BotProfile; nodes: FlowNode[]; faqs: Faq[]
  catalog: CatalogItem[]; tests: SavedTest[]; checklist: Record<string, boolean>
}
export interface Session {
  nodeId: string | null; lang: Lang
  order: { itemId?: string; qty?: number; name?: string; address?: string; step?: 'qty' | 'name' | 'address' | 'done' } | null
  stats: { messages: number; matched: number; fallbacks: number; handoffs: number }
}
export interface Reply { text: string; nodeId: string | null; intent: string; confidence: number; quick: string[]; session: Session }

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4)
export const NODE_TYPES: NodeType[] = ['welcome', 'menu', 'faq', 'catalog', 'order', 'payment', 'handoff', 'message']
export const MAX_IMPORT_BYTES = 2_000_000

/** Lowercase, strip accents/diacritics (incl. Hausa hooked letters) & punctuation. */
export function normalize(s: string): string {
  return String(s ?? '').toLowerCase()
    .replace(/[ɓ]/g, 'b').replace(/[ɗ]/g, 'd').replace(/[ƙ]/g, 'k').replace(/[ƴ]/g, 'y')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
}
export function tokens(s: string): string[] { return normalize(s).split(' ').filter(Boolean) }

const HA_WORDS = new Set(['sannu','barka','ina','nawa','kudi','ina','son','godiya','yaya','lafiya','don','allah','gobe','yau','kasuwa','shago','farashi','biya','kawo','gida','sunan','adireshi','taimako','nawa','akwai','babu','eh','a','a','ba','zan','ina','kwana','asuba','rana','yamma','abinci','tufafi','waya','lambar','lokaci','bude','rufe','isowa','aiko','karba','siya','sayi','odaa','gode'])
const EN_WORDS = new Set(['hello','hi','price','how','much','order','buy','delivery','pay','payment','thanks','thank','where','when','open','menu','help','want','need','cost','available','address','phone','hours','human','agent'])
export function detectLang(text: string, fallback: Lang): Lang {
  let ha = 0, en = 0
  for (const t of tokens(text)) { if (HA_WORDS.has(t)) ha++; if (EN_WORDS.has(t)) en++ }
  if (ha === en) return fallback
  return ha > en ? 'ha' : 'en'
}

/** Score keyword phrases against input: exact phrase > all tokens > partial. */
export function scoreKeywords(input: string, keywords: string[]): number {
  const n = ' ' + normalize(input) + ' '
  const toks = new Set(tokens(input))
  let best = 0
  for (const kw of keywords) {
    const k = normalize(kw); if (!k) continue
    if (n.includes(' ' + k + ' ')) best = Math.max(best, 1)
    else {
      const kt = k.split(' ')
      const hit = kt.filter(t => toks.has(t)).length
      if (hit) best = Math.max(best, (hit / kt.length) * 0.8)
    }
  }
  return best
}

export interface Match { kind: 'node' | 'faq'; id: string; score: number }
export function matchIntent(input: string, data: StudioData): Match | null {
  let best: Match | null = null
  for (const node of data.nodes) {
    // Welcome/menu keywords (hello, sannu, menu) must not outrank a real question in the same message.
    const s = scoreKeywords(input, node.keywords) * (node.type === 'welcome' || node.type === 'menu' ? 0.9 : 1)
    if (s > 0 && (!best || s > best.score)) best = { kind: 'node', id: node.id, score: s }
  }
  for (const faq of data.faqs) {
    const s = scoreKeywords(input, faq.keywords)
    if (s > 0 && (!best || s > best.score)) best = { kind: 'faq', id: faq.id, score: s }
  }
  return best && best.score >= 0.5 ? best : null
}

export const money = (n: number) => '₦' + Math.round(Number(n) || 0).toLocaleString('en-NG')
export function catalogText(data: StudioData, lang: Lang): string {
  if (!data.catalog.length) return lang === 'ha' ? 'Katalog ɗinmu babu komai tukuna.' : 'Our catalog is empty for now.'
  const lines = data.catalog.map((c, i) =>
    `${i + 1}. ${lang === 'ha' ? c.nameHa || c.nameEn : c.nameEn} — ${money(c.price)}${(lang === 'ha' ? c.descHa : c.descEn) ? '\n   ' + (lang === 'ha' ? c.descHa : c.descEn) : ''}`)
  return (lang === 'ha' ? '🛍️ Kayanmu:\n' : '🛍️ Our catalog:\n') + lines.join('\n') +
    '\n' + (lang === 'ha' ? 'Aika lambar abin da kake so don yin oda.' : 'Send the number of the item you want to order.')
}
export function nodeText(node: FlowNode, data: StudioData, lang: Lang): string {
  let body = (lang === 'ha' ? node.bodyHa || node.bodyEn : node.bodyEn || node.bodyHa).trim()
  if (node.type === 'catalog') body = (body ? body + '\n\n' : '') + catalogText(data, lang)
  if (node.type === 'handoff') {
    const link = waLink(data.bot.phone, lang === 'ha' ? `Sannu ${data.bot.business}, ina son magana da mutum.` : `Hello ${data.bot.business}, I would like to talk to a person.`)
    if (link) body += `\n👉 ${link}`
  }
  if (node.options.length) {
    body += '\n\n' + node.options.map((o, i) => `${i + 1}. ${lang === 'ha' ? o.labelHa || o.labelEn : o.labelEn}`).join('\n')
  }
  return body
}
export function quickReplies(node: FlowNode | undefined, lang: Lang): string[] {
  if (node?.options.length) return node.options.map(o => (lang === 'ha' ? o.labelHa || o.labelEn : o.labelEn)).slice(0, 6)
  return lang === 'ha' ? ['Menu', 'Katalog', 'Farashi', 'Magana da mutum'] : ['Menu', 'Catalog', 'Prices', 'Talk to a human']
}

/** Manual wa.me link only — digits-only phone, encoded text. Never automates sending. */
export function waLink(phone: string, text = ''): string {
  const digits = String(phone ?? '').replace(/\D/g, '')
  if (digits.length < 7 || digits.length > 15) return ''
  return `https://wa.me/${digits}${text ? '?text=' + encodeURIComponent(text.slice(0, 500)) : ''}`
}

export function newSession(data: StudioData): Session {
  const welcome = data.nodes.find(n => n.type === 'welcome') ?? data.nodes[0]
  return { nodeId: welcome?.id ?? null, lang: data.bot.lang === 'ha' ? 'ha' : 'en', order: null, stats: { messages: 0, matched: 0, fallbacks: 0, handoffs: 0 } }
}
export function welcomeReply(data: StudioData, session: Session): Reply {
  const node = data.nodes.find(n => n.id === session.nodeId) ?? data.nodes.find(n => n.type === 'welcome')
  const lang = session.lang
  const text = node ? nodeText(node, data, lang)
    : lang === 'ha' ? `Sannu! Barka da zuwa ${data.bot.business}.` : `Hello! Welcome to ${data.bot.business}.`
  return { text, nodeId: node?.id ?? null, intent: 'welcome', confidence: 1, quick: quickReplies(node, lang), session }
}

const GREET = ['hello','hi','hey','sannu','barka','assalamu','salam','good morning','good afternoon','good evening','ina kwana','ina wuni','ina yini']
const HUMAN = ['human','agent','person','talk to someone','magana da mutum','mutum','wakili','customer care']

/** The rule-based brain. Pure & deterministic — same logic ships in the exported webhook starter. */
export function respond(inputRaw: string, data: StudioData, prev: Session): Reply {
  const input = String(inputRaw ?? '').slice(0, 1000).trim()
  const session: Session = JSON.parse(JSON.stringify(prev)) as Session
  session.stats.messages++
  if (data.bot.lang === 'both' && input) session.lang = detectLang(input, session.lang)
  else if (data.bot.lang !== 'both') session.lang = data.bot.lang
  const lang = session.lang
  const cur = data.nodes.find(n => n.id === session.nodeId)
  const done = (text: string, nodeId: string | null, intent: string, confidence: number, node?: FlowNode): Reply =>
    ({ text, nodeId, intent, confidence, quick: quickReplies(node, lang), session })

  // --- Order state machine takes priority while collecting details ---
  if (session.order?.step && session.order.step !== 'done') {
    const o = session.order
    const item = data.catalog.find(c => c.id === o.itemId)
    if (normalize(input) === 'cancel' || normalize(input) === 'soke') {
      session.order = null
      const menu = data.nodes.find(n => n.type === 'menu')
      session.nodeId = menu?.id ?? session.nodeId; session.stats.matched++
      return done(lang === 'ha' ? 'An soke odar. Me kake so yi?' : 'Order cancelled. What would you like to do?', session.nodeId, 'order_cancel', 1, menu)
    }
    if (o.step === 'qty') {
      const qty = parseInt(normalize(input), 10)
      if (!Number.isFinite(qty) || qty < 1 || qty > 999) return done(lang === 'ha' ? 'Don Allah aika adadi, misali: 2' : 'Please send a quantity, e.g. 2', session.nodeId, 'order_qty_retry', 0.6, cur)
      o.qty = qty; o.step = 'name'; session.stats.matched++
      return done(lang === 'ha' ? 'Na gode. Menene sunanka?' : 'Thank you. What is your name?', session.nodeId, 'order_name', 1, cur)
    }
    if (o.step === 'name') {
      if (input.length < 2) return done(lang === 'ha' ? 'Don Allah aika sunanka.' : 'Please send your name.', session.nodeId, 'order_name_retry', 0.6, cur)
      o.name = input.slice(0, 80); o.step = 'address'; session.stats.matched++
      return done(lang === 'ha' ? 'Menene adireshin isarwa?' : 'What is the delivery address?', session.nodeId, 'order_address', 1, cur)
    }
    // address -> confirm
    o.address = input.slice(0, 200); o.step = 'done'; session.stats.matched++
    const total = (item?.price ?? 0) * (o.qty ?? 1)
    const pay = data.nodes.find(n => n.type === 'payment')
    const summary = lang === 'ha'
      ? `✅ An karɓi oda!\n${o.qty} × ${item?.nameHa || item?.nameEn} = ${money(total)}\nSuna: ${o.name}\nAdireshi: ${o.address}\nZa mu tabbatar da kai nan ba da jimawa ba.`
      : `✅ Order received!\n${o.qty} × ${item?.nameEn} = ${money(total)}\nName: ${o.name}\nAddress: ${o.address}\nWe will confirm with you shortly.`
    const link = waLink(data.bot.phone, summary)
    session.nodeId = pay?.id ?? session.nodeId
    return done(summary + (pay ? '\n\n' + nodeText(pay, data, lang) : '') + (link ? `\n\n${lang === 'ha' ? 'Aika oda ta WhatsApp (da hannu):' : 'Send this order on WhatsApp (manually):'} ${link}` : ''),
      session.nodeId, 'order_confirm', 1, pay)
  }

  const norm = normalize(input)
  // --- Numbered option / catalog pick ---
  const num = /^\d{1,2}$/.test(norm) ? parseInt(norm, 10) : null
  if (num !== null && cur?.type === 'catalog' && data.catalog[num - 1]) {
    const item = data.catalog[num - 1]
    session.order = { itemId: item.id, step: 'qty' }; session.stats.matched++
    const orderNode = data.nodes.find(n => n.type === 'order')
    if (orderNode) session.nodeId = orderNode.id
    return done(lang === 'ha'
      ? `Ka zaɓi: ${item.nameHa || item.nameEn} — ${money(item.price)}\nNawa kake so? (aika adadi)`
      : `You picked: ${item.nameEn} — ${money(item.price)}\nHow many would you like? (send a quantity)`,
      session.nodeId, 'order_start', 1, orderNode)
  }
  if (num !== null && cur?.options[num - 1]) {
    const target = data.nodes.find(n => n.id === cur.options[num - 1].targetId)
    if (target) { session.nodeId = target.id; session.stats.matched++; if (target.type === 'handoff') session.stats.handoffs++
      return done(nodeText(target, data, lang), target.id, 'option:' + target.type, 1, target) }
  }
  // --- Option label typed out ---
  if (cur) {
    const opt = cur.options.find(o => normalize(o.labelEn) === norm || normalize(o.labelHa) === norm)
    const target = opt && data.nodes.find(n => n.id === opt.targetId)
    if (target) { session.nodeId = target.id; session.stats.matched++; if (target.type === 'handoff') session.stats.handoffs++
      return done(nodeText(target, data, lang), target.id, 'option:' + target.type, 1, target) }
  }
  // --- Human handoff ---
  if (scoreKeywords(input, HUMAN) >= 0.5) {
    const node = data.nodes.find(n => n.type === 'handoff')
    session.stats.matched++; session.stats.handoffs++
    if (node) { session.nodeId = node.id; return done(nodeText(node, data, lang), node.id, 'handoff', 1, node) }
    const link = waLink(data.bot.phone, lang === 'ha' ? 'Sannu, ina son magana da mutum.' : 'Hello, I would like to talk to a person.')
    return done((lang === 'ha' ? 'Za mu haɗa ka da mutum.' : 'We will connect you to a person.') + (link ? `\n👉 ${link}` : ''), session.nodeId, 'handoff', 1, cur)
  }
  // --- Greeting / menu shortcuts (a greeting WITH a question answers the question) ---
  const otherIntent = matchIntent(input, data)
  const hasRealIntent = otherIntent && !(otherIntent.kind === 'node' &&
    ['welcome', 'menu'].includes(data.nodes.find(n => n.id === otherIntent.id)?.type ?? ''))
  if ((scoreKeywords(input, GREET) >= 0.5 && !hasRealIntent) || ['menu','taimako','help','start','fara'].includes(norm)) {
    const node = data.nodes.find(n => n.type === 'welcome') ?? data.nodes.find(n => n.type === 'menu')
    session.stats.matched++
    if (node) { session.nodeId = node.id; return done(nodeText(node, data, lang), node.id, 'welcome', 1, node) }
  }
  // --- Keyword intents (nodes + FAQs) ---
  const match = matchIntent(input, data)
  if (match) {
    session.stats.matched++
    if (match.kind === 'faq') {
      const faq = data.faqs.find(f => f.id === match.id)!
      return done(lang === 'ha' ? faq.aHa || faq.aEn : faq.aEn || faq.aHa, session.nodeId, 'faq', match.score, cur)
    }
    const node = data.nodes.find(n => n.id === match.id)!
    session.nodeId = node.id
    if (node.type === 'handoff') session.stats.handoffs++
    return done(nodeText(node, data, lang), node.id, 'node:' + node.type, match.score, node)
  }
  // --- Fallback: never dead-end ---
  session.stats.fallbacks++
  const menu = data.nodes.find(n => n.type === 'menu') ?? data.nodes.find(n => n.type === 'welcome')
  const sorry = lang === 'ha'
    ? 'Yi haƙuri, ban gane ba. Gwada: "katalog", "farashi", ko "magana da mutum".'
    : 'Sorry, I did not understand. Try: "catalog", "prices", or "talk to a human".'
  return done(menu ? sorry + '\n\n' + nodeText(menu, data, lang) : sorry, menu?.id ?? session.nodeId, 'fallback', 0, menu)
}

// ---------- Flow validation ----------
export interface Issue { level: 'error' | 'warn'; text: string; nodeId?: string }
export function validateFlow(data: StudioData): Issue[] {
  const issues: Issue[] = []
  const ids = new Set(data.nodes.map(n => n.id))
  if (!data.nodes.some(n => n.type === 'welcome')) issues.push({ level: 'error', text: 'No welcome node — customers need a greeting first.' })
  if (!data.nodes.some(n => n.type === 'handoff')) issues.push({ level: 'warn', text: 'No human-handoff node — add one so customers can reach a person.' })
  if (!data.nodes.some(n => n.type === 'menu')) issues.push({ level: 'warn', text: 'No menu node — a menu helps customers discover options.' })
  if (!data.bot.business.trim()) issues.push({ level: 'error', text: 'Business name is empty.' })
  if (data.bot.phone && !waLink(data.bot.phone)) issues.push({ level: 'warn', text: 'Phone number looks invalid for wa.me links (use full international format, e.g. 234…).' })
  const kwSeen = new Map<string, string>()
  const reachable = new Set<string>()
  const start = data.nodes.find(n => n.type === 'welcome') ?? data.nodes[0]
  const queue = start ? [start.id] : []
  while (queue.length) {
    const id = queue.pop()!; if (reachable.has(id)) continue; reachable.add(id)
    const node = data.nodes.find(n => n.id === id)
    node?.options.forEach(o => { if (ids.has(o.targetId)) queue.push(o.targetId) })
  }
  for (const node of data.nodes) {
    const label = node.titleEn || node.type
    if (!node.bodyEn.trim() && node.type !== 'catalog') issues.push({ level: 'error', text: `"${label}" has an empty English message.`, nodeId: node.id })
    if (!node.bodyHa.trim() && node.type !== 'catalog') issues.push({ level: 'warn', text: `"${label}" has no Hausa message yet.`, nodeId: node.id })
    for (const o of node.options) if (!ids.has(o.targetId)) issues.push({ level: 'error', text: `"${label}" has an option pointing to a deleted step.`, nodeId: node.id })
    if (!reachable.has(node.id) && node.keywords.length === 0)
      issues.push({ level: 'warn', text: `"${label}" is unreachable: no menu option or keyword leads to it.`, nodeId: node.id })
    for (const kw of node.keywords) {
      const k = normalize(kw)
      if (k && kwSeen.has(k) && kwSeen.get(k) !== node.id) issues.push({ level: 'warn', text: `Keyword "${kw}" is used by two steps — matching may surprise you.`, nodeId: node.id })
      kwSeen.set(k, node.id)
    }
  }
  if (data.nodes.some(n => n.type === 'catalog') && !data.catalog.length)
    issues.push({ level: 'warn', text: 'Catalog step exists but the catalog is empty.' })
  return issues
}

// ---------- Import safety ----------
const DANGEROUS = new Set(['__proto__', 'constructor', 'prototype'])
export function hasDangerousKeys(v: unknown, depth = 0): boolean {
  if (depth > 12 || v === null || typeof v !== 'object') return false
  if (Array.isArray(v)) return v.some(x => hasDangerousKeys(x, depth + 1))
  return Object.keys(v as object).some(k => DANGEROUS.has(k) || hasDangerousKeys((v as Record<string, unknown>)[k], depth + 1))
}
const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '')
const strArr = (v: unknown, maxItems = 40, maxLen = 80) =>
  Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, maxItems).map(x => (x as string).slice(0, maxLen)) : []

/** Validate + rebuild imported data field-by-field. Throws with a friendly message. */
export function parseImport(text: string): StudioData {
  if (new TextEncoder().encode(text).length > MAX_IMPORT_BYTES) throw new Error('File is too large (max 2 MB).')
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new Error('That file is not valid JSON.') }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Import must be a HausaBot Studio JSON object.')
  if (hasDangerousKeys(raw)) throw new Error('Import rejected: it contains unsafe keys (__proto__/constructor/prototype).')
  const r = raw as Record<string, unknown>
  // Accept either a full export or a bot-config export (same shape minus tests).
  const botRaw = (r.bot ?? {}) as Record<string, unknown>
  if (!Array.isArray(r.nodes) || r.nodes.length === 0) throw new Error('Import has no flow steps (nodes).')
  if (r.nodes.length > 200) throw new Error('Too many flow steps (max 200).')
  const nodes: FlowNode[] = r.nodes.map((n) => {
    const x = (n ?? {}) as Record<string, unknown>
    const type = NODE_TYPES.includes(x.type as NodeType) ? (x.type as NodeType) : 'message'
    return {
      id: str(x.id, 40) || uid(), type,
      titleEn: str(x.titleEn, 120), titleHa: str(x.titleHa, 120),
      bodyEn: str(x.bodyEn), bodyHa: str(x.bodyHa), keywords: strArr(x.keywords),
      options: Array.isArray(x.options) ? x.options.slice(0, 12).map(o => {
        const y = (o ?? {}) as Record<string, unknown>
        return { id: str(y.id, 40) || uid(), labelEn: str(y.labelEn, 80), labelHa: str(y.labelHa, 80), targetId: str(y.targetId, 40) }
      }) : [],
    }
  })
  const faqs: Faq[] = Array.isArray(r.faqs) ? r.faqs.slice(0, 200).map(f => {
    const x = (f ?? {}) as Record<string, unknown>
    return { id: str(x.id, 40) || uid(), keywords: strArr(x.keywords), qEn: str(x.qEn, 300), qHa: str(x.qHa, 300), aEn: str(x.aEn), aHa: str(x.aHa) }
  }) : []
  const catalog: CatalogItem[] = Array.isArray(r.catalog) ? r.catalog.slice(0, 500).map(c => {
    const x = (c ?? {}) as Record<string, unknown>
    const price = typeof x.price === 'number' && Number.isFinite(x.price) ? Math.min(Math.max(x.price, 0), 1e9) : 0
    return { id: str(x.id, 40) || uid(), nameEn: str(x.nameEn, 120), nameHa: str(x.nameHa, 120), price, descEn: str(x.descEn, 300), descHa: str(x.descHa, 300) }
  }) : []
  const tests: SavedTest[] = Array.isArray(r.tests) ? r.tests.slice(0, 50).map(t => {
    const x = (t ?? {}) as Record<string, unknown>
    return {
      id: str(x.id, 40) || uid(), name: str(x.name, 120) || 'Imported test', createdAt: str(x.createdAt, 40),
      messages: Array.isArray(x.messages) ? x.messages.slice(0, 200).map(m => {
        const y = (m ?? {}) as Record<string, unknown>
        return { from: y.from === 'user' ? 'user' as const : 'bot' as const, text: str(y.text, 2000) }
      }) : [],
    }
  }) : []
  const checklist: Record<string, boolean> = {}
  if (r.checklist && typeof r.checklist === 'object' && !Array.isArray(r.checklist))
    for (const [k, v] of Object.entries(r.checklist as object).slice(0, 50)) if (typeof v === 'boolean') checklist[k.slice(0, 60)] = v
  return {
    version: 1, sample: false,
    bot: {
      name: str(botRaw.name, 80) || 'My Bot', business: str(botRaw.business, 120),
      channel: ['whatsapp', 'telegram', 'both'].includes(botRaw.channel as string) ? botRaw.channel as BotProfile['channel'] : 'both',
      lang: ['en', 'ha', 'both'].includes(botRaw.lang as string) ? botRaw.lang as BotProfile['lang'] : 'both',
      phone: str(botRaw.phone, 20).replace(/[^\d+]/g, ''), telegram: str(botRaw.telegram, 60).replace(/[^a-zA-Z0-9_@]/g, ''),
      hoursEn: str(botRaw.hoursEn, 160), hoursHa: str(botRaw.hoursHa, 160),
    },
    nodes, faqs, catalog, tests, checklist,
  }
}

// ---------- Templates (original EN/Hausa copy) ----------
function baseFlow(biz: { en: string; ha: string }, extra: Partial<Record<NodeType, { bodyEn: string; bodyHa: string }>> = {}): FlowNode[] {
  const ids = { w: uid(), m: uid(), c: uid(), o: uid(), p: uid(), f: uid(), h: uid() }
  const opt = (labelEn: string, labelHa: string, targetId: string): FlowOption => ({ id: uid(), labelEn, labelHa, targetId })
  return [
    { id: ids.w, type: 'welcome', titleEn: 'Welcome', titleHa: 'Barka da zuwa', keywords: ['hello','sannu','start','fara'],
      bodyEn: extra.welcome?.bodyEn ?? `Hello! Welcome to ${biz.en} 👋\nHow can we help you today?`,
      bodyHa: extra.welcome?.bodyHa ?? `Sannu! Barka da zuwa ${biz.ha} 👋\nTa yaya za mu taimaka maka yau?`,
      options: [opt('See catalog','Duba katalog',ids.c), opt('Prices & FAQs','Farashi da tambayoyi',ids.f), opt('Payment info','Bayanan biya',ids.p), opt('Talk to a human','Magana da mutum',ids.h)] },
    { id: ids.m, type: 'menu', titleEn: 'Main menu', titleHa: 'Babban menu', keywords: ['menu','taimako','help'],
      bodyEn: 'Choose an option:', bodyHa: 'Zaɓi ɗaya:',
      options: [opt('See catalog','Duba katalog',ids.c), opt('Place an order','Yi oda',ids.o), opt('Payment info','Bayanan biya',ids.p), opt('Talk to a human','Magana da mutum',ids.h)] },
    { id: ids.c, type: 'catalog', titleEn: 'Catalog', titleHa: 'Katalog', keywords: ['catalog','katalog','products','kaya','prices','farashi','nawa','price','list'],
      bodyEn: extra.catalog?.bodyEn ?? '', bodyHa: extra.catalog?.bodyHa ?? '', options: [opt('Back to menu','Koma menu',ids.m)] },
    { id: ids.o, type: 'order', titleEn: 'Order', titleHa: 'Oda', keywords: ['order','oda','buy','siya','sayi','i want','ina son'],
      bodyEn: extra.order?.bodyEn ?? 'To order, open the catalog and send the item number. We will ask for quantity, your name and delivery address.',
      bodyHa: extra.order?.bodyHa ?? 'Don yin oda, buɗe katalog ka aika lambar kaya. Za mu tambaye ka adadi, suna da adireshin isarwa.',
      options: [opt('See catalog','Duba katalog',ids.c), opt('Back to menu','Koma menu',ids.m)] },
    { id: ids.p, type: 'payment', titleEn: 'Payment info', titleHa: 'Bayanan biya', keywords: ['pay','payment','biya','transfer','bank','account','kudi'],
      bodyEn: extra.payment?.bodyEn ?? 'We accept bank transfer and cash on delivery. Please confirm your order with us before paying — we will share payment details personally. Never pay to a number that is not ours.',
      bodyHa: extra.payment?.bodyHa ?? 'Muna karɓar transfer na banki da kuɗi lokacin isarwa. Tabbatar da odarka tare da mu kafin biya — za mu aiko maka bayanan biya da kanmu. Kada ka biya lambar da ba tamu ba.',
      options: [opt('Place an order','Yi oda',ids.o), opt('Back to menu','Koma menu',ids.m)] },
    { id: ids.f, type: 'faq', titleEn: 'FAQs', titleHa: 'Tambayoyi', keywords: ['faq','question','tambaya','delivery','isowa','hours','lokaci','location','wuri','where','ina'],
      bodyEn: extra.faq?.bodyEn ?? 'Ask me about delivery, opening hours or our location — or type "menu".',
      bodyHa: extra.faq?.bodyHa ?? 'Tambaye ni game da isarwa, lokacin buɗewa ko wurinmu — ko ka rubuta "menu".',
      options: [opt('See catalog','Duba katalog',ids.c), opt('Talk to a human','Magana da mutum',ids.h)] },
    { id: ids.h, type: 'handoff', titleEn: 'Human handoff', titleHa: 'Magana da mutum', keywords: ['human','mutum','agent','wakili'],
      bodyEn: 'No problem — a person from our team will help you. Tap the link below to chat with us directly (you send the message yourself):',
      bodyHa: 'Babu matsala — mutum daga ƙungiyarmu zai taimaka maka. Danna hanyar da ke ƙasa don yin magana da mu kai tsaye (kai za ka aika saƙon da kanka):',
      options: [opt('Back to menu','Koma menu',ids.m)] },
  ]
}
const stdFaqs = (hoursEn: string, hoursHa: string, placeEn: string, placeHa: string): Faq[] => [
  { id: uid(), keywords: ['delivery','deliver','isowa','aiko','kawo','shipping'], qEn: 'Do you deliver?', qHa: 'Kuna isarwa?', aEn: 'Yes, we deliver within town. Delivery fee depends on distance — share your area and we will confirm before you pay.', aHa: 'Eh, muna isarwa cikin gari. Kuɗin isarwa ya danganta da nisa — aika yankinka za mu tabbatar kafin ka biya.' },
  { id: uid(), keywords: ['open','hours','lokaci','bude','rufe','when'], qEn: 'When are you open?', qHa: 'Yaushe kuke buɗewa?', aEn: hoursEn, aHa: hoursHa },
  { id: uid(), keywords: ['where','location','address','wuri','adireshi','shop'], qEn: 'Where are you located?', qHa: 'Ina kuke?', aEn: placeEn, aHa: placeHa },
  { id: uid(), keywords: ['discount','promo','ragi','offer'], qEn: 'Any discount?', qHa: 'Akwai ragi?', aEn: 'Ask us about current offers when you order — loyal customers get the best deals first.', aHa: 'Tambaye mu game da tayin yanzu lokacin oda — abokan ciniki na dindindin suna samun mafi kyau da farko.' },
]

export interface Template { id: string; nameEn: string; nameHa: string; descEn: string; descHa: string; icon: string; make: () => StudioData }
function tpl(id: string, nameEn: string, nameHa: string, descEn: string, descHa: string, icon: string,
  biz: string, catalog: [string, string, number, string, string][], extra: Partial<Record<NodeType, { bodyEn: string; bodyHa: string }>> = {}): Template {
  return { id, nameEn, nameHa, descEn, descHa, icon, make: () => ({
    version: 1, sample: true,
    bot: { name: biz + ' Bot', business: biz, channel: 'both', lang: 'both', phone: '2347000000000', telegram: '', hoursEn: 'Mon–Sat, 8am–8pm', hoursHa: 'Litinin–Asabar, 8 na safe–8 na dare' },
    nodes: baseFlow({ en: biz, ha: biz }, extra),
    faqs: stdFaqs('We are open Monday to Saturday, 8am–8pm.', 'Muna buɗewa Litinin zuwa Asabar, 8 na safe zuwa 8 na dare.', 'Find us in Kano — ask for directions and we will guide you.', 'Muna Kano — nemi kwatance za mu nuna maka hanya.'),
    catalog: catalog.map(c => ({ id: uid(), nameEn: c[0], nameHa: c[1], price: c[2], descEn: c[3], descHa: c[4] })),
    tests: [], checklist: {},
  }) }
}
export const TEMPLATES: Template[] = [
  tpl('retail', 'Retail shop', 'Shagon sayarwa', 'General store / provisions', 'Shagon kayan masarufi', '🛍️', 'Sample Retail Store', [
    ['Rice 25kg bag', 'Buhun shinkafa 25kg', 42000, 'Premium long grain', 'Shinkafa mai kyau'],
    ['Cooking oil 5L', 'Man girki 5L', 13500, 'Vegetable oil', 'Man kayan lambu'],
    ['Sugar 1kg', 'Sukari 1kg', 1800, '', ''],
    ['Milk tin', 'Gwangwanin madara', 950, 'Evaporated milk', 'Madara'],
  ]),
  tpl('food', 'Restaurant & food', 'Gidan abinci', 'Menu, orders, delivery', 'Menu, oda, isarwa', '🍲', 'Sample Kitchen', [
    ['Jollof rice + chicken', 'Shinkafar jollof + kaza', 3500, 'Spicy, serves 1', 'Mai yaji, na mutum 1'],
    ['Tuwo & miyan kuka', 'Tuwo da miyan kuka', 2000, 'Traditional favourite', 'Abincin gargajiya'],
    ['Suya plate', 'Farantin suya', 4000, 'Beef suya with onions', 'Suyan nama da albasa'],
    ['Fresh zobo 1L', 'Zobo 1L', 1200, 'Chilled', 'Mai sanyi'],
  ]),
  tpl('salon', 'Salon & barber', 'Salon da aski', 'Services & booking chat', 'Ayyuka da ajiyar lokaci', '✂️', 'Sample Salon', [
    ['Haircut', 'Aski', 1500, 'Classic cut', 'Aski na yau da kullum'],
    ['Braiding', 'Kitso', 8000, 'Price by style', 'Farashi ya danganta da salo'],
    ['Beard trim', 'Gyaran gemu', 800, '', ''],
  ], { order: { bodyEn: 'To book, tell us the service, your name and preferred time. We will confirm your slot personally.', bodyHa: 'Don ajiya, gaya mana aikin, sunanka da lokacin da kake so. Za mu tabbatar maka da kanka.' } }),
  tpl('fashion', 'Tailor & fashion', 'Telan tufafi', 'Styles, measurements, orders', 'Salo, ma’auni, oda', '👗', 'Sample Fashion House', [
    ['Ankara gown (sewn)', 'Rigunan Ankara (dinkakke)', 25000, 'Made to measure', 'Ana dinka bisa ma’auni'],
    ['Men kaftan', 'Kaftan na maza', 30000, 'Premium fabric', 'Yadi mai kyau'],
    ['Alteration', 'Gyaran riga', 3000, 'Same-week', 'Cikin mako'],
  ]),
  tpl('pharmacy', 'Pharmacy counter', 'Kantin magani', 'Stock & hours — no medical advice', 'Kaya da lokaci — ba shawarar likita ba', '💊', 'Sample Pharmacy', [
    ['Vitamin C tablets', 'Kwayoyin Vitamin C', 2500, 'Ask our pharmacist', 'Tambayi masanin maganinmu'],
    ['Hand sanitizer 250ml', 'Maganin tsaftar hannu 250ml', 1500, '', ''],
    ['Digital thermometer', 'Ma’aunin zafi', 6000, '', ''],
  ], { faq: { bodyEn: 'We can confirm stock, prices and opening hours. For medical advice, please speak to our pharmacist or a doctor — this bot does not give medical advice.', bodyHa: 'Za mu iya tabbatar da kaya, farashi da lokacin buɗewa. Don shawarar lafiya, yi magana da masanin maganinmu ko likita — wannan bot ba ya ba da shawarar likita.' } }),
  tpl('services', 'Repairs & services', 'Gyara da ayyuka', 'Quotes & call-outs', 'Farashin aiki da zuwa gida', '🔧', 'Sample Repair Services', [
    ['Phone screen repair', 'Gyaran gilashin waya', 15000, 'Price by model', 'Farashi ya danganta da waya'],
    ['Generator servicing', 'Gyaran janareta', 10000, 'Home visit', 'Zuwa gida'],
    ['Plumbing call-out', 'Kiran mai aikin famfo', 5000, 'Inspection fee', 'Kuɗin dubawa'],
  ]),
]

export function sampleData(): StudioData {
  const d = TEMPLATES[0].make()
  d.bot = { ...d.bot, name: 'Kasuwa Bot (sample)', business: 'Amina Provisions (sample)', phone: '2347000000000' }
  for (const n of d.nodes) {
    n.bodyEn = n.bodyEn.replaceAll('Sample Retail Store', 'Amina Provisions (sample)')
    n.bodyHa = n.bodyHa.replaceAll('Sample Retail Store', 'Amina Provisions (sample)')
  }
  return d
}

// ---------- Export / generated starter code ----------
export function botConfig(data: StudioData) {
  return {
    generatedBy: 'HausaBot Studio by MercuReal Tech Solutions', version: 1, exportedAt: new Date().toISOString(),
    bot: data.bot, nodes: data.nodes, faqs: data.faqs, catalog: data.catalog,
    note: 'Rule-based config. Use with Telegram Bot API or WhatsApp Business Platform (official Cloud API) only. Manual wa.me links need no API.',
  }
}
/** Embed config as JSON literal — JSON.stringify output is safe JS/Go string content via quoted form. */
const embedded = (data: StudioData) => JSON.stringify(JSON.stringify(botConfig(data)))

export function nodeStarter(data: StudioData): string {
  return `// HausaBot Studio — webhook starter (Node.js, zero dependencies)
// Generated for ${data.bot.business.replace(/[^\w .'-]/g, '')}. MIT. Original starter code.
// 1) Save as server.mjs   2) TELEGRAM_TOKEN=... node server.mjs
// 3) Point your Telegram webhook / WhatsApp Cloud API webhook at https://YOUR-DOMAIN/webhook
// Secrets come from environment variables only — never hard-code tokens.
import http from 'node:http'

const CONFIG = JSON.parse(${embedded(data)})
const sessions = new Map() // use a database in production

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9\\s]/g, ' ').replace(/\\s+/g, ' ').trim()
function match(text) {
  const n = ' ' + norm(text) + ' '
  for (const f of CONFIG.faqs) if (f.keywords.some(k => n.includes(' ' + norm(k) + ' '))) return f.aEn
  for (const node of CONFIG.nodes) if (node.keywords.some(k => n.includes(' ' + norm(k) + ' '))) return render(node)
  return null
}
function render(node) {
  let body = node.bodyEn || node.bodyHa
  if (node.type === 'catalog') body += '\\n' + CONFIG.catalog.map((c, i) => (i + 1) + '. ' + c.nameEn + ' - NGN ' + c.price.toLocaleString()).join('\\n')
  if (node.options?.length) body += '\\n\\n' + node.options.map((o, i) => (i + 1) + '. ' + o.labelEn).join('\\n')
  return body
}
export function replyFor(chatId, text) {
  const s = sessions.get(chatId) || { nodeId: CONFIG.nodes.find(n => n.type === 'welcome')?.id }
  const cur = CONFIG.nodes.find(n => n.id === s.nodeId)
  const num = /^\\d{1,2}$/.test(norm(text)) ? Number(norm(text)) : null
  let out = null
  if (num && cur?.options?.[num - 1]) {
    const target = CONFIG.nodes.find(n => n.id === cur.options[num - 1].targetId)
    if (target) { s.nodeId = target.id; out = render(target) }
  }
  out ??= match(text)
  if (!out) {
    const menu = CONFIG.nodes.find(n => n.type === 'menu') || CONFIG.nodes[0]
    out = 'Sorry, I did not understand. Try "catalog" or "menu".\\n\\n' + render(menu)
  }
  sessions.set(chatId, s)
  return out
}

const server = http.createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/webhook') { res.writeHead(404); return res.end() }
  let raw = ''; for await (const chunk of req) { raw += chunk; if (raw.length > 1_000_000) { res.writeHead(413); return res.end() } }
  let update; try { update = JSON.parse(raw) } catch { res.writeHead(400); return res.end() }
  // Telegram shape; adapt the two lines below for WhatsApp Cloud API payloads.
  const chatId = update.message?.chat?.id, text = update.message?.text || ''
  if (chatId && text && process.env.TELEGRAM_TOKEN) {
    await fetch('https://api.telegram.org/bot' + process.env.TELEGRAM_TOKEN + '/sendMessage', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: replyFor(String(chatId), text) }),
    }).catch(() => {})
  }
  res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}')
})
server.listen(process.env.PORT || 8080, () => console.log('HausaBot webhook on :' + (process.env.PORT || 8080)))
`
}

export function goStarter(data: StudioData): string {
  return `// HausaBot Studio — webhook starter (Go, standard library only)
// Generated for ${data.bot.business.replace(/[^\w .'-]/g, '')}. MIT. Original starter code.
// 1) Save as main.go   2) TELEGRAM_TOKEN=... go run main.go
// 3) Point your Telegram webhook / WhatsApp Cloud API webhook at https://YOUR-DOMAIN/webhook
// Secrets come from environment variables only — never hard-code tokens.
package main

import (
	"bytes"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
)

const configJSON = ${embedded(data)}

type Option struct{ LabelEn, TargetID string }
type Node struct {
	ID, Type, BodyEn, BodyHa string
	Keywords                 []string
	Options                  []struct {
		LabelEn  string \`json:"labelEn"\`
		TargetID string \`json:"targetId"\`
	}
}
type Config struct {
	Nodes   []struct {
		ID       string   \`json:"id"\`
		Type     string   \`json:"type"\`
		BodyEn   string   \`json:"bodyEn"\`
		BodyHa   string   \`json:"bodyHa"\`
		Keywords []string \`json:"keywords"\`
		Options  []struct {
			LabelEn  string \`json:"labelEn"\`
			TargetID string \`json:"targetId"\`
		} \`json:"options"\`
	} \`json:"nodes"\`
	FAQs []struct {
		Keywords []string \`json:"keywords"\`
		AEn      string   \`json:"aEn"\`
	} \`json:"faqs"\`
	Catalog []struct {
		NameEn string  \`json:"nameEn"\`
		Price  float64 \`json:"price"\`
	} \`json:"catalog"\`
}

var cfg Config
var sessions = map[string]string{} // use a database in production

func norm(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == ' ' {
			b.WriteRune(r)
		} else {
			b.WriteRune(' ')
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

func render(i int) string {
	n := cfg.Nodes[i]
	body := n.BodyEn
	if body == "" {
		body = n.BodyHa
	}
	if n.Type == "catalog" {
		for j, c := range cfg.Catalog {
			body += "\\n" + strconv.Itoa(j+1) + ". " + c.NameEn + " - NGN " + strconv.FormatFloat(c.Price, 'f', 0, 64)
		}
	}
	for j, o := range n.Options {
		body += "\\n" + strconv.Itoa(j+1) + ". " + o.LabelEn
	}
	return body
}

func replyFor(chatID, text string) string {
	n := " " + norm(text) + " "
	if num, err := strconv.Atoi(norm(text)); err == nil {
		for i, node := range cfg.Nodes {
			if node.ID == sessions[chatID] && num >= 1 && num <= len(node.Options) {
				for j, t := range cfg.Nodes {
					if t.ID == node.Options[num-1].TargetID {
						sessions[chatID] = t.ID
						return render(j)
					}
				}
				_ = i
			}
		}
	}
	for _, f := range cfg.FAQs {
		for _, k := range f.Keywords {
			if strings.Contains(n, " "+norm(k)+" ") {
				return f.AEn
			}
		}
	}
	for i, node := range cfg.Nodes {
		for _, k := range node.Keywords {
			if strings.Contains(n, " "+norm(k)+" ") {
				sessions[chatID] = node.ID
				return render(i)
			}
		}
	}
	return "Sorry, I did not understand. Try \\"catalog\\" or \\"menu\\"."
}

func main() {
	if err := json.Unmarshal([]byte(configJSON), &cfg); err != nil {
		log.Fatal(err)
	}
	http.HandleFunc("/webhook", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.NotFound(w, r)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		var update struct {
			Message *struct {
				Chat struct{ ID int64 \`json:"id"\` } \`json:"chat"\`
				Text string \`json:"text"\`
			} \`json:"message"\`
		}
		if json.NewDecoder(r.Body).Decode(&update) != nil || update.Message == nil {
			w.Write([]byte(\`{"ok":true}\`))
			return
		}
		// Telegram shape; adapt for WhatsApp Cloud API payloads.
		if token := os.Getenv("TELEGRAM_TOKEN"); token != "" && update.Message.Text != "" {
			payload, _ := json.Marshal(map[string]any{
				"chat_id": update.Message.Chat.ID,
				"text":    replyFor(strconv.FormatInt(update.Message.Chat.ID, 10), update.Message.Text),
			})
			resp, err := http.Post("https://api.telegram.org/bot"+token+"/sendMessage", "application/json", bytes.NewReader(payload))
			if err == nil {
				resp.Body.Close()
			}
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(\`{"ok":true}\`))
	})
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	log.Println("HausaBot webhook on :" + port)
	log.Fatal(http.ListenAndServe(":"+port, nil))
}
`
}
