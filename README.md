# UGC Made Simple Script Builder

Buyers paste an Amazon or Walmart link, pick a style, and get a script they can film. They don't need a login or a Claude/ChatGPT account. The site runs on your own Claude API key, and you pay per script.

## How it works

1. **Link cleanup** (`lib/links.js`): takes whatever people paste (share text, tracking codes, no `https://`, `a.co` / `amzn.to` / `walmrt.us` short links) and turns it into a clean product link.
2. **Reading the listing** (`lib/listing.js`): first a quick direct read of the page. If the store blocks that, Claude opens the page with its web tools, or searches for that exact product ID. If it still can't confirm the exact product, the buyer is asked for a screenshot. It never guesses.
3. **Writing** (`lib/prompt.js`): Claude writes the script from the listing facts and the buyer's optional notes. **All the voice and quality rules are in this one file**, including the hook rules, banned openers, the truth rules, and the toddler-boots benchmark. Edit the wording there to change how scripts sound.

## Put it online (about 15 minutes, free hosting)

1. **Get a Claude API key.** Go to console.anthropic.com, sign up, add a payment method under Billing, then create a key under API Keys. Under Limits, **set a monthly spend limit** (for example $50) so nothing surprises you.
2. **Put this folder on GitHub.** Create a new repository and upload these files (skip `node_modules`).
3. **Deploy on Vercel.** Sign up at vercel.com with GitHub, click "Add New → Project", pick the repository, and click Deploy.
4. **Add your key.** In Vercel, open the project, then go to Settings → Environment Variables. Add `ANTHROPIC_API_KEY` with your key as the value, then redeploy (Deployments → ⋯ → Redeploy).
5. **Test it on your phone, signed out**, using real Amazon and Walmart links before you switch your Beacons link.
6. Optional: under Settings → Domains you can use your own web address.

### Optional settings (Vercel → Environment Variables)

| Name | What it does |
|---|---|
| `ACCESS_CODE` | If set, buyers enter this code once per device. Put it in your Beacons delivery email. It stops a leaked link from spending your credit. Leave it unset for no code. |
| `SCRIPTS_PER_HOUR` | Most scripts one person can make per hour (default 20). |
| `MOCK_SCRIPTS` | Set to `1` to show a sample script without calling Claude, for previewing the design. |

## Cost

Each script costs roughly 10–30¢ in API usage. The higher end is when a store blocks the quick read and Claude has to open the page itself. You'll see the actual numbers in the Anthropic Console under Usage. To cut cost, change `effort: "high"` to `"medium"` in `api/generate.js`.

## Running it on a computer

```bash
npm install
MOCK_SCRIPTS=1 npm run dev     # design preview, no API cost
ANTHROPIC_API_KEY=sk-... npm run dev   # real scripts
npm test                       # link-cleanup tests
```
