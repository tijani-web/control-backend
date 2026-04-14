# CONTROL Backend — Stripe Payment Server

Handles payment intents and subscription management for the CONTROL Android app.

## Setup

1. Copy `.env.example` to `.env` and fill in your Stripe keys:

```bash
cp .env.example .env
```

2. Install dependencies:

```bash
npm install
```

3. Start the server:

```bash
npm start
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/create-payment-intent` | Creates a Stripe PaymentIntent |
| POST | `/api/webhook` | Handles Stripe webhook events |
| GET | `/api/subscription-status?userId=xxx` | Checks subscription status |

## Stripe Test Card

Use the test card `4242 4242 4242 4242` with any future expiry and any CVC.

## Deployment

Deploy to **Render**, **Railway**, or any Node.js host. After deploying, update `BASE_URL` in:

```
app/src/main/java/com/control/data/repository/PaymentRepository.kt
```

## Webhook Setup

1. Go to [Stripe Dashboard → Webhooks](https://dashboard.stripe.com/test/webhooks)
2. Add endpoint: `https://your-server.com/api/webhook`
3. Listen for: `payment_intent.succeeded`, `payment_intent.payment_failed`
4. Copy the webhook secret to your `.env` file
