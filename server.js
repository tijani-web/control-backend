require("dotenv").config();
const express = require("express");
const cors = require("cors");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const { createClient } = require("@supabase/supabase-js");

// Initialize Supabase admin client (bypasses RLS to update DB securely from backend)
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

const app = express();

// ─── CORS ────────────────────────────────────────────────────────────────
app.use(cors());

// ─── Stripe webhook needs raw body ───────────────────────────────────────
app.post(
  "/api/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    const sig = req.headers["stripe-signature"];
    let event;

    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        sig,
        process.env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      console.error("⚠️  Webhook signature verification failed:", err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    switch (event.type) {
      case "payment_intent.succeeded": {
        const paymentIntent = event.data.object;
        console.log(
          `✅ PaymentIntent succeeded: ${paymentIntent.id}`,
          `amount: ${paymentIntent.amount}`,
          `currency: ${paymentIntent.currency}`
        );
        
        const userId = paymentIntent.metadata.userId;
        const planType = paymentIntent.metadata.planType;
        
        if (userId) {
          const currentPeriodEnd = new Date();
          // Add 30 days for monthly, 365 for yearly
          if (planType === "yearly") {
            currentPeriodEnd.setDate(currentPeriodEnd.getDate() + 365);
          } else {
            currentPeriodEnd.setDate(currentPeriodEnd.getDate() + 30);
          }

          const { error } = await supabase
            .from('subscriptions')
            .upsert({
              user_id: userId,
              stripe_subscription_id: paymentIntent.id.substring(0, 30),
              plan_type: planType,
              status: 'active',
              current_period_end: currentPeriodEnd.getTime(),
            });

          if (error) {
            console.error(`❌ Failed to update Supabase for user ${userId}:`, error.message);
          } else {
            console.log(`✅ Supabase updated for user ${userId}`);
          }
        }
        break;
      }

      case "payment_intent.payment_failed": {
        const failedIntent = event.data.object;
        console.log(`❌ Payment failed: ${failedIntent.id}`);
        break;
      }

      default:
        console.log(`ℹ️  Unhandled event type: ${event.type}`);
    }

    res.json({ received: true });
  }
);

// ─── JSON body parser for all other routes ───────────────────────────────
app.use(express.json());

// ─── Health check ────────────────────────────────────────────────────────
app.get("/", (req, res) => {
  res.json({
    status: "ok",
    service: "CONTROL Payment Backend",
    version: "1.0.0",
  });
});

// ─── Create Payment Intent ───────────────────────────────────────────────
app.post("/api/create-payment-intent", async (req, res) => {
  try {
    const { planType, userId } = req.body;

    const amount = planType === "yearly" ? 7999 : 999; // cents

    const paymentIntent = await stripe.paymentIntents.create({
      amount,
      currency: "eur",
      metadata: {
        planType,
        userId,
        app: "control",
      },
    });

    console.log(`💳 PaymentIntent created: ${paymentIntent.id} (${planType}, €${(amount / 100).toFixed(2)}) for user ${userId}`);

    res.json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      amount,
      currency: "eur",
    });
  } catch (err) {
    console.error("Failed to create PaymentIntent:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Subscription Status ─────────────────────────────────────────────────
app.get("/api/subscription-status", async (req, res) => {
  try {
    const { userId } = req.query;

    if (!userId) {
      return res.status(400).json({ error: "userId is required" });
    }

    const { data, error } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('user_id', userId)
      .eq('status', 'active')
      .single();

    if (error && error.code !== 'PGRST116') { // PGRST116 is "no rows found"
      throw error;
    }

    const isActive = data != null && new Date(data.current_period_end) > new Date();

    res.json({
      isActive,
      expiresAt: data ? data.current_period_end : null,
      plan: data ? data.plan_type : null,
      userId,
    });
  } catch (err) {
    console.error("Failed to check subscription:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Start Server ────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 CONTROL Backend running on port ${PORT}`);
  console.log(`   POST /api/create-payment-intent`);
  console.log(`   POST /api/webhook`);
  console.log(`   GET  /api/subscription-status`);
});
