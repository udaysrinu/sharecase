// Vercel serverless function: what the pages need to know about this deployment.
//
//   GET /api/config -> {"google_client_id": "…apps.googleusercontent.com" | null}
//
// The Google OAuth client id for "Connect Gmail" (a Web application client whose authorised JavaScript
// origins include this site). It is not a secret, since every visitor's browser sees it, but it belongs to one
// deployment, so it comes from that deployment's settings (GOOGLE_CLIENT_ID) and never from this repo:
// a fork deploys with its own, and without one the page says Connect Gmail is not set up.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'public, max-age=300');
  const id = String(process.env.GOOGLE_CLIENT_ID || '').trim();
  res.status(200).json({ google_client_id: /^[\w.-]+\.apps\.googleusercontent\.com$/.test(id) ? id : null });
}
