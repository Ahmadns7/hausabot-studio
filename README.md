# HausaBot Studio 🤖

**A free, offline WhatsApp & Telegram bot builder for small businesses — in English and Hausa.**

Built by **Ahmad Nasir Sadiq / MercuReal Tech Solutions**, Kano, Nigeria. Original code and branding, MIT licensed.

Design your shop's conversation visually on your phone, test it in a chat preview that really answers by your rules, then export the bot config plus ready-to-run webhook starter code. No account, no API fees for the studio itself, and your data never leaves your device unless you export it.

## Features

- **Visual flow builder** — welcome, menu, FAQ, catalog, order, payment-info, human-handoff and message steps, connected by tappable buttons/options, with add / edit / duplicate / reorder / delete.
- **EN/Hausa everywhere** — bilingual UI toggle, bilingual messages, keywords, buttons and catalog; the bot auto-detects the customer's language.
- **Keyword intents** — trigger words per step plus FAQ intents (delivery, hours, location, discounts…), with Hausa diacritic-insensitive matching (ƙ/ɓ/ɗ/ƴ).
- **Chat simulator that actually responds** — rule-based engine with quick replies, intent/confidence labels, and a real order flow: catalog number → quantity → name → delivery address → order summary with a manual `wa.me` send link. Save test conversations and export transcripts.
- **6 shop templates** — retail, restaurant/food, salon & barber, tailor & fashion, pharmacy counter (no medical advice), repairs & services. Sample data is clearly labelled.
- **Flow validation** — missing welcome/handoff/menu, empty EN/Hausa messages, broken option links, unreachable steps, duplicate keywords, empty catalog, invalid phone.
- **Export** — bot config JSON, plus generated **Node.js (zero-dependency)** and **Go (standard-library)** webhook starters with your flow baked in; tokens read from environment variables only.
- **Setup guides** — Telegram via BotFather step-by-step; WhatsApp via manual `wa.me` links (free, no API) or the official WhatsApp Business Platform (Cloud API), with a clear warning against unofficial automation that can get numbers banned.
- **Analytics** — clearly-labelled demo chart plus your real local test stats.
- **Full data export/import** — validated, size-limited (2 MB) JSON backup/restore; imports are rebuilt field-by-field and prototype-pollution keys are rejected.
- **Offline PWA** — installable, mobile-first, works without internet after first load.

## Safety & honesty notes

- **No WhatsApp ban-risk automation.** The studio only creates manual `wa.me` links (the customer taps and sends) and starter code for the *official* Telegram Bot API / WhatsApp Cloud API.
- Sample shops, prices and analytics are labelled sample/demo — edit them to make the bot yours.
- Payment details are never collected by the bot; the payment step tells customers to confirm with you personally before paying.
- All user text is rendered as text (React escaping, no raw HTML injection); imports are validated; generated code embeds config as an escaped JSON literal.

## Run locally

```bash
npm install
npm run dev     # develop
npm test        # node:test suite (intent matching, flow validation, import safety, simulator, starters)
npm run build   # type-check + production build to dist/
```

Stack: React 19, TypeScript, Vite, Tailwind CSS 4. The rule engine lives in `src/lib.ts` (pure, tested); UI in `src/App.tsx`.

## Deploying your bot

1. Build and test your flow, then open **Launch** and download the config + Node or Go starter.
2. **Telegram:** create a bot with the official `@BotFather`, deploy the starter on any small server with `TELEGRAM_TOKEN` set in the environment, and set the webhook to `https://YOUR-DOMAIN/webhook`.
3. **WhatsApp:** start free with manual `wa.me` links, or use the official WhatsApp Business Platform (Cloud API) and point its webhook at the starter. Check Meta's current conversation pricing first.

## License

MIT — see [LICENSE](LICENSE).
