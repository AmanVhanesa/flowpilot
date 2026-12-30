# Security

## Measures

**Passwords and sessions**
- Passwords are hashed with argon2id. An unknown email takes as long to reject as a wrong password.
- Access tokens last 15 minutes. Refresh tokens rotate on every use, are stored hashed, and can be revoked. Reusing an old one ends the session.
- Tokens are in HttpOnly, SameSite=Lax cookies, and Secure in production. JavaScript never sees them.
- Password reset tokens are random, stored hashed, valid for 30 minutes and work once. A reset ends all sessions. The reply is the same whether or not the account exists.

**Access**
- Every query for a website or run includes the owner's ID. Someone else's ID gives a 404.
- Admin routes check the role on the server. The user is loaded on every request, so disabling an account works at once.
- Plan limits are enforced in the API and the scheduler.

**Crawling addresses that users type in (SSRF)**
- Only http and https on standard ports, without credentials in the URL.
- Private, loopback, link-local and other non-public addresses are refused. The check runs inside the connection's own DNS lookup, so DNS rebinding can't get around it.
- Redirects are followed by hand and every hop is checked again.
- Time, size and redirect limits apply to every request.
- HTML is parsed in a separate thread with time and memory limits. A page built to hang the parser fails its own audit and nothing else.

**Payments**
- Webhook signatures are verified over the raw body, and old signatures are refused. Processed events are not applied twice.
- Live Stripe keys are refused at startup. Card data never reaches this app when Stripe is used.

**Requests and output**
- Every request body is validated with zod, which also stops MongoDB operators from being injected.
- Writes from another origin are refused, on top of SameSite cookies.
- Login, sign-up, password reset and adding websites are rate limited.
- Text from websites and AI replies is rendered as text, never as HTML. The prompt tells the model to treat it as data, and the reply must match a fixed shape.
- In production the server refuses to start with development secrets.

## Known gaps

- **No email verification.** Someone can sign up with an address that isn't theirs.
- **Sign-up reveals whether an email is registered.** Fixing this needs email verification.
- **An access token outlives logout by up to 15 minutes** if someone copied it before. The same is true after a password reset.
- **Rate limits are per process and per IP and email.** They don't stop someone who uses many emails from one address. `TRUST_PROXY` must match the hosting setup, otherwise the client IP can be wrong or forged.
- **No proof of site ownership.** Anyone can have a public site audited. The limits are a handful of requests per audit, a pause between them, and respect for robots.txt.
- **No Content-Security-Policy** on the frontend beyond blocking frames.
- **No two-factor login and no audit log** of admin actions.
- **Open npm advisories** in the HTML parser that cheerio uses (parse5, domutils, css-what). They are denial-of-service issues without a compatible fix, contained by the separate parser thread.
- **The demo password is public** on purpose, so anyone can change what is in the demo account.
