# Decisions

## Built and skipped

**Built:** everything in sections 3.1 to 3.6 of the brief, with a Stripe integration and a mock gateway behind one interface.

**Skipped, and why**

| Skipped | Reason |
|---|---|
| Changing a website's URL | Run history belongs to one address. Mixing two sites in one score chart would mislead, so the user adds a second website instead. |
| Email verification on sign-up | Email is mocked by default, so it would block a reviewer. Listed as a gap in SECURITY.md. |
| Invoices and refunds | The gateway already has them. |
| Deleting old reports | Not needed at this size. It is an early step in the scaling plan below. |
| Rendering pages in a browser | A headless browser doesn't fit in a free host's memory. The crawler sees the HTML the server sends, and the report says so when a page looks empty. |

**Not verified:** the Stripe code is tested with signed webhook payloads and a stubbed Stripe API. It has not been run against a real Stripe test account in this repo.

## Three hardest trade-offs

### 1. The run document is also the queue

BullMQ needs Redis, and Agenda keeps jobs in its own collection next to our run history. In both cases the job and the run are two records that can disagree after a crash.

Here one `AuditRun` document is the queue entry, the lock and the result. "Report saved" and "job finished" are a single atomic update, so they can't disagree.

*Cost:* about 60 lines of queue code to own, and polling every 2 seconds instead of push. MongoDB will also carry less load than Redis would.

### 2. A webhook is a hint, not data

Gateways deliver events late, twice and out of order. Applying each payload as it arrives means an old "active" can undo a newer "cancelled".

So the handler ignores the payload. It takes the subscription ID, asks the gateway for the current state, and stores that. Order no longer matters.

*Cost:* one extra API call per event, and a gateway outage delays the sync until the event is redelivered.

### 3. Refresh token reuse has a 10-second grace period

Strict rotation treats any second use of a token as theft. But two tabs that wake up together will both send the same token, and the user is logged out for nothing.

For 10 seconds after a token is rotated, a second use gets its own new token. After that, reuse revokes the whole session.

*Cost:* a thief who replays a token within those 10 seconds is not noticed at that moment.

## How it works

### Idempotent runs

| Situation | What prevents a duplicate |
|---|---|
| The scheduler runs twice, or crashes after queueing | Unique `runKey` made of the website and its scheduled time. The second insert does nothing. |
| A new slot comes up while an audit is still going | Unique partial index: one unfinished run per website. |
| Two workers want the same run | The claim is one atomic `findOneAndUpdate` that sets a lock token and a 5-minute lease. |
| A worker dies | The lease expires and the run is claimed again. After too many interruptions it is marked failed. |
| A stalled worker wakes up late | It can only write if its lock token is still on the run. |
| A crash during the AI step | The report is saved first and the AI step is a separate stage, so the retry doesn't crawl again. |

**Retries.** Timeouts, network errors, HTTP 429 and 5xx are retried after about 30 seconds and 2 minutes, with jitter. The AI step gets one more try, after about 8 minutes, and honours `Retry-After`. Failures that won't fix themselves, such as an unknown domain, robots.txt or a 403, fail at once with a reason. If the AI step gives up, the run still succeeds with its report.

**Business priority.** A Business job is ranked as if it had been due 10 minutes earlier. It overtakes recent jobs, but not one that has already waited longer than that, so Free users are never starved.

**Downtime.** After an outage each website runs once and returns to its rhythm. Missed slots are skipped, not replayed.

### Token rotation

- The access token is a 15-minute JWT. The refresh token is a random 256-bit value that lasts 30 days, and only its SHA-256 hash is stored.
- Each refresh marks the old token as used in one atomic step and issues a new one in the same family. A family is one login.
- Logout revokes the family. A password reset or a disabled account revokes all of the user's families.
- Both tokens are HttpOnly cookies. The browser calls the API through the Next.js server (`/api/*` is rewritten), so they are first-party cookies even with two hosts.
- Server components can't set cookies, so `proxy.ts` renews an expired session before the page renders.

### Webhook sync

1. Verify the signature over the raw body. Stripe uses its SDK. The mock uses the same scheme: an HMAC of timestamp and body, valid for 5 minutes.
2. Store the event ID under a unique index. If it was already processed, stop.
3. Read the subscription from the gateway and save it, unless a more recent read is already stored.
4. Apply the plan to the user's websites.
5. Mark the event as processed. If any step throws, the gateway gets a 500 and sends the event again. Every step is safe to repeat.

A failed payment sets `past_due` and sends an email. The plan stays until the gateway gives up and cancels.

### Plan changes

**Downgrade.** Example: a Business user with 40 websites moves to Free.

- The oldest active website stays on. The other 39 are paused, never deleted, and their reports stay readable.
- Schedules faster than the new plan allows are slowed to its minimum.
- To audit a different website, the user pauses the active one and resumes the other.

**Upgrade.** Websites paused by a downgrade resume, oldest first. Websites the user paused stay paused. Slowed schedules are not sped up again. The latest report of each website gets AI suggestions without a new crawl.

**Limits** are enforced in the API when a website is added, edited or resumed, and again by the scheduler. "Run audit now" follows the plan's shortest schedule, otherwise it would be a way around it. Failed runs don't count.

## Scoring

Every check returns a value from 0 to 1. Checks on pages return the share of pages that pass, so one bad page out of six costs a sixth. Response time, HTML size and blocking scripts slide from good to poor instead of flipping at a limit. For example, 600 ms or less scores full marks and 2,500 ms or more scores none.

A category score is the weighted average of its checks. The overall score is the weighted average of the categories:

| Category | Weight | Checks, with their weight inside the category |
|---|---|---|
| SEO | 30 | indexable 5, title 4, meta description 3, unique titles 2, sitemap 2, structured data 2, title length 1, canonical 1, robots.txt 1 |
| Speed | 25 | response time 5, HTML size 3, compression 3, blocking scripts 2 |
| Accessibility | 20 | image alt text 4, mobile viewport 3, form labels 2, page language 2, heading order 1 |
| Content | 15 | one H1 per page 3, broken links 3, amount of text 2 |
| Security | 10 | HTTPS 5, insecure resources 2 |

With a PageSpeed key, the Lighthouse score counts for half of Speed.

HTTP status is not a scored check. A homepage that doesn't return a page fails the run, and inner pages that fail are listed in the report and count as broken links.

The weights are a judgement about what usually matters to a business site. They are not calibrated against rankings.

## AI step

- The model gets a condensed report of a few kilobytes, never the HTML.
- Replies are validated. A malformed suggestion is dropped, and an unusable reply is retried.
- The priority shown comes from the severity of the issues a suggestion fixes, not from the model. In testing, a small model called almost everything "high".
- Small models still make mistakes, such as naming the wrong page. The dashboard names the model and shows the measured issues right below. A larger hosted model is recommended for the live site.

## Stack and mocks

The stack is the preferred one: MongoDB, Express, React with Next.js, Node.js.

| Choice | Why | Trade-off |
|---|---|---|
| node-cron with a MongoDB queue | No Redis to host | See trade-off 1 |
| TypeScript | API responses, reports and AI replies have many shapes | A build step for the API |
| API and worker in one process | A free host gives one always-on service | A heavy crawl shares CPU with requests. `RUN_WORKER=false` splits them without code changes. |

| Mock | When | Behaviour |
|---|---|---|
| Payment gateway | `BILLING_PROVIDER=mock` (default) | Has its own data and test cards, and reaches the app only through signed webhooks. It runs the same sync code as Stripe. |
| AI model | `AI_PROVIDER=rules` (default) | One written fix per check. The dashboard says that no AI was used. |
| Email | `SMTP_URL` not set | Reset links and alerts are printed in the API log. |
| PageSpeed | No key | Left out of the report. Invented Core Web Vitals would be worse than none. |

## Scaling to 10,000 users

Assume 8,000 Free users with one website, 1,700 Pro users with 3 websites hourly, and 300 Business users with 10 websites every 15 minutes. That is about 418,000 audits a day, or 5 per second. Measured on real sites, a crawl takes about 5 seconds and a finished run is about 8 KB.

**First bottleneck: the AI step.** It would need about 410,000 model calls a day, far beyond any free tier. The cheapest fix is to skip the call when the issues are the same as in the previous report, which is the normal case for a site audited every 15 minutes. After that, use a paid model with a rate limit shared by all workers.

**Then, in order:**

1. **Storage.** 418,000 runs × 8 KB is about 3.3 GB a day, and an M0 cluster holds 512 MB. Keep full reports for the latest runs and only the scores after that.
2. **Crawling.** 5 per second × 5 seconds is about 25 crawls at once. Move workers to their own processes. The queue already supports any number of them.
3. **Scheduler.** It handles 500 due websites per minute, one at a time. Load plans in bulk, and spread start times so that sites don't all fall due together.
4. **Queue.** MongoDB copes with 5 claims per second. Well above that, move to BullMQ and keep the unique run key.
5. **Rate limits** are counted in memory per process. With several API servers they belong in a shared store.
