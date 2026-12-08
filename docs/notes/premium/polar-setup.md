---
title: Setting up the shop
---

What to click in Polar, and which of its settings the app actually depends on.

Polar is the merchant of record, which is the thing being bought rather than the license API.
A key handed back in return for money is a supply rather than a donation, so EU and UK VAT applies from the first sale with no threshold, and a merchant of record is what makes that somebody else's registration.
Ko-fi is not one, so the same sale there would leave the liability here.

## Sandbox first

The sandbox is a separate installation rather than a test mode, so it needs its own account and its own organization at `sandbox.polar.sh`.
Production tokens do not work there and nothing crosses over.
Test payments take card `4242 4242 4242 4242` with any future expiry and any CVC.

Do the whole of the next section twice: once in the sandbox to walk it end to end, then again in production when it is time to sell.

## The organization

Create it, then copy its id, which is a uuid. That is `VITE_LICENSE_SHOP_ID`.

It names the shop rather than a buyer and is public by design, exactly as both Google client ids in `src/premium/config.ts` are.
Polar requires it on every question precisely so a key from somebody else's shop cannot be redeemed here.

## The product

One-time payment, $14.99.
Not a subscription: the app has no renewal anywhere in it, and `Entitlement` treats an end date as something the shop imposed rather than something it expects.

## The license key benefit

Add a benefit of type License Keys to that product. Four of its settings matter to the code, and two of them will fail silently if they are wrong.

**Prefix: `GREATBOOK`.** Keys then look like `GREATBOOK_<uuid>`. The underscore is the reason `KEY_SHAPE` in `src/premium/license.ts` allows one; a prefix with other punctuation in it would be rejected by `readKey` before the shop is ever asked, and the teacher would be told their key is not a key.

**Expiration: off.** This is a perpetual one-time purchase. `hasExpired` honors whatever the shop sends, so switching this on would quietly start lapsing licenses that were sold as permanent, and `reconfirm` would clear them without asking the shop anything.

**Activation limit: 5.** Enough for a classroom desktop, a laptop, and a reimage or two without support mail. It is the only real limit on a key being passed around, since the shop counts activations and does not care whose they are — which is why a key already used elsewhere reaches a teacher as `allUsedUp` rather than as a mismatch.

**Customer self-deactivation: on.** Settings has a "Remove this key from this computer" control, which calls the customer-portal deactivate endpoint so a teacher who changes laptop frees their own slot. Polar's API reference does not say whether this setting gates that endpoint, so it is switched on rather than tested for. If it turns out not to gate it, nothing is lost: the app clears the license locally whether the shop answers or not, and the cost of the shop not hearing is one slot the owner can free from the dashboard.

Usage quota stays off. Nothing in the app increments usage, and `validate` is called about once a day per teacher.

## The checkout link

Take the product's hosted checkout URL. That is `VITE_LICENSE_BUY_URL`.
It is Polar's own page and never sees this app.

## Codes for testers

A discount, not a special build. The app has no way to turn the paid features on for nothing, and that is deliberate: `tests/premium/no-back-doors.test.tsx` fails if one comes back.

Create a percentage discount of 100%, scoped to this one product, with a maximum number of redemptions, one redemption per customer, and an end date.
A tester checks out for nothing and gets a real key: it activates, it counts its five slots, it validates on the biweekly check, and it can be revoked from the dashboard when the test ends.
The order shows which code was used, which is how every tester key is found again later.

Worth ten minutes in the sandbox before any code goes out: whether a 100%-off _one-time_ checkout skips card entry.
Polar documents that it does for subscriptions and says nothing about one-time payments, and a tester asked for a card on a free order is a bad first impression.

## Running it locally

Copy `.env.example` to `.env.local`, fill in the sandbox organization id, set the API base to `https://sandbox-api.polar.sh`, and paste the sandbox checkout URL.

```
pnpm dev
node scripts/license-walk.mjs http://127.0.0.1:5173/ license.png
```

The walk script reports whether the panel is drawn, whether the buy link is there, and whether the key field correctly stays hidden until a Google account is signed in.
It cannot test a real key, which is the one thing only a sandbox purchase can do: buy the product with the test card, paste the key it emails, and confirm Drive appears in Settings after the reload.

## Going live

Set the same three variables in the web and desktop jobs of `.github/workflows/release.yml`, with the production organization id and no API base.
Until then every release ships with no shop, which is what makes the current builds safe to hand to teachers.

Check before the first real sale: the activation limit is 5, expiration is off, and the app is pointed at `api.polar.sh` rather than the sandbox.
A build pointed at the sandbox would accept sandbox keys and reject every real one.
