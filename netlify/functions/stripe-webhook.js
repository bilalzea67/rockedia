const {
  sendAdminNewOrderEmail,
  sendPaymentConfirmationEmail,
  secretKey,
  stripe,
  webhookSecret,
} = require("./_common");

exports.handler = async (event) => {
  try {
    if (!secretKey) {
      return { statusCode: 500, body: "Missing STRIPE_SECRET_KEY" };
    }

    const signature = event.headers["stripe-signature"] || event.headers["Stripe-Signature"];
    if (!signature || !webhookSecret) {
      return { statusCode: 400, body: "Missing webhook signature or secret" };
    }

    const stripeEvent = stripe.webhooks.constructEvent(event.body, signature, webhookSecret);

    if (stripeEvent.type === "checkout.session.completed") {
      const session = stripeEvent.data.object;
      if (session.payment_status === "paid" || session.status === "complete") {
        await sendPaymentConfirmationEmail(session);
        await sendAdminNewOrderEmail(session);
      }
    }

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ received: true }),
    };
  } catch (error) {
    const message = error && error.message ? error.message : "Webhook error";
    return { statusCode: 400, body: `Webhook Error: ${message}` };
  }
};
