exports.GET = function GET(req, res) {
  res.json({ actor: req.auth_context.actor_type })
}
