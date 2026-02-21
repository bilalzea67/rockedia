const path = require("path");
const express = require("express");
const Stripe = require("stripe");
const nodemailer = require("nodemailer");
require("dotenv").config();

const app = express();
const port = process.env.PORT || 4242;

const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY;
const secretKey = process.env.STRIPE_SECRET_KEY;
const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
const smtpHost = process.env.SMTP_HOST;
const smtpPort = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 587;
const smtpUser = process.env.SMTP_USER;
const smtpPass = process.env.SMTP_PASS;
const smtpFrom = process.env.SMTP_FROM || "Rockedia <rockediafr@gmail.com>";
const adminNotificationEmail = process.env.ADMIN_NOTIFICATION_EMAIL || "rockediafr@gmail.com";

if (!publishableKey || !secretKey) {
  console.warn("Stripe keys are missing. Add STRIPE_PUBLISHABLE_KEY and STRIPE_SECRET_KEY to .env.");
}

if (!smtpHost || !smtpUser || !smtpPass) {
  console.warn("SMTP config is missing. Add SMTP_HOST, SMTP_USER and SMTP_PASS to .env.");
}

const stripe = new Stripe(secretKey || "sk_test_missing_key", {
  apiVersion: "2025-01-27.acacia",
});

const mailTransporter =
  smtpHost && smtpUser && smtpPass
    ? nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      })
    : null;

const processedWebhookEvents = new Set();

function formatAmount(amount, currency = "eur") {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format((amount || 0) / 100);
}

function buildConfirmationEmailHtml({ customerName, offerName, amountTotal }) {
  const safeName = customerName || "Client";
  const safeOffer = offerName || "votre offre";
  const safeAmount = amountTotal || "";

  return `
<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:0;background:#f3efff;font-family:Arial,sans-serif;color:#1a1330;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;background:#f3efff;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;border:1px solid #dccdf7;border-radius:18px;overflow:hidden;background:#ffffff;">
            <tr>
              <td style="padding:24px;background:linear-gradient(90deg,#8d1cfe,#ce8fff);color:#fff;">
                <h1 style="margin:0;font-size:24px;line-height:1.2;">Merci pour votre commande</h1>
                <p style="margin:8px 0 0 0;font-size:14px;opacity:0.95;">Rockedia</p>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                <p style="margin:0 0 12px 0;font-size:16px;line-height:1.6;color:#1a1330;">Bonjour ${safeName},</p>
                <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;color:#312356;">
                  Nous confirmons la bonne réception de votre paiement pour <strong style="color:#1a1330;">${safeOffer}</strong>.
                </p>
                ${
                  safeAmount
                    ? `<p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;color:#312356;">Montant confirmé : <strong style="color:#1a1330;">${safeAmount}</strong></p>`
                    : ""
                }
                <p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;color:#312356;">
                  Nous vous contacterons sous <strong style="color:#1a1330;">24h</strong> pour démarrer votre projet.
                </p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #dccdf7;border-radius:12px;background:#f7f2ff;">
                  <tr>
                    <td style="padding:14px;">
                      <p style="margin:0 0 8px 0;font-size:14px;color:#1a1330;"><strong>Besoin d'aide rapidement ?</strong></p>
                      <p style="margin:0;font-size:14px;color:#312356;">Téléphone : 07 69 56 17 70</p>
                      <p style="margin:6px 0 0 0;font-size:14px;color:#312356;">Email : rockediafr@gmail.com</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px;border-top:1px solid #eadfff;font-size:12px;color:#5c4a88;">
                © ${new Date().getFullYear()} Rockedia. Tous droits réservés.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
`;
}

async function sendPaymentConfirmationEmail(session) {
  if (!mailTransporter) {
    return;
  }

  const recipientEmail = session.customer_details && session.customer_details.email;
  if (!recipientEmail) {
    return;
  }

  const customerName = session.customer_details && session.customer_details.name;
  const offerName =
    session.metadata && session.metadata.offer_label ? session.metadata.offer_label : "votre offre Rockedia";
  const amountTotal = formatAmount(session.amount_total, session.currency);

  await mailTransporter.sendMail({
    from: smtpFrom,
    to: recipientEmail,
    subject: "Rockedia | Confirmation de votre commande",
    html: buildConfirmationEmailHtml({
      customerName,
      offerName,
      amountTotal,
    }),
  });
}

function buildAdminNotificationEmailHtml({
  customerName,
  customerEmail,
  customerPhone,
  offerName,
  amountTotal,
  sessionId,
}) {
  return `
<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:0;background:#0b0714;font-family:Arial,sans-serif;color:#ffffff;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;background:#0b0714;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;border:1px solid rgba(255,255,255,0.25);border-radius:14px;background:#1b1030;">
            <tr>
              <td style="padding:18px 20px;background:linear-gradient(90deg,#8d1cfe,#ce8fff);">
                <h2 style="margin:0;font-size:20px;color:#fff;">Nouvelle commande Stripe</h2>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 20px;">
                <p style="margin:0 0 8px 0;color:#f5efff;"><strong>Offre:</strong> ${offerName || "-"}</p>
                <p style="margin:0 0 8px 0;color:#f5efff;"><strong>Montant:</strong> ${amountTotal || "-"}</p>
                <p style="margin:0 0 8px 0;color:#f5efff;"><strong>Client:</strong> ${customerName || "-"}</p>
                <p style="margin:0 0 8px 0;color:#f5efff;"><strong>Email:</strong> ${customerEmail || "-"}</p>
                <p style="margin:0 0 8px 0;color:#f5efff;"><strong>Téléphone:</strong> ${customerPhone || "-"}</p>
                <p style="margin:0;color:#f5efff;"><strong>Session ID:</strong> ${sessionId || "-"}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
`;
}

async function sendAdminNewOrderEmail(session) {
  if (!mailTransporter) {
    return;
  }

  const customerName = session.customer_details && session.customer_details.name;
  const customerEmail = session.customer_details && session.customer_details.email;
  const customerPhone = session.customer_details && session.customer_details.phone;
  const offerName =
    session.metadata && session.metadata.offer_label ? session.metadata.offer_label : "Offre Rockedia";
  const amountTotal = formatAmount(session.amount_total, session.currency);

  await mailTransporter.sendMail({
    from: smtpFrom,
    to: adminNotificationEmail,
    subject: `Nouvelle commande: ${offerName}`,
    html: buildAdminNotificationEmailHtml({
      customerName,
      customerEmail,
      customerPhone,
      offerName,
      amountTotal,
      sessionId: session.id,
    }),
  });
}

const offers = {
  site_vitrine: {
    name: "Site vitrine",
    description: "Creation d'un site vitrine professionnel",
    unitAmount: 30000,
    mode: "payment",
  },
  site_ecommerce: {
    name: "Site e-commerce",
    description: "Creation d'un site e-commerce",
    unitAmount: 50000,
    mode: "payment",
  },
  social_starter: {
    name: "Pack Essentiel",
    description: "Accompagnement reseaux sociaux starter",
    unitAmount: 15000,
    mode: "subscription",
  },
  social_growth: {
    name: "Pack Avancé",
    description: "Accompagnement reseaux sociaux growth",
    unitAmount: 30000,
    mode: "subscription",
  },
  social_premium: {
    name: "Pack Premium",
    description: "Accompagnement reseaux sociaux premium",
    unitAmount: 45000,
    mode: "subscription",
  },
};

app.post("/api/stripe-webhook", express.raw({ type: "application/json" }), async (req, res) => {
  try {
    if (!secretKey) {
      return res.status(500).send("Missing STRIPE_SECRET_KEY");
    }

    const signature = req.headers["stripe-signature"];
    if (!signature || !webhookSecret) {
      return res.status(400).send("Missing webhook signature or secret");
    }

    const event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
    if (processedWebhookEvents.has(event.id)) {
      return res.json({ received: true, duplicate: true });
    }

    processedWebhookEvents.add(event.id);

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      if (session.payment_status === "paid" || session.status === "complete") {
        await sendPaymentConfirmationEmail(session);
        await sendAdminNewOrderEmail(session);
      }
    }

    return res.json({ received: true });
  } catch (error) {
    const message = error && error.message ? error.message : "Webhook error";
    console.error("Stripe webhook error:", message);
    return res.status(400).send(`Webhook Error: ${message}`);
  }
});

app.use(express.json());
app.use(express.static(path.join(__dirname)));

app.get("/api/stripe-config", (req, res) => {
  if (!publishableKey) {
    return res.status(500).json({ error: "Missing STRIPE_PUBLISHABLE_KEY" });
  }

  return res.json({ publishableKey });
});

app.post("/api/create-checkout-session", async (req, res) => {
  try {
    if (!secretKey) {
      return res.status(500).json({ error: "Missing STRIPE_SECRET_KEY" });
    }

    const { offer } = req.body;
    const selectedOffer = offers[offer];

    if (!selectedOffer) {
      return res.status(400).json({ error: "Offre invalide" });
    }

    const origin = req.headers.origin || `http://localhost:${port}`;

    const priceData = {
      currency: "eur",
      product_data: {
        name: selectedOffer.name,
        description: selectedOffer.description,
      },
      unit_amount: selectedOffer.unitAmount,
    };

    if (selectedOffer.mode === "subscription") {
      priceData.recurring = { interval: "month" };
    }

    const session = await stripe.checkout.sessions.create({
      ui_mode: "embedded",
      mode: selectedOffer.mode,
      line_items: [
        {
          price_data: priceData,
          quantity: 1,
        },
      ],
      return_url: `${origin}/?payment=success&offer=${encodeURIComponent(
        offer
      )}&session_id={CHECKOUT_SESSION_ID}`,
      billing_address_collection: "required",
      phone_number_collection: { enabled: true },
      customer_creation: selectedOffer.mode === "payment" ? "always" : undefined,
      allow_promotion_codes: true,
      redirect_on_completion: "if_required",
      metadata: {
        offer_key: offer,
        offer_label: selectedOffer.name,
      },
    });

    if (!session.client_secret) {
      return res.status(500).json({ error: "Session Stripe sans client secret" });
    }

    return res.json({ clientSecret: session.client_secret });
  } catch (error) {
    const message = error && error.message ? error.message : "Stripe checkout unavailable";
    console.error("Stripe checkout error:", message);
    return res.status(500).json({ error: message });
  }
});

app.get("/api/checkout-session-status", async (req, res) => {
  try {
    if (!secretKey) {
      return res.status(500).json({ error: "Missing STRIPE_SECRET_KEY" });
    }

    const sessionId = req.query.session_id;
    if (!sessionId || typeof sessionId !== "string") {
      return res.status(400).json({ error: "session_id requis" });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    return res.json({
      status: session.status,
      paymentStatus: session.payment_status,
    });
  } catch (error) {
    const message = error && error.message ? error.message : "Impossible de vérifier le paiement";
    return res.status(500).json({ error: message });
  }
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(port, () => {
  console.log(`Rockedia app running on http://localhost:${port}`);
});
