const { json, secretKey, stripe } = require("./_common");

exports.handler = async (event) => {
  try {
    if (!secretKey) {
      return json(500, { error: "Missing STRIPE_SECRET_KEY" });
    }

    const sessionId = event.queryStringParameters && event.queryStringParameters.session_id;
    if (!sessionId) {
      return json(400, { error: "session_id requis" });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    return json(200, {
      status: session.status,
      paymentStatus: session.payment_status,
    });
  } catch (error) {
    const message = error && error.message ? error.message : "Impossible de verifier le paiement";
    return json(500, { error: message });
  }
};
