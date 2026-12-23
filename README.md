# SmartestState

## Cloudflare Workers and D1

Connect this repository to **Cloudflare Workers** with the repository root as the build directory. Use Node.js 24. The Worker serves the frontend and the multiplayer API from the same origin.

1. Keep the D1 binding named `DB` and the database name `smarteststate`. Wrangler 4.176.0 resolves the database by name or provisions it on first deploy. Leave `database_id` absent unless specifying a real database UUID. The build token needs D1 read/write and Worker deployment access.
2. Set the build command to `npm run build` and deploy command to `npx wrangler deploy`. The first API or health request checks the schema and creates missing launch tables and indexes in a single batch. Existing rows are preserved. Apply future schema changes separately using `npx wrangler d1 migrations apply DB --remote` before deploying code that depends on them.
3. Check `/health` for a successful database response, then connect the custom domain from the Worker settings.

The Worker uses D1 and HTTP polling. The build combines shared assets from `public/`, browser overrides in `cloudflare/client/`, the multilingual quiz bank and `cloudflare/service.mjs`. The generated bundle is ignored by Git. For local Worker testing run `npx wrangler d1 migrations apply DB --local` and `npx wrangler dev`. Guest profiles are separate per origin. The local campaign CLI below manages only the local SQLite database. Hosted campaigns and enquiries use D1.

## Local Node.js and WebSocket version

Use Node.js 24 and npm. Run `npm ci` followed by `npm start`. Open http://127.0.0.1:3000 and select a region. For a live match, use two separate browser profiles (or a normal and private window) with different regions.

Run `npm test` with Google Chrome installed. Browser tests use port 39843 and a temporary database.

## Game rules

- A guest chooses a region, remembered locally in that browser. Online counts connected tabs.
- Each player gets 15 seconds per question. Correct answers earn 100 points plus a linear speed bonus up to 50, timed on the server. The server sends correct answers only when the round closes.
- The server draws five questions per match.
- Only completed random live games count toward state rankings. Ratings start at 1500 and use Elo with K of 32 and a divisor of 400. Accuracy is correct answers divided by all questions, including timeouts. Regions without games appear below ranked teams.

## Hosting

One Node process serves static files and WebSockets together. Set HOST and PORT for your host. Forward WebSocket upgrades on /live and use TLS for public traffic. Set DB_FILE to a writable persistent file or mount the default scores.sqlite. Matchmaking and active games live in memory, so a restart interrupts games. Keep public/regions.json in its existing order because array indexes are database keys.

Before a public competition, add abuse controls and a policy for abandoned matches. Guests can change regions, create new browser profiles or leave before a loss. The app does not verify physical location. Review the illustrative boundaries and dataset permissions before publishing.

Map geometry was simplified from [COVID19India’s India TopoJSON](https://github.com/covid19india/covid19india-react/blob/master/public/maps/india.json). City markers are decorative. The locally served Lucide icons and Plus Jakarta Sans font include their licenses under public/.


## Profiles and friends

- Select the avatar in the header to edit your display name and avatar or review all-mode totals and the latest eight completed games. Opponents see the nickname and avatar. The SQLite database keeps the full match history. An HttpOnly guest cookie links this browser to its profile for a year, renewed on visits. Clearing cookies loses access. There is no login or recovery yet.
- Use **Play a friend** to create a single-use invitation. Keep the waiting screen open. The other player can use the link or the 10-character code within ten minutes. Both players may select the same region. Rooms close on disconnect or restart.
- Both players must opt in to a rematch. Practice, friend games and rematches affect personal stats only. Interrupted matches are excluded.
- Share a result or statistics as text, using the clipboard, WhatsApp, X or the device share sheet where available. Shared game summaries omit the opponent's nickname.
- A localhost link only works on the host computer. For private network testing use `HOST=0.0.0.0 npm start` on a trusted network and open the host's LAN address on both devices. For Internet invitations use a public HTTPS origin. Proxies must preserve Host and forward the original scheme.

## Phase 3

English, Hindi and Marathi share answer positions. The selector remembers the language on this device. Region search supports names in all three languages. Some secondary account messages and sharing templates are still in English.

The bank retains all 1,338 entries in `cds.json`. Play live excludes the CDS source in Random, topic games, automatic practice and subsequent rematches. Private friend games and standalone practice retain access to the full bank, including the original 50 questions and 16,105 entries in `pandey.json` plus 159 additional questions in `pandey-markdown.json`. The supplement records one-based Markdown question and answer key lines. The General Studies supplement in `general-studies.json` adds 1,706 keyed questions. A further 1,063 recovered records in `general-studies-review.json` use the PDF page and key page in place of Markdown line numbers. Chapter and question number identify each record across both files. The reviewed set includes repaired tables, diagrams converted to text and corrections where the explanations supported a different choice. Keep all banks outside `public/`. The Pandey records include the PDF page and question number. Their answers follow the printed keys. The source material may contain outdated facts or errors. Each entry stores four choices and a zero-based answer index. The server shuffles answer positions except where the text refers to their order. It prioritizes fresh prompts and distinct topics. Topic labels are internal. A match involving Hindi or Marathi uses only questions with translations. The Daily Cup uses the same multilingual deck for everyone on each date.

Add a matching line to translations.txt when editing questions.js. Each line has Hindi and Marathi prompts, then four options in the English source order. Separate Hindi and Marathi variants with a slash. Numeric options and chemical symbols can use the English defaults.

Play live searches a single queue for up to five seconds. If no eligible player from another region joins, the server starts an unranked practice game against a named computer opponent. The simulated opponent has no guest account or ranking ID. The first question opens as soon as the five-second search ends. The heading reads “Practice match”. The scoreboard pairs the fictional opponent’s first name with a real Indian state other than the player’s. This association exists only in the interface and never enters state rankings. Results and history identify simulated matches. Only the human’s personal practice history and stats can change. The retry button searches for a live player again. The eight achievement counters are derived from saved results and completed tournament entries. Perfect games and win streaks include practice.

The Daily Cup rotates through the six categories. Opening the tournament shows today’s or yesterday’s top 20 positions plus your own. Refresh by selecting Today. The server stores a single deck per Indian calendar day and reserves one entry per guest profile at the start. Leaving consumes the attempt. A game started before midnight can finish on the prior day’s board. Points determine placement, correct answers break score ties, and exact ties share a rank. Cup entries are separate from head-to-head stats and state Elo. Guest cookies do not prevent multiple profiles per person.

## Phase 4 · Direct sponsorships

The game has four independently bookable slots. The default site shows an enquiry button when no homepage partner is booked. It has no external advertising scripts. Run `SPONSOR_DEMO=1 DB_FILE=:memory: PORT=3904 npm start` to preview fictional campaigns on http://127.0.0.1:3904. This preview discards data on shutdown. Demo clicks open the enquiry form and do not generate paid delivery counts.

| Slot | Placement |
| --- | --- |
| partner | Brand beside the homepage controls. The arrow uses the CTA as its accessible label. |
| banner | Text advertisement above national rankings |
| result | Completed head-to-head or practice game results |
| cup | Branded Daily Cup standings, results and shared title |

### Operator workflow

Run these commands from the project directory with the same DB_FILE as the game. The operator tools run locally without a public admin endpoint. Keep the database, lead details, and negotiated fees private.

1. Run `npm run partners -- leads` to review enquiries. No email is sent automatically. Track follow-up with `npm run partners -- status 1 contacted`. Valid states are new, contacted, booked, and closed. Use `npm run partners -- forget 1` to permanently remove a lead.
2. Copy [campaign.example.json](campaign.example.json) to a private file outside public/. Replace all example content. Use an approved HTTPS destination, a brand of up to 40 characters, headline of up to 84, CTA of up to 28 and inclusive IST dates. Fee is the agreed flat fee in whole INR for the booking. Brand initials supply the monogram. For a cup use the tournament name as the headline.
3. Run `npm run partners -- book my-campaign.json` to activate or schedule. Booking the same slot on overlapping dates is blocked. Use separate bookings and allocate the fee across them for packages. Schedule a cup before its day starts for full coverage. Sponsors cannot modify questions, scoring, ranking or eligibility.
4. Use `npm run partners -- pause 1` or `npm run partners -- resume 1`. Paused dates remain reserved. Active homepages refresh inventory every minute. Open results and in-progress cup attempts retain their original creative.
5. Use `npm run partners -- received 1 2500` to record the **cumulative** amount received manually for campaign 1. This does not charge a customer, send an invoice, or verify a transfer.
6. Use `npm run partners -- report` for totals or `npm run partners -- report 1` for the daily breakdown. Replace 1 with the booking ID.

Views require at least half the placement visible for one continuous second in a visible tab. Views and clicks each count once per campaign, guest cookie and IST day. A visitor can click before the view threshold, so the click-to-view percentage can exceed 100%. The report also shows server-recorded cup starts and finishes attributed to the start day. Browser event counts are indicative and unaudited. Daily deduplication hashes are cleared on the next day's measurement. Enquiries are stored until removed. No payment gateway or third-party ad network is connected.

### Google sign-in and result chat

The deployed Cloudflare Worker reads the public `GOOGLE_CLIENT_ID` binding.
Create a Web application in [Google Auth Platform](https://console.cloud.google.com/auth/clients).
Register the exact HTTPS origin under Authorized JavaScript origins, without a path.
Add each future custom domain separately. The Google Identity Services popup does
not require a redirect URI or client secret. The public client ID is configured in the
`vars` section of `wrangler.jsonc`. Only a public ID belongs there.
Use the Worker build for testing this feature. The standalone
Node WebSocket development server supports guest play only.

Two signed-in participants can exchange messages on a completed live or friend
match for up to ten minutes. Rematches reset the conversation. The first verified sign-in moves the guest record, recent eight matches and Cup entries to a persistent account keyed by Google's hashed subject. Older authenticated sessions upgrade on initialization. Later devices load that account without merging their separate guest records. Sign-out ends just the local session. Language remains device-specific. The Worker initializes the
additional D1 tables on first use. Local Worker tests simulate Google's public
key endpoint. Verify a real popup and two accounts after configuration.
