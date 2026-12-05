/**
 * Vercel Serverless Entry Point
 * ------------------------------------------------------------------
 * Vercel treats every file under api/ as a serverless function. This
 * file simply exports the existing Express app (from src/app.js) so
 * Vercel can bridge incoming requests into Express — it deliberately
 * does NOT call app.listen(), which is what the traditional src/server.js
 * entry does and what causes FUNCTION_INVOCATION_FAILED in a serverless
 * runtime.
 *
 * vercel.json rewrites route every request (/ , /health, /api/*) to this
 * function (/api) while preserving the original request path, so all
 * existing business logic and route mounting in app.js work unchanged.
 */
const { waitUntil } = require("@vercel/functions");
const app = require("../src/app");
const eventBusService = require("../src/services/eventBusService");

// Notifications, activity entries and other events are published
// without blocking the response. Vercel may freeze the function as
// soon as the response is sent, so keep it alive until that
// background work has finished.
module.exports = (req, res) => {
  res.on("finish", () => {
    if (eventBusService.pending.size > 0) {
      waitUntil(eventBusService.drain());
    }
  });
  return app(req, res);
};
