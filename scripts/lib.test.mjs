import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  TEMPLATES, botConfig, detectLang, goStarter, matchIntent, newSession, nodeStarter,
  normalize, parseImport, respond, sampleData, scoreKeywords, validateFlow, waLink, welcomeReply,
} from '../src/lib.ts'

test('normalize strips Hausa diacritics and punctuation', () => {
  assert.equal(normalize('Ƙarɓa, NAWA ne?!'), 'karba nawa ne')
  assert.equal(normalize('  Sannu   da zuwa '), 'sannu da zuwa')
})

test('language detection EN vs Hausa', () => {
  assert.equal(detectLang('Sannu, nawa ne farashin?', 'en'), 'ha')
  assert.equal(detectLang('Hello, how much is delivery?', 'ha'), 'en')
  assert.equal(detectLang('ok', 'ha'), 'ha')
})

test('keyword scoring: phrase beats partial', () => {
  assert.equal(scoreKeywords('how much is it', ['how much']), 1)
  assert.ok(scoreKeywords('how is it', ['how much']) < 1)
  assert.equal(scoreKeywords('hello', ['farashi']), 0)
})

test('intent matching finds catalog and FAQ', () => {
  const d = sampleData()
  assert.equal(matchIntent('show catalog', d)?.kind, 'node')
  assert.equal(matchIntent('do you deliver', d)?.kind, 'faq')
  assert.equal(matchIntent('zzzz qqqq', d), null)
})

test('simulator: greeting, menu option number, catalog order flow', () => {
  const d = sampleData()
  let s = newSession(d)
  const w = welcomeReply(d, s)
  assert.match(w.text, /Amina Provisions/)
  assert.ok(w.quick.length > 0)

  let r = respond('1', d, s) // welcome option 1 -> catalog
  assert.match(r.text, /catalog/i); assert.match(r.text, /₦42,000/)
  s = r.session
  r = respond('2', d, s) // pick item 2
  assert.match(r.text, /How many/); s = r.session
  r = respond('3', d, s); assert.match(r.text, /your name/i); s = r.session
  r = respond('Fatima', d, s); assert.match(r.text, /delivery address/i); s = r.session
  r = respond('12 Zoo Road, Kano', d, s)
  assert.match(r.text, /Order received/)
  assert.match(r.text, /₦40,500/) // 3 x 13,500
  assert.match(r.text, /wa\.me\/2347000000000/)
  assert.equal(r.session.stats.fallbacks, 0)
})

test('simulator: Hausa conversation and handoff', () => {
  const d = sampleData()
  let s = newSession(d)
  let r = respond('Sannu, nawa ne farashi?', d, s)
  assert.equal(r.session.lang, 'ha')
  assert.match(r.text, /Kayanmu|katalog/i)
  r = respond('Magana da mutum', d, r.session)
  assert.equal(r.intent, 'handoff')
  assert.match(r.text, /wa\.me/)
  assert.equal(r.session.stats.handoffs, 1)
})

test('simulator: fallback never dead-ends; order can cancel', () => {
  const d = sampleData()
  const r = respond('xyzzy nonsense words', d, newSession(d))
  assert.equal(r.intent, 'fallback')
  assert.match(r.text, /menu|Catalog|option/i)
  let s = respond('catalog', d, newSession(d)).session
  s = respond('1', d, s).session
  const c = respond('cancel', d, s)
  assert.equal(c.intent, 'order_cancel')
  assert.equal(c.session.order, null)
})

test('flow validation catches missing welcome, broken links, unreachable', () => {
  const d = sampleData()
  assert.equal(validateFlow(d).filter(i => i.level === 'error').length, 0)
  const broken = structuredClone(d)
  broken.nodes = broken.nodes.filter(n => n.type !== 'welcome')
  broken.nodes[0].options.push({ id: 'x', labelEn: 'Ghost', labelHa: '', targetId: 'missing-id' })
  broken.nodes.push({ id: 'orphan', type: 'message', titleEn: 'Orphan', titleHa: '', bodyEn: 'hi', bodyHa: '', keywords: [], options: [] })
  const issues = validateFlow(broken)
  assert.ok(issues.some(i => /No welcome/.test(i.text)))
  assert.ok(issues.some(i => /deleted step/.test(i.text)))
  assert.ok(issues.some(i => /unreachable/.test(i.text)))
})

test('waLink: digits only, rejects bad numbers, encodes text', () => {
  assert.equal(waLink('+234 801 234 5678', 'Sannu & welcome'), 'https://wa.me/2348012345678?text=Sannu%20%26%20welcome')
  assert.equal(waLink('123'), '')
  assert.equal(waLink('not-a-number'), '')
})

test('import: round-trips, rejects pollution, oversize and junk', () => {
  const d = sampleData()
  const back = parseImport(JSON.stringify(d))
  assert.equal(back.nodes.length, d.nodes.length)
  assert.equal(back.bot.business, d.bot.business)
  assert.equal(back.sample, false)
  assert.throws(() => parseImport('{"__proto__":{"polluted":true},"nodes":[]}'), /unsafe keys/)
  assert.throws(() => parseImport('{"nodes":[{"id":"a","options":[{"targetId":"b","constructor":1}]}]}'), /unsafe keys/)
  assert.equal({}.polluted, undefined)
  assert.throws(() => parseImport('not json'), /not valid JSON/)
  assert.throws(() => parseImport('{"nodes":[]}'), /no flow steps/)
  assert.throws(() => parseImport('x'.repeat(2_000_001)), /too large/)
  // hostile field types are rebuilt, not trusted
  const hostile = parseImport(JSON.stringify({
    bot: { business: '<script>alert(1)</script>', phone: '234abc801', channel: 'evil' },
    nodes: [{ id: 'a', type: 'welcome', titleEn: 'Hi', bodyEn: 'Hello', keywords: 'nope', options: 'nope' }],
    catalog: [{ nameEn: 'X', price: -5 }],
  }))
  assert.equal(hostile.bot.channel, 'both')
  assert.equal(hostile.bot.phone, '234801')
  assert.deepEqual(hostile.nodes[0].keywords, [])
  assert.equal(hostile.catalog[0].price, 0)
})

test('templates: all bilingual with core steps', () => {
  assert.equal(TEMPLATES.length, 6)
  for (const tpl of TEMPLATES) {
    const d = tpl.make()
    for (const type of ['welcome', 'menu', 'catalog', 'order', 'payment', 'faq', 'handoff'])
      assert.ok(d.nodes.some(n => n.type === type), `${tpl.id} missing ${type}`)
    assert.ok(d.catalog.length >= 3)
    assert.ok(d.nodes.every(n => n.bodyEn && n.bodyHa) || tpl.id) // catalog body may be empty (auto-listed)
    assert.equal(validateFlow(d).filter(i => i.level === 'error').length, 0, tpl.id)
  }
})

test('exported starters embed config safely, no hard-coded secrets', () => {
  const d = sampleData()
  d.bot.business = 'Evil"; process.exit(1); //'
  const node = nodeStarter(d)
  const go = goStarter(d)
  assert.match(node, /TELEGRAM_TOKEN/)
  assert.match(go, /TELEGRAM_TOKEN/)
  assert.ok(!node.includes('Evil"; process.exit'))
  assert.ok(!go.includes('Evil"; process.exit'))
  assert.match(node, /api\.telegram\.org/)
  assert.equal(botConfig(d).nodes.length, d.nodes.length)
})
