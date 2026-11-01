const Stripe = require("stripe");
const env = require("./env");

let client = null;

function getStripe() {
  if (!env.stripeSecretKey) {
    const err = new Error("Stripe is not configured. Set STRIPE_SECRET_KEY.");
    err.statusCode = 503;
    throw err;
  }
  if (!client) client = Stripe(env.stripeSecretKey);
  return client;
}

module.exports = { getStripe };
