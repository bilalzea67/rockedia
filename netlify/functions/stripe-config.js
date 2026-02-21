const { json, publishableKey } = require("./_common");

exports.handler = async () => {
  if (!publishableKey) {
    return json(500, { error: "Missing STRIPE_PUBLISHABLE_KEY" });
  }

  return json(200, { publishableKey });
};
