import { useEffect, useMemo, useRef, useState } from 'react'
import {
  TEMPLATES, NODE_TYPES, botConfig, goStarter, money, newSession, nodeStarter, parseImport,
  respond, sampleData, uid, validateFlow, waLink, welcomeReply,
  type FlowNode, type Lang, type NodeType, type Session, type StudioData,
} from './lib'

const KEY = 'hausabot-studio-v1'
type Tab = 'studio' | 'flow' | 'test' | 'templates' | 'launch'
interface Msg { from: 'user' | 'bot'; text: string; intent?: string }

const NODE_META: Record<NodeType, { icon: string; en: string; ha: string; cls: string }> = {
  welcome: { icon: '👋', en: 'Welcome', ha: 'Barka da zuwa', cls: 'bg-emerald-100 text-emerald-800' },
  menu: { icon: '☰', en: 'Menu', ha: 'Menu', cls: 'bg-teal-100 text-teal-800' },
  faq: { icon: '?', en: 'FAQ', ha: 'Tambayoyi', cls: 'bg-sky-100 text-sky-800' },
  catalog: { icon: '🛍', en: 'Catalog', ha: 'Katalog', cls: 'bg-amber-100 text-amber-800' },
  order: { icon: '🧾', en: 'Order', ha: 'Oda', cls: 'bg-orange-100 text-orange-800' },
  payment: { icon: '₦', en: 'Payment info', ha: 'Bayanan biya', cls: 'bg-lime-100 text-lime-800' },
  handoff: { icon: '🙋', en: 'Human handoff', ha: 'Magana da mutum', cls: 'bg-rose-100 text-rose-800' },
  message: { icon: '💬', en: 'Message', ha: 'Saƙo', cls: 'bg-stone-200 text-stone-700' },
}

function load(): StudioData {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return parseImport(raw)
  } catch { /* fall through to sample */ }
  return sampleData()
}
function download(name: string, text: string, type = 'application/json') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
const inputCls = 'w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100'
const labelCls = 'mb-1 block text-xs font-semibold tracking-wide text-stone-500 uppercase'
const btn = 'rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 active:scale-[.98] disabled:opacity-50'
const btnGhost = 'rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-medium text-stone-700 transition hover:border-emerald-300 hover:text-emerald-800 active:scale-[.98]'

export default function App() {
  const [data, setData] = useState<StudioData>(load)
  const [tab, setTab] = useState<Tab>('studio')
  const [uiLang, setUiLang] = useState<Lang>('en')
  const [toast, setToast] = useState('')
  const [selNode, setSelNode] = useState<string | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [session, setSession] = useState<Session>(() => newSession(load()))
  const [quick, setQuick] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [typing, setTyping] = useState(false)
  const chatRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const started = useRef(false)

  const t = (en: string, ha: string) => (uiLang === 'ha' ? ha : en)
  const issues = useMemo(() => validateFlow(data), [data])
  const errors = issues.filter(i => i.level === 'error').length

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(data)) } catch { /* storage full */ } }, [data])
  useEffect(() => { chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: 'smooth' }) }, [msgs, typing])
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(''), 3200); return () => clearTimeout(id) }, [toast])

  const patch = (fn: (d: StudioData) => StudioData) => setData(d => ({ ...fn(structuredClone(d)), sample: false }))
  const patchBot = (k: string, v: string) => patch(d => { (d.bot as unknown as Record<string, string>)[k] = v; return d })

  function resetChat(d: StudioData = data) {
    const s = newSession(d); const w = welcomeReply(d, s)
    setSession(s); setMsgs([{ from: 'bot', text: w.text, intent: 'welcome' }]); setQuick(w.quick)
  }
  useEffect(() => { if (!started.current) { started.current = true; resetChat() } }, []) // eslint-disable-line

  function send(textRaw?: string) {
    const text = (textRaw ?? draft).trim()
    if (!text || typing) return
    setDraft(''); setMsgs(m => [...m, { from: 'user', text }]); setTyping(true)
    const reply = respond(text, data, session)
    setTimeout(() => {
      setSession(reply.session); setQuick(reply.quick); setTyping(false)
      setMsgs(m => [...m, { from: 'bot', text: reply.text, intent: `${reply.intent} · ${Math.round(reply.confidence * 100)}%` }])
    }, 450)
  }

  function applyTemplate(id: string) {
    const tpl = TEMPLATES.find(x => x.id === id); if (!tpl) return
    if (!confirm(t('Replace current bot with this template? Export first if you want to keep it.', 'Sauya bot ɗin yanzu da wannan samfuri?'))) return
    const d = tpl.make(); d.sample = true
    setData(d); setSelNode(null); resetChat(d); setTab('flow')
    setToast(t('Template applied — sample data, make it yours.', 'An sa samfurin — bayanan misali ne, gyara su.'))
  }

  async function importFile(file: File) {
    if (file.size > 2_000_000) { setToast('⚠ File too large (max 2 MB).'); return }
    try {
      const d = parseImport(await file.text())
      setData(d); setSelNode(null); resetChat(d)
      setToast(t('Imported successfully ✓', 'An shigo da shi ✓'))
    } catch (e) { setToast('⚠ ' + (e instanceof Error ? e.message : 'Import failed')) }
  }

  const sel = data.nodes.find(n => n.id === selNode) ?? null
  const patchNode = (id: string, fn: (n: FlowNode) => void) => patch(d => { const n = d.nodes.find(x => x.id === id); if (n) fn(n); return d })

  const tabs: { id: Tab; icon: string; en: string; ha: string }[] = [
    { id: 'studio', icon: '◆', en: 'Studio', ha: 'Studio' },
    { id: 'flow', icon: '⑂', en: 'Flow', ha: 'Tsari' },
    { id: 'test', icon: '💬', en: 'Test bot', ha: 'Gwada bot' },
    { id: 'templates', icon: '▦', en: 'Templates', ha: 'Samfura' },
    { id: 'launch', icon: '🚀', en: 'Launch', ha: 'Fara' },
  ]

  return (
    <div className="min-h-dvh bg-[#f4f1e8] text-stone-900">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-[#07332a] text-white shadow-lg">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-xl shadow" aria-hidden>🤖</div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg leading-tight font-extrabold tracking-tight">HausaBot Studio</h1>
            <p className="truncate text-xs text-emerald-200/90">{t('WhatsApp & Telegram bots for small businesses', 'Bot na WhatsApp da Telegram don ƙananan kasuwanci')} · MercuReal Tech Solutions</p>
          </div>
          <div className="flex shrink-0 overflow-hidden rounded-full border border-white/25 text-xs font-bold" role="group" aria-label="Language">
            {(['en', 'ha'] as Lang[]).map(l => (
              <button key={l} onClick={() => setUiLang(l)} className={`px-3 py-1.5 ${uiLang === l ? 'bg-amber-400 text-stone-900' : 'text-white hover:bg-white/10'}`}>{l === 'en' ? 'EN' : 'HA'}</button>
            ))}
          </div>
        </div>
        <nav className="mx-auto hidden max-w-6xl gap-1 px-4 pb-2 md:flex">
          {tabs.map(x => (
            <button key={x.id} onClick={() => setTab(x.id)} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === x.id ? 'bg-white text-emerald-900' : 'text-emerald-100 hover:bg-white/10'}`}>
              {x.icon} {t(x.en, x.ha)}{x.id === 'flow' && errors > 0 ? ` (${errors}!)` : ''}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-5 pb-28 md:pb-12">
        {data.sample && (
          <div className="mb-4 flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span aria-hidden>🏷️</span>
            <p><strong>{t('Sample data.', 'Bayanan misali.')}</strong> {t('This demo shop is labelled sample — edit the bot profile, flow and catalog to make it yours. Everything is stored only on this device.', 'Wannan shago na misali ne — gyara bayanan bot, tsari da katalog don ya zama naka. Ana adana komai a wannan na’ura kawai.')}</p>
          </div>
        )}

        {tab === 'studio' && (
          <div className="animate-fade-up space-y-5">
            <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#07332a] via-emerald-800 to-teal-700 p-5 text-white shadow-xl sm:p-7">
              <p className="text-xs font-bold tracking-[.2em] text-amber-300 uppercase">{t('No API fees · Works offline · EN / Hausa', 'Babu kuɗin API · Yana aiki ba tare da intanet ba · EN / Hausa')}</p>
              <h2 className="mt-2 max-w-xl text-2xl font-extrabold sm:text-3xl">{t('Build a shop bot your customers can talk to — in English or Hausa.', 'Gina bot na shago da abokan ciniki za su yi magana da shi — da Turanci ko Hausa.')}</h2>
              <p className="mt-2 max-w-xl text-sm text-emerald-100">{t('Design the conversation visually, test it in a real chat preview, then export the config and webhook starter code for Telegram or the official WhatsApp Business API. Manual wa.me links need no API at all.', 'Tsara tattaunawar da ido, gwada ta a ainihin chat, sannan fitar da config da code na webhook don Telegram ko WhatsApp Business API na hukuma. Hanyoyin wa.me na hannu ba sa buƙatar API.')}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-stone-900 hover:bg-amber-300" onClick={() => setTab('test')}>💬 {t('Test the bot now', 'Gwada bot yanzu')}</button>
                <button className="rounded-xl border border-white/40 px-4 py-2.5 text-sm font-semibold hover:bg-white/10" onClick={() => setTab('flow')}>⑂ {t('Edit the flow', 'Gyara tsarin')}</button>
                <button className="rounded-xl border border-white/40 px-4 py-2.5 text-sm font-semibold hover:bg-white/10" onClick={() => setTab('templates')}>▦ {t('Start from a template', 'Fara da samfuri')}</button>
              </div>
            </section>

            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                [String(data.nodes.length), t('flow steps', 'matakan tsari')],
                [String(data.faqs.length), t('FAQ intents', 'tambayoyin FAQ')],
                [String(data.catalog.length), t('catalog items', 'kayan katalog')],
                [errors ? `${errors} ⚠` : '✓', t('flow health', 'lafiyar tsari')],
              ].map(([v, l]) => (
                <div key={l} className="rounded-2xl bg-white p-4 shadow-sm">
                  <p className="text-2xl font-extrabold text-emerald-800">{v}</p><p className="text-xs font-medium text-stone-500">{l}</p>
                </div>
              ))}
            </section>

            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <h3 className="text-base font-bold">🤖 {t('Bot profile', 'Bayanan bot')}</h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div><label className={labelCls}>{t('Bot name', 'Sunan bot')}</label><input className={inputCls} value={data.bot.name} maxLength={80} onChange={e => patchBot('name', e.target.value)} /></div>
                <div><label className={labelCls}>{t('Business name', 'Sunan kasuwanci')}</label><input className={inputCls} value={data.bot.business} maxLength={120} onChange={e => patchBot('business', e.target.value)} /></div>
                <div><label className={labelCls}>{t('Channel', 'Tashar')}</label>
                  <select className={inputCls} value={data.bot.channel} onChange={e => patchBot('channel', e.target.value)}>
                    <option value="both">WhatsApp + Telegram</option><option value="whatsapp">WhatsApp</option><option value="telegram">Telegram</option>
                  </select></div>
                <div><label className={labelCls}>{t('Bot language', 'Harshen bot')}</label>
                  <select className={inputCls} value={data.bot.lang} onChange={e => patchBot('lang', e.target.value)}>
                    <option value="both">{t('Auto EN/Hausa', 'EN/Hausa ta atomatik')}</option><option value="en">English</option><option value="ha">Hausa</option>
                  </select></div>
                <div><label className={labelCls}>{t('WhatsApp number (intl, digits)', 'Lambar WhatsApp (na duniya)')}</label>
                  <input className={inputCls} inputMode="tel" placeholder="2348012345678" value={data.bot.phone} maxLength={20} onChange={e => patchBot('phone', e.target.value.replace(/[^\d+]/g, ''))} />
                  {data.bot.phone && !waLink(data.bot.phone) && <p className="mt-1 text-xs text-rose-600">{t('Looks invalid — use full international format.', 'Ba daidai ba ne — yi amfani da tsarin duniya.')}</p>}</div>
                <div><label className={labelCls}>Telegram @username</label>
                  <input className={inputCls} placeholder="@my_shop_bot" value={data.bot.telegram} maxLength={60} onChange={e => patchBot('telegram', e.target.value.replace(/[^a-zA-Z0-9_@]/g, ''))} /></div>
                <div><label className={labelCls}>{t('Opening hours (EN)', 'Lokacin buɗewa (EN)')}</label><input className={inputCls} value={data.bot.hoursEn} maxLength={160} onChange={e => patchBot('hoursEn', e.target.value)} /></div>
                <div><label className={labelCls}>{t('Opening hours (Hausa)', 'Lokacin buɗewa (Hausa)')}</label><input className={inputCls} value={data.bot.hoursHa} maxLength={160} onChange={e => patchBot('hoursHa', e.target.value)} /></div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {waLink(data.bot.phone, `Sannu ${data.bot.business}!`) && (
                  <a className={btnGhost} target="_blank" rel="noreferrer" href={waLink(data.bot.phone, `Sannu ${data.bot.business}!`)}>🟢 {t('Test manual wa.me link', 'Gwada hanyar wa.me')}</a>
                )}
                {data.bot.telegram && (
                  <a className={btnGhost} target="_blank" rel="noreferrer" href={`https://t.me/${data.bot.telegram.replace('@', '')}`}>✈️ t.me/{data.bot.telegram.replace('@', '')}</a>
                )}
              </div>
              <p className="mt-3 text-xs text-stone-500">{t('Manual wa.me links are safe: the customer taps and sends the message themselves. Never use unofficial WhatsApp automation — it can get your number banned.', 'Hanyoyin wa.me na hannu lafiya ne: abokin ciniki yana dannawa ya aika da kansa. Kada ka yi amfani da automation na WhatsApp marar hukuma — zai iya sa a rufe lambarka.')}</p>
            </section>

            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <h3 className="text-base font-bold">🛍️ {t('Catalog', 'Katalog')} <span className="text-xs font-medium text-stone-400">({t('shown by the catalog step; customers order by number', 'matakin katalog yana nuna; ana oda da lamba')})</span></h3>
              <div className="mt-3 space-y-3">
                {data.catalog.map((c, i) => (
                  <div key={c.id} className="grid grid-cols-[2rem_1fr] gap-2 rounded-2xl border border-stone-100 bg-stone-50 p-3 sm:grid-cols-[2rem_1fr_1fr_8rem_auto]">
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-700 text-sm font-bold text-white">{i + 1}</span>
                    <input aria-label="Name EN" className={inputCls} value={c.nameEn} maxLength={120} placeholder="Name (EN)" onChange={e => patch(d => { d.catalog[i].nameEn = e.target.value; return d })} />
                    <input aria-label="Name Hausa" className={inputCls} value={c.nameHa} maxLength={120} placeholder="Suna (Hausa)" onChange={e => patch(d => { d.catalog[i].nameHa = e.target.value; return d })} />
                    <input aria-label="Price" className={inputCls} type="number" min={0} value={c.price} onChange={e => patch(d => { d.catalog[i].price = Math.max(0, Number(e.target.value) || 0); return d })} />
                    <button className="text-sm text-rose-600 hover:underline" onClick={() => patch(d => { d.catalog.splice(i, 1); return d })}>{t('Remove', 'Cire')}</button>
                  </div>
                ))}
                {!data.catalog.length && <p className="text-sm text-stone-500">{t('No items yet.', 'Babu kaya tukuna.')}</p>}
              </div>
              <button className={`${btnGhost} mt-3`} onClick={() => patch(d => { d.catalog.push({ id: uid(), nameEn: 'New item', nameHa: 'Sabon kaya', price: 1000, descEn: '', descHa: '' }); return d })}>+ {t('Add item', 'Ƙara kaya')}</button>
            </section>

            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <h3 className="text-base font-bold">❓ {t('FAQ intents', 'Tambayoyin FAQ')} <span className="text-xs font-medium text-stone-400">({t('keyword-matched answers', 'amsoshi bisa kalmomi')})</span></h3>
              <div className="mt-3 space-y-3">
                {data.faqs.map((f, i) => (
                  <details key={f.id} className="rounded-2xl border border-stone-100 bg-stone-50 p-3">
                    <summary className="cursor-pointer text-sm font-semibold">{f.qEn || f.qHa || 'FAQ'} <span className="font-normal text-stone-400">· {f.keywords.join(', ')}</span></summary>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div><label className={labelCls}>{t('Keywords (comma separated)', 'Kalmomi (raba da waƙafi)')}</label>
                        <input className={inputCls} value={f.keywords.join(', ')} onChange={e => patch(d => { d.faqs[i].keywords = e.target.value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 40); return d })} /></div>
                      <div><label className={labelCls}>{t('Question (EN)', 'Tambaya (EN)')}</label><input className={inputCls} value={f.qEn} maxLength={300} onChange={e => patch(d => { d.faqs[i].qEn = e.target.value; return d })} /></div>
                      <div><label className={labelCls}>{t('Answer (EN)', 'Amsa (EN)')}</label><textarea className={inputCls} rows={2} value={f.aEn} onChange={e => patch(d => { d.faqs[i].aEn = e.target.value; return d })} /></div>
                      <div><label className={labelCls}>{t('Answer (Hausa)', 'Amsa (Hausa)')}</label><textarea className={inputCls} rows={2} value={f.aHa} onChange={e => patch(d => { d.faqs[i].aHa = e.target.value; return d })} /></div>
                    </div>
                    <button className="mt-2 text-sm text-rose-600 hover:underline" onClick={() => patch(d => { d.faqs.splice(i, 1); return d })}>{t('Remove FAQ', 'Cire FAQ')}</button>
                  </details>
                ))}
              </div>
              <button className={`${btnGhost} mt-3`} onClick={() => patch(d => { d.faqs.push({ id: uid(), keywords: ['new'], qEn: 'New question?', qHa: 'Sabuwar tambaya?', aEn: 'Answer here.', aHa: 'Amsa a nan.' }); return d })}>+ {t('Add FAQ', 'Ƙara FAQ')}</button>
            </section>
          </div>
        )}

        {tab === 'flow' && (
          <div className="animate-fade-up grid gap-5 lg:grid-cols-[1fr_26rem]">
            <section>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h2 className="mr-auto text-lg font-extrabold">⑂ {t('Visual flow builder', 'Mai gina tsari da ido')}</h2>
                <select aria-label="Add step type" id="new-node-type" className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm">
                  {NODE_TYPES.map(n => <option key={n} value={n}>{NODE_META[n].icon} {t(NODE_META[n].en, NODE_META[n].ha)}</option>)}
                </select>
                <button className={btn} onClick={() => {
                  const type = (document.getElementById('new-node-type') as HTMLSelectElement).value as NodeType
                  const node: FlowNode = { id: uid(), type, titleEn: NODE_META[type].en, titleHa: NODE_META[type].ha, bodyEn: 'Write your message…', bodyHa: 'Rubuta saƙonka…', keywords: [], options: [] }
                  patch(d => { d.nodes.push(node); return d }); setSelNode(node.id)
                }}>+ {t('Add step', 'Ƙara mataki')}</button>
              </div>

              <div className="relative space-y-0">
                {data.nodes.map((node, i) => (
                  <div key={node.id}>
                    {i > 0 && <div className="ml-10 flex h-7 items-center" aria-hidden><div className="h-full w-0.5 bg-emerald-300" /><span className="ml-2 text-xs text-emerald-600">▼</span></div>}
                    <button onClick={() => setSelNode(node.id)}
                      className={`w-full rounded-3xl border-2 bg-white p-4 text-left shadow-sm transition hover:shadow-md ${selNode === node.id ? 'border-emerald-600 ring-4 ring-emerald-100' : 'border-transparent'}`}>
                      <div className="flex items-center gap-3">
                        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-lg font-bold ${NODE_META[node.type].cls}`} aria-hidden>{NODE_META[node.type].icon}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold">{uiLang === 'ha' ? node.titleHa || node.titleEn : node.titleEn} <span className="text-xs font-medium text-stone-400">· {t(NODE_META[node.type].en, NODE_META[node.type].ha)}</span></p>
                          <p className="line-clamp-2 text-sm whitespace-pre-line text-stone-500">{uiLang === 'ha' ? node.bodyHa || node.bodyEn : node.bodyEn || (node.type === 'catalog' ? t('(shows your catalog)', '(yana nuna katalog)') : '')}</p>
                        </div>
                        <span className="shrink-0 text-stone-300" aria-hidden>›</span>
                      </div>
                      {(node.keywords.length > 0 || node.options.length > 0) && (
                        <div className="mt-3 flex flex-wrap gap-1.5 pl-14">
                          {node.keywords.slice(0, 5).map(k => <span key={k} className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">🔑 {k}</span>)}
                          {node.options.map(o => {
                            const target = data.nodes.find(n => n.id === o.targetId)
                            return <span key={o.id} className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${target ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-100 text-rose-700'}`}>{uiLang === 'ha' ? o.labelHa || o.labelEn : o.labelEn} → {target ? (uiLang === 'ha' ? target.titleHa || target.titleEn : target.titleEn) : '⚠ missing'}</span>
                          })}
                        </div>
                      )}
                    </button>
                  </div>
                ))}
              </div>

              <div className={`mt-5 rounded-3xl p-5 shadow-sm ${issues.length ? 'bg-amber-50' : 'bg-emerald-50'}`}>
                <h3 className="font-bold">{issues.length ? `⚠ ${t('Flow checks', 'Duban tsari')} (${issues.length})` : `✓ ${t('Flow looks healthy', 'Tsarin yana da lafiya')}`}</h3>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {issues.map((iss, i) => (
                    <li key={i}>
                      <button className="text-left hover:underline" onClick={() => iss.nodeId && setSelNode(iss.nodeId)}>
                        <span className={iss.level === 'error' ? 'font-bold text-rose-600' : 'font-bold text-amber-600'}>{iss.level === 'error' ? '✕' : '!'}</span> {iss.text}
                      </button>
                    </li>
                  ))}
                  {!issues.length && <li className="text-emerald-800">{t('Welcome, menu, handoff, links and keywords all check out. Test it in the chat preview!', 'Komai ya yi daidai. Gwada shi a chat!')}</li>}
                </ul>
              </div>
            </section>

            <aside className="h-fit rounded-3xl bg-white p-5 shadow-sm lg:sticky lg:top-32">
              {!sel ? (
                <div className="py-8 text-center text-sm text-stone-500">
                  <p className="text-3xl" aria-hidden>👆</p>
                  <p className="mt-2">{t('Tap a step to edit its message, keywords and buttons.', 'Danna mataki don gyara saƙonsa, kalmominsa da maɓallansa.')}</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className={`grid h-10 w-10 place-items-center rounded-xl font-bold ${NODE_META[sel.type].cls}`} aria-hidden>{NODE_META[sel.type].icon}</span>
                    <h3 className="flex-1 font-bold">{t('Edit step', 'Gyara mataki')}</h3>
                    <select aria-label="Step type" className="rounded-lg border border-stone-200 px-2 py-1.5 text-sm" value={sel.type} onChange={e => patchNode(sel.id, n => { n.type = e.target.value as NodeType })}>
                      {NODE_TYPES.map(n => <option key={n} value={n}>{t(NODE_META[n].en, NODE_META[n].ha)}</option>)}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className={labelCls}>{t('Title EN', 'Take EN')}</label><input className={inputCls} value={sel.titleEn} maxLength={120} onChange={e => patchNode(sel.id, n => { n.titleEn = e.target.value })} /></div>
                    <div><label className={labelCls}>{t('Title Hausa', 'Take Hausa')}</label><input className={inputCls} value={sel.titleHa} maxLength={120} onChange={e => patchNode(sel.id, n => { n.titleHa = e.target.value })} /></div>
                  </div>
                  <div><label className={labelCls}>{t('Message (EN)', 'Saƙo (EN)')}</label><textarea className={inputCls} rows={3} value={sel.bodyEn} onChange={e => patchNode(sel.id, n => { n.bodyEn = e.target.value })} /></div>
                  <div><label className={labelCls}>{t('Message (Hausa)', 'Saƙo (Hausa)')}</label><textarea className={inputCls} rows={3} value={sel.bodyHa} onChange={e => patchNode(sel.id, n => { n.bodyHa = e.target.value })} /></div>
                  <div><label className={labelCls}>{t('Trigger keywords (comma separated)', 'Kalmomin fara (raba da waƙafi)')}</label>
                    <input className={inputCls} value={sel.keywords.join(', ')} placeholder="price, farashi, nawa"
                      onChange={e => patchNode(sel.id, n => { n.keywords = e.target.value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 40) })} />
                    <p className="mt-1 text-xs text-stone-400">{t('If a customer types one of these, the bot jumps here.', 'Idan abokin ciniki ya rubuta ɗaya, bot zai zo nan.')}</p></div>

                  <div>
                    <p className={labelCls}>{t('Buttons / options', 'Maɓallai')}</p>
                    <div className="space-y-2">
                      {sel.options.map((o, oi) => (
                        <div key={o.id} className="rounded-2xl border border-stone-100 bg-stone-50 p-2.5">
                          <div className="grid grid-cols-2 gap-2">
                            <input aria-label="Option EN" className={inputCls} value={o.labelEn} maxLength={80} placeholder="Label EN" onChange={e => patchNode(sel.id, n => { n.options[oi].labelEn = e.target.value })} />
                            <input aria-label="Option Hausa" className={inputCls} value={o.labelHa} maxLength={80} placeholder="Alama Hausa" onChange={e => patchNode(sel.id, n => { n.options[oi].labelHa = e.target.value })} />
                          </div>
                          <div className="mt-2 flex items-center gap-2">
                            <span className="text-xs text-stone-400">→</span>
                            <select aria-label="Option target" className="min-w-0 flex-1 rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-sm" value={o.targetId}
                              onChange={e => patchNode(sel.id, n => { n.options[oi].targetId = e.target.value })}>
                              <option value="">— {t('choose step', 'zaɓi mataki')} —</option>
                              {data.nodes.filter(n => n.id !== sel.id).map(n => <option key={n.id} value={n.id}>{NODE_META[n.type].icon} {n.titleEn}</option>)}
                            </select>
                            <button className="text-sm text-rose-600" aria-label="Remove option" onClick={() => patchNode(sel.id, n => { n.options.splice(oi, 1) })}>✕</button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <button className={`${btnGhost} mt-2`} onClick={() => patchNode(sel.id, n => { n.options.push({ id: uid(), labelEn: 'New option', labelHa: 'Sabon zaɓi', targetId: data.nodes.find(x => x.id !== sel.id)?.id ?? '' }) })}>+ {t('Add button', 'Ƙara maɓalli')}</button>
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-stone-100 pt-3">
                    <button className={btnGhost} onClick={() => patch(d => { const i = d.nodes.findIndex(n => n.id === sel.id); if (i > 0) [d.nodes[i - 1], d.nodes[i]] = [d.nodes[i], d.nodes[i - 1]]; return d })}>↑</button>
                    <button className={btnGhost} onClick={() => patch(d => { const i = d.nodes.findIndex(n => n.id === sel.id); if (i < d.nodes.length - 1) [d.nodes[i + 1], d.nodes[i]] = [d.nodes[i], d.nodes[i + 1]]; return d })}>↓</button>
                    <button className={btnGhost} onClick={() => { const copy = structuredClone(sel); copy.id = uid(); copy.titleEn += ' (copy)'; copy.options.forEach(o => { o.id = uid() }); patch(d => { d.nodes.push(copy); return d }); setSelNode(copy.id) }}>{t('Duplicate', 'Kwafi')}</button>
                    <button className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700" onClick={() => {
                      if (!confirm(t('Delete this step?', 'Share wannan mataki?'))) return
                      patch(d => { d.nodes = d.nodes.filter(n => n.id !== sel.id); return d }); setSelNode(null)
                    }}>{t('Delete', 'Share')}</button>
                    <button className={btn} onClick={() => { resetChat(); setTab('test') }}>💬 {t('Test', 'Gwada')}</button>
                  </div>
                </div>
              )}
            </aside>
          </div>
        )}

        {tab === 'test' && (
          <div className="animate-fade-up grid gap-5 lg:grid-cols-[24rem_1fr]">
            <section className="mx-auto w-full max-w-sm">
              <div className="overflow-hidden rounded-[2rem] border-4 border-stone-900 bg-[#e7dfd3] shadow-2xl">
                <div className="flex items-center gap-3 bg-[#075e54] px-4 py-3 text-white">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-emerald-200 text-lg" aria-hidden>🤖</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{data.bot.name}</p>
                    <p className="text-xs text-emerald-100">{typing ? t('typing…', 'yana rubutu…') : t('online · rule-based demo', 'a kan layi · demo')}</p>
                  </div>
                  <button className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold hover:bg-white/25" onClick={() => resetChat()}>↺ {t('Restart', 'Sake farawa')}</button>
                </div>
                <div ref={chatRef} className="h-[26rem] space-y-2 overflow-y-auto px-3 py-3" aria-live="polite">
                  {msgs.map((m, i) => (
                    <div key={i} className={`flex ${m.from === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-line shadow-sm ${m.from === 'user' ? 'rounded-br-md bg-[#d9fdd3]' : 'rounded-bl-md bg-white'}`}>
                        {m.text.split(/(https:\/\/wa\.me\/\S+)/g).map((part, j) =>
                          part.startsWith('https://wa.me/')
                            ? <a key={j} href={part} target="_blank" rel="noreferrer" className="font-medium break-all text-emerald-700 underline">{part}</a>
                            : <span key={j}>{part}</span>)}
                        {m.intent && <p className="mt-1 text-right text-[10px] text-stone-400">{m.intent}</p>}
                      </div>
                    </div>
                  ))}
                  {typing && <div className="flex"><div className="rounded-2xl rounded-bl-md bg-white px-4 py-2.5 text-sm text-stone-400 shadow-sm">● ● ●</div></div>}
                </div>
                {quick.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto px-3 pb-2">
                    {quick.map(q => <button key={q} onClick={() => send(q)} className="shrink-0 rounded-full border border-emerald-700/30 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 shadow-sm hover:bg-emerald-50">{q}</button>)}
                  </div>
                )}
                <form className="flex gap-2 bg-[#f0ebe3] p-2.5" onSubmit={e => { e.preventDefault(); send() }}>
                  <input className="min-w-0 flex-1 rounded-full border border-stone-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500"
                    placeholder={t('Type as a customer… e.g. "nawa ne?"', 'Rubuta kamar abokin ciniki… misali "nawa ne?"')}
                    value={draft} maxLength={1000} onChange={e => setDraft(e.target.value)} aria-label="Test message" />
                  <button className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#075e54] text-lg text-white hover:bg-[#064e46]" aria-label="Send">➤</button>
                </form>
              </div>
              <p className="mt-3 text-center text-xs text-stone-500">{t('The simulator really answers by your rules: keywords, buttons, catalog numbers and the order flow (item → quantity → name → address).', 'Simulator ɗin yana amsawa da dokokinka: kalmomi, maɓallai, lambobin katalog da tsarin oda.')}</p>
            </section>

            <section className="space-y-5">
              <div className="rounded-3xl bg-white p-5 shadow-sm">
                <h3 className="font-bold">🧪 {t('Try these test conversations', 'Gwada waɗannan tattaunawa')}</h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  {['Sannu!', 'Hello', 'Nawa ne farashin kaya?', 'Show me the catalog', 'Ina son yin oda', 'How do I pay?', 'Yaya zan biya?', 'Do you deliver?', 'Kuna isarwa?', 'Talk to a human', 'Magana da mutum', '1', 'xyzzy nonsense'].map(p => (
                    <button key={p} className={btnGhost} onClick={() => send(p)}>{p}</button>
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                  {[
                    [session.stats.messages, t('messages', 'saƙonni')],
                    [session.stats.matched, t('matched', 'an gane')],
                    [session.stats.fallbacks, t('fallbacks', 'ba a gane ba')],
                    [session.stats.handoffs, t('handoffs', 'zuwa mutum')],
                  ].map(([v, l]) => (
                    <div key={String(l)} className="rounded-2xl bg-stone-50 p-3"><p className="text-xl font-extrabold text-emerald-800">{v}</p><p className="text-[11px] text-stone-500">{l}</p></div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button className={btn} disabled={msgs.length < 2} onClick={() => {
                    patch(d => { d.tests.unshift({ id: uid(), name: `Test ${new Date().toLocaleString()}`, createdAt: new Date().toISOString(), messages: msgs.map(m => ({ from: m.from, text: m.text })) }); d.tests = d.tests.slice(0, 50); return d })
                    setToast(t('Test conversation saved ✓', 'An adana gwajin ✓'))
                  }}>💾 {t('Save this conversation', 'Adana wannan tattaunawa')}</button>
                  <button className={btnGhost} onClick={() => download('hausabot-transcript.txt', msgs.map(m => `${m.from === 'user' ? 'Customer' : data.bot.name}: ${m.text}`).join('\n\n'), 'text/plain')}>⬇ {t('Transcript', 'Rubutun tattaunawa')}</button>
                </div>
              </div>

              <div className="rounded-3xl bg-white p-5 shadow-sm">
                <h3 className="font-bold">🗂️ {t('Saved test conversations', 'Gwajin da aka adana')} ({data.tests.length})</h3>
                {!data.tests.length && <p className="mt-2 text-sm text-stone-500">{t('None yet — chat with the bot, then save the conversation.', 'Babu tukuna — yi magana da bot, sannan adana.')}</p>}
                <div className="mt-3 space-y-2">
                  {data.tests.map(test => (
                    <details key={test.id} className="rounded-2xl border border-stone-100 bg-stone-50 p-3">
                      <summary className="cursor-pointer text-sm font-semibold">{test.name} <span className="font-normal text-stone-400">· {test.messages.length} {t('messages', 'saƙonni')}</span></summary>
                      <div className="mt-2 space-y-1.5 text-sm whitespace-pre-line">
                        {test.messages.map((m, i) => <p key={i} className={m.from === 'user' ? 'text-stone-800' : 'text-emerald-900'}><strong>{m.from === 'user' ? '🧑' : '🤖'}</strong> {m.text}</p>)}
                      </div>
                      <button className="mt-2 text-sm text-rose-600 hover:underline" onClick={() => patch(d => { d.tests = d.tests.filter(x => x.id !== test.id); return d })}>{t('Delete', 'Share')}</button>
                    </details>
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}

        {tab === 'templates' && (
          <div className="animate-fade-up">
            <h2 className="text-lg font-extrabold">▦ {t('EN/Hausa shop templates', 'Samfuran shago EN/Hausa')}</h2>
            <p className="mt-1 text-sm text-stone-500">{t('Each template includes welcome, menu, catalog, order, payment, FAQ and human-handoff steps — sample data you edit. Applying replaces the current bot.', 'Kowane samfuri yana da barka da zuwa, menu, katalog, oda, biya, FAQ da magana da mutum — bayanan misali da za ka gyara.')}</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {TEMPLATES.map(tpl => (
                <article key={tpl.id} className="flex flex-col rounded-3xl bg-white p-5 shadow-sm transition hover:shadow-md">
                  <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-3xl" aria-hidden>{tpl.icon}</span>
                  <h3 className="mt-3 font-bold">{t(tpl.nameEn, tpl.nameHa)}</h3>
                  <p className="mt-1 flex-1 text-sm text-stone-500">{t(tpl.descEn, tpl.descHa)}</p>
                  <p className="mt-2 text-xs text-stone-400">{t('Sample catalog from', 'Katalog na misali daga')} {money(Math.min(...tpl.make().catalog.map(c => c.price)))}</p>
                  <button className={`${btn} mt-3`} onClick={() => applyTemplate(tpl.id)}>{t('Use template', 'Yi amfani da samfurin')}</button>
                </article>
              ))}
            </div>
          </div>
        )}

        {tab === 'launch' && (
          <div className="animate-fade-up space-y-5">
            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <h3 className="font-bold">📊 {t('Analytics', 'Bincike')} <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">{t('DEMO DATA', 'BAYANAN DEMO')}</span></h3>
              <p className="mt-1 text-sm text-stone-500">{t('Illustrative demo numbers only — this offline studio does not track real customers. Your live webhook can log real events later. Local test stats below are real, from this device.', 'Lambobin demo ne kawai — wannan studio ba ya bin ainihin abokan ciniki. Lambobin gwaji na ƙasa ainihi ne, daga wannan na’ura.')}</p>
              <div className="mt-4 flex h-32 items-end gap-2" role="img" aria-label="Demo weekly conversations chart">
                {[42, 58, 51, 73, 66, 89, 77].map((v, i) => (
                  <div key={i} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-[11px] font-bold text-emerald-800">{v}</span>
                    <div className="w-full rounded-t-lg bg-gradient-to-t from-emerald-700 to-teal-400" style={{ height: `${v}%` }} />
                    <span className="text-[10px] text-stone-400">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ['512', t('demo chats / week', 'demo chats / mako')],
                  ['68%', t('demo resolved by bot', 'demo bot ya warware')],
                  ['14%', t('demo human handoff', 'demo zuwa mutum')],
                  [`${data.tests.length} · ${session.stats.messages}`, t('saved tests · msgs this session', 'gwaji · saƙonnin yanzu')],
                ].map(([v, l]) => (
                  <div key={l} className="rounded-2xl bg-stone-50 p-3 text-center"><p className="text-lg font-extrabold text-emerald-800">{v}</p><p className="text-[11px] text-stone-500">{l}</p></div>
                ))}
              </div>
            </section>

            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <h3 className="font-bold">⬇ {t('Export bot & starter code', 'Fitar da bot da code')}</h3>
              <p className="mt-1 text-sm text-stone-500">{t('Your flow, FAQs and catalog are baked into the starter. Tokens stay in environment variables — never in code or chat.', 'Tsarinka, FAQ da katalog suna cikin code ɗin. Token yana cikin environment variables — ba a cikin code ko chat ba.')}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className={btn} onClick={() => download('hausabot-config.json', JSON.stringify(botConfig(data), null, 2))}>⬇ {t('Bot config JSON', 'Config JSON')}</button>
                <button className={btnGhost} onClick={() => download('hausabot-webhook.mjs', nodeStarter(data), 'text/javascript')}>⬇ Node.js webhook (.mjs)</button>
                <button className={btnGhost} onClick={() => download('hausabot-webhook-main.go', goStarter(data), 'text/plain')}>⬇ Go webhook (main.go)</button>
                <button className={btnGhost} onClick={async () => { await navigator.clipboard.writeText(JSON.stringify(botConfig(data), null, 2)).catch(() => {}); setToast(t('Config copied ✓', 'An kwafi config ✓')) }}>⧉ {t('Copy config', 'Kwafi config')}</button>
              </div>
              {errors > 0 && <p className="mt-3 text-sm text-rose-600">⚠ {errors} {t('flow error(s) — fix them in the Flow tab before launching.', 'kuskuren tsari — gyara su a Flow kafin farawa.')}</p>}
            </section>

            <section className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-3xl bg-white p-5 shadow-sm">
                <h3 className="font-bold">✈️ {t('Telegram setup (BotFather)', 'Saitin Telegram (BotFather)')}</h3>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-stone-700">
                  <li>{t('Open Telegram, search for the official', 'Buɗe Telegram, nemi na hukuma')} <strong>@BotFather</strong> {t('(blue tick) and tap Start.', '(alamar shuɗi) ka danna Start.')}</li>
                  <li>{t('Send', 'Aika')} <code className="rounded bg-stone-100 px-1">/newbot</code>, {t('choose a display name, then a username ending in', 'zaɓi suna, sannan username mai ƙarewa da')} <code className="rounded bg-stone-100 px-1">bot</code>.</li>
                  <li>{t('BotFather gives you a token. Keep it secret — store it only as an environment variable on your server.', 'BotFather zai ba ka token. Boye shi — adana shi a environment variable na server kawai.')}</li>
                  <li>{t('Deploy the exported Node/Go starter on any small server, then set the webhook:', 'Sanya code ɗin da ka fitar a ƙaramin server, sannan sa webhook:')} <code className="block rounded bg-stone-100 px-2 py-1 break-all">https://api.telegram.org/bot&lt;TOKEN&gt;/setWebhook?url=https://YOUR-DOMAIN/webhook</code></li>
                  <li>{t('Message your bot “Sannu” and check it replies. Put its t.me link on your shop page and receipts.', 'Aika wa bot ɗinka “Sannu” ka tabbatar ya amsa. Sa hanyar t.me a shafinka da rasit.')}</li>
                </ol>
              </div>
              <div className="rounded-3xl bg-white p-5 shadow-sm">
                <h3 className="font-bold">🟢 {t('WhatsApp: official API or manual links', 'WhatsApp: API na hukuma ko hanyoyin hannu')}</h3>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-stone-700">
                  <li><strong>{t('Manual wa.me links (free, no API):', 'Hanyoyin wa.me na hannu (kyauta, babu API):')}</strong> {t('share links like the one in Studio; the customer taps and sends. Perfect for starting out.', 'raba hanyoyi kamar na Studio; abokin ciniki yana dannawa ya aika. Ya dace da farawa.')}</li>
                  <li><strong>{t('Official WhatsApp Business Platform (Cloud API):', 'WhatsApp Business Platform na hukuma (Cloud API):')}</strong> {t('create a Meta developer app, add WhatsApp, verify your business number, and point its webhook at the exported starter. Conversation pricing is set by Meta — check current rates before launching.', 'ƙirƙiri app na Meta, ƙara WhatsApp, tabbatar da lambarka, ka haɗa webhook da code ɗin. Meta ce ke sa farashi — duba farashin yanzu kafin farawa.')}</li>
                  <li className="text-rose-700"><strong>{t('Never use unofficial automation', 'Kada ka yi automation marar hukuma')}</strong> {t('(browser bots, bulk senders, “free API” hacks). It breaks WhatsApp rules and can get your number banned permanently.', '(bot na browser, masu aika da yawa). Yana karya dokokin WhatsApp kuma zai iya sa a rufe lambarka har abada.')}</li>
                  <li>{t('Keep a human handoff in every flow, and confirm payment details personally before customers pay.', 'Ka bar magana da mutum a kowane tsari, ka tabbatar da bayanan biya da kanka kafin abokan ciniki su biya.')}</li>
                </ul>
              </div>
            </section>

            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <h3 className="font-bold">✅ {t('Launch checklist', 'Jerin farawa')}</h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {[
                  ['profile', t('Bot profile & phone number are mine (not sample)', 'Bayanan bot da lamba nawa ne (ba misali ba)')],
                  ['flow', t('Flow checks pass (no errors)', 'Duban tsari ya wuce')],
                  ['test', t('Tested EN + Hausa conversations, saved one', 'Na gwada EN + Hausa, na adana ɗaya')],
                  ['catalog', t('Catalog prices are current', 'Farashin katalog na yanzu ne')],
                  ['handoff', t('Human handoff reaches a real person', 'Magana da mutum tana isa ainihin mutum')],
                  ['export', t('Exported config + starter code, backed up', 'Na fitar da config + code, na adana')],
                  ['token', t('Tokens only in server environment variables', 'Token a environment variables kawai')],
                  ['official', t('Using Telegram Bot API / official WhatsApp API / manual links only', 'Ina amfani da API na hukuma / hanyoyin hannu kawai')],
                ].map(([id, label]) => (
                  <label key={id} className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-stone-100 bg-stone-50 p-3 text-sm">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-700" checked={!!data.checklist[id]}
                      onChange={e => patch(d => { d.checklist[id] = e.target.checked; return d })} />
                    <span className={data.checklist[id] ? 'text-stone-400 line-through' : ''}>{label}</span>
                  </label>
                ))}
              </div>
            </section>

            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <h3 className="font-bold">💾 {t('Your data (full export / import)', 'Bayananka (fitarwa / shigo da shi)')}</h3>
              <p className="mt-1 text-sm text-stone-500">{t('Everything lives in this browser only. Export a backup before switching phones. Imports are validated and size-limited (2 MB).', 'Komai yana wannan browser kawai. Fitar da kwafi kafin sauya waya. Ana duba shigo da shi, iyaka 2 MB.')}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className={btn} onClick={() => download('hausabot-studio-backup.json', JSON.stringify(data, null, 2))}>⬇ {t('Export full backup', 'Fitar da cikakken kwafi')}</button>
                <button className={btnGhost} onClick={() => fileRef.current?.click()}>⬆ {t('Import backup / config', 'Shigo da kwafi / config')}</button>
                <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label="Import file"
                  onChange={e => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = '' }} />
                <button className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700"
                  onClick={() => { if (confirm(t('Reset to sample data? Export first if needed.', 'Koma bayanan misali?'))) { const d = sampleData(); setData(d); setSelNode(null); resetChat(d) } }}>
                  ↺ {t('Reset to sample', 'Koma misali')}
                </button>
              </div>
            </section>
          </div>
        )}

        <footer className="mt-10 text-center text-xs text-stone-500">
          HausaBot Studio · {t('Built by', 'Wanda ya gina:')} Ahmad Nasir Sadiq, MercuReal Tech Solutions, Kano, Nigeria · MIT · {t('Offline PWA — add to home screen', 'PWA — ƙara a home screen')}
        </footer>
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(0,0,0,.08)] backdrop-blur md:hidden" aria-label="Main">
        <div className="grid grid-cols-5">
          {tabs.map(x => (
            <button key={x.id} onClick={() => setTab(x.id)} className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${tab === x.id ? 'text-emerald-800' : 'text-stone-400'}`}>
              <span className={`grid h-7 w-12 place-items-center rounded-full text-base ${tab === x.id ? 'bg-emerald-100' : ''}`} aria-hidden>{x.icon}</span>
              {t(x.en, x.ha)}{x.id === 'flow' && errors > 0 ? ' ⚠' : ''}
            </button>
          ))}
        </div>
      </nav>

      {toast && <div className="fixed inset-x-4 bottom-24 z-40 mx-auto max-w-md rounded-2xl bg-stone-900 px-4 py-3 text-center text-sm font-medium text-white shadow-2xl md:bottom-8" role="status">{toast}</div>}
    </div>
  )
}
