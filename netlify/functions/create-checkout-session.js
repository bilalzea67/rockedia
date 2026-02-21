const { json, offers, secretKey, stripe } = require("./_common");

exports.handler = async (event) => {
  try {
    if (!secretKey) {
      return json(500, { error: "Missing STRIPE_SECRET_KEY" });
    }

    const body = event.body ? JSON.parse(event.body) : {};
    const offer = body.offer;
    const selectedOffer = offers[offer];

    if (!selectedOffer) {
      return json(400, { error: "Offre invalide" });
    }

    const origin = event.headers.origin || event.headers.Origin || "https://rockedia.com";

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
      return_url: `${origin}/?payment=success&offer=${encodeURIComponent(offer)}&session_id={CHECKOUT_SESSION_ID}`,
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
      return json(500, { error: "Session Stripe sans client secret" });
    }

    return json(200, { clientSecret: session.client_secret });
  } catch (error) {
    const message = error && error.message ? error.message : "Stripe checkout unavailable";
    return json(500, { error: message });
  }
};
