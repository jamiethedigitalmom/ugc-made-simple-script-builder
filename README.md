# UGC Made Simple Script Builder

Buyers paste a product link from any online store, pick a style, and get a script they can film. They don't need a login or a Claude/ChatGPT account. The site runs on your own Claude API key, and you pay per script.

## How it works

1. **Link cleanup** (`lib/links.js`): takes whatever people paste (share text, tracking codes, no `https://`, short links like `a.co`, `amzn.to`, `bit.ly` or LTK) from any store and turns it into a clean product link. It only ever opens public web pages.
2. **Reading the listing** (`lib/listing.js`): first a quick direct read of the page (Amazon and Walmart have their own readers; other stores are read from the product details they publish for search engines). If the store blocks that, Claude opens the page with its web tools, or searches for that exact product. If it still can't confirm the exact product, the buyer is asked for a screenshot. It never guesses.
3. **Writing** (`lib/prompt.js`): Claude writes the script from the listing facts and the buyer's optional notes. **All the voice and quality rules are in this one file**, including the hook rules, banned openers, the truth rules, and the toddler-boots benchmark. Edit the wording there to change how scripts sound.

## Put it online (about 15 minutes, free hosting)

1. **Get a Claude API key.** Go to console.anthropic.com, sign up, add a payment method under Billing, then create a key under API Keys. Under Limits, **set a monthly spend limit** (for example $50) so nothing surprises you.
2. **Put this folder on GitHub.** Create a new repository and upload these files (skip `node_modules`).
3. **Deploy on Vercel.** Sign up at vercel.com with GitHub, click "Add New → Project", pick the repository, and click Deploy.
4. **Add your key.** In Vercel, open the project, then go to Settings → Environment Variables. Add `ANTHROPIC_API_KEY` with your key as the value, then redeploy (Deployments → ⋯ → Redeploy).
5. **Test it on your phone, signed out**, using real product links from a few different stores before you switch your Beacons link.
6. Optional: under Settings → Domains you can use your own web address.

### Optional settings (Vercel → Environment Variables)

| Name | What it does |
|---|---|
| `ACCESS_CODE` | If set, buyers enter this code once per device. Put it in your Beacons delivery email. It stops a leaked link from spending your credit. Leave it unset for no code. |
| `SCRIPTS_PER_DAY` | Most scripts one person can make in 24 hours (default 20). |
| `WRITER_MODEL` | Which Claude model writes scripts. Default `claude-sonnet-5-5`. Use `claude-opus-5-5` for top quality at higher cost. |
| `WRITER_EFFORT` | How hard it thinks: `low`, `medium` (default) or `high`. Higher costs more. |
| `MOCK_SCRIPTS` | Set to `1` to show a sample script without calling Claude, for previewing the design. |

## Cost

Each script costs about 3–5¢ in API usage. The cheapest model (Claude Haiku 5.5) reads the listing, and Claude Sonnet 5.5 writes the script. For example, 60 buyers making 20 scripts a month each comes to roughly $40–60. You'll see the actual numbers in the Anthropic Console under Usage.

Want the most polished writing and don't mind paying 3–5× more? Set `WRITER_MODEL` to `claude-opus-5-5` (see the table above). You can switch back any time.

## Running it on a computer

```bash
npm install
MOCK_SCRIPTS=1 npm run dev     # design preview, no API cost
ANTHROPIC_API_KEY=sk-... npm run dev   # real scripts
npm test                       # link-cleanup tests
```
