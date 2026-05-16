import { NextRequest, NextResponse } from 'next/server';

function page(title: string, body: string): NextResponse {
  return new NextResponse(
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 600px; margin: 40px auto; padding: 0 20px; line-height: 1.6; }
    code { background: #f4f4f4; padding: 2px 6px; border-radius: 4px; }
    pre { background: #f4f4f4; padding: 16px; border-radius: 8px; overflow-x: auto; word-break: break-all; white-space: pre-wrap; }
    .btn { display: inline-block; padding: 10px 20px; background: #fc4c02; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 15px; margin-top: 8px; }
    ol { padding-left: 20px; }
    li { margin-bottom: 8px; }
  </style>
</head>
<body>${body}</body>
</html>`,
    { headers: { 'Content-Type': 'text/html' } }
  );
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  const error = request.nextUrl.searchParams.get('error');

  if (error) {
    return page('Error', `<h2>Strava declined access</h2><p>Reason: ${error}</p><p><a href="/api/auth">Try again</a></p>`);
  }

  if (!code) {
    return page('Error', '<h2>No code received</h2><p>Something went wrong. <a href="/api/auth">Try again</a></p>');
  }

  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: process.env.STRAVA_CLIENT_ID,
      client_secret: process.env.STRAVA_CLIENT_SECRET,
      code,
      grant_type: 'authorization_code',
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    return page('Error', `<h2>Token exchange failed (${res.status})</h2><pre>${text}</pre>`);
  }

  const data = await res.json();
  const refreshToken: string = data.refresh_token;
  const athlete = data.athlete as { firstname?: string; lastname?: string } | undefined;
  const name = athlete ? `${athlete.firstname ?? ''} ${athlete.lastname ?? ''}`.trim() : 'your account';

  return page('Connected!', `
    <h2>✅ Connected as ${name}</h2>
    <p>Copy the refresh token below and add it as <code>STRAVA_REFRESH_TOKEN</code> in your Vercel project environment variables, then redeploy.</p>
    <pre id="token">${refreshToken}</pre>
    <button class="btn" onclick="navigator.clipboard.writeText(document.getElementById('token').textContent ?? '').then(function(){ this.textContent = 'Copied!'; }.bind(this))">Copy token</button>
    <hr style="margin: 24px 0">
    <h3>Next steps</h3>
    <ol>
      <li>Go to your Vercel project &rarr; Settings &rarr; Environment Variables</li>
      <li>Add <code>STRAVA_REFRESH_TOKEN</code> with the value above</li>
      <li>Redeploy your project (Deployments &rarr; Redeploy)</li>
      <li>Go to Claude.ai &rarr; Settings &rarr; Integrations and add your MCP endpoint</li>
    </ol>
  `);
}
