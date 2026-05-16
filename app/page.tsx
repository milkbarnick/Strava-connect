export default function Home() {
  const connected = !!process.env.STRAVA_REFRESH_TOKEN;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? '';
  const mcpUrl = `${appUrl}/api/mcp`;
  const hasApiKey = !!process.env.MCP_API_KEY;
  const hasMaxHr = !!process.env.MAX_HEART_RATE;

  const codeStyle = {
    background: '#f4f4f4',
    padding: '2px 6px',
    borderRadius: '4px',
    fontSize: '0.9em',
  } as const;

  return (
    <main>
      <h1>Strava Connect</h1>
      <p>
        Status:{' '}
        {connected ? '✅ Connected to Strava' : '❌ Not connected to Strava'}
      </p>

      {!connected && (
        <>
          <h2>Setup</h2>
          <ol style={{ paddingLeft: '20px' }}>
            <li>
              Create a Strava API application at{' '}
              <a href="https://www.strava.com/settings/api" target="_blank" rel="noreferrer">
                strava.com/settings/api
              </a>
            </li>
            <li>
              Add <code style={codeStyle}>STRAVA_CLIENT_ID</code>,{' '}
              <code style={codeStyle}>STRAVA_CLIENT_SECRET</code>, and{' '}
              <code style={codeStyle}>NEXT_PUBLIC_APP_URL</code> to your Vercel environment
              variables, then redeploy
            </li>
            <li>
              <a href="/api/auth">Connect your Strava account</a>
            </li>
            <li>
              Copy the refresh token shown and add it as{' '}
              <code style={codeStyle}>STRAVA_REFRESH_TOKEN</code> in Vercel, then redeploy
            </li>
          </ol>
        </>
      )}

      {connected && (
        <>
          <h2>MCP Endpoint</h2>
          <p>Add this URL as a connector in Claude.ai:</p>
          <code style={{ ...codeStyle, display: 'block', padding: '12px', wordBreak: 'break-all' }}>
            {mcpUrl}
          </code>
          {hasApiKey && (
            <p>
              Add header:{' '}
              <code style={codeStyle}>Authorization: Bearer YOUR_MCP_API_KEY</code>
            </p>
          )}

          <h2>Available Tools</h2>
          <ul style={{ paddingLeft: '20px' }}>
            <li><strong>get_recent_runs</strong> — last N runs with pace, distance, HR</li>
            <li><strong>get_training_summary</strong> — 14-day training overview</li>
            <li><strong>get_run_splits</strong> — km-by-km splits for a specific run</li>
            <li><strong>get_athlete_stats</strong> — YTD and all-time stats</li>
            <li><strong>analyze_run_hr</strong> — HR zones, cardiac drift, effort rating, HR by km</li>
            <li><strong>get_hr_trends</strong> — aerobic efficiency and HR trends across runs</li>
          </ul>

          <h2>Optional: HR Zone Analysis</h2>
          <p>
            {hasMaxHr
              ? '✅ MAX_HEART_RATE is set — zone analysis is enabled.'
              : 'Set '}
            {!hasMaxHr && (
              <>
                <code style={codeStyle}>MAX_HEART_RATE</code> in Vercel env vars (e.g. <code style={codeStyle}>185</code>)
                {' '}to enable HR zone breakdown in <strong>analyze_run_hr</strong>. If you have a
                Strava subscription, Strava’s own zones are used automatically without this setting.
              </>
            )}
          </p>

          <h2>Re-connect</h2>
          <p>
            <a href="/api/auth">Reconnect Strava account</a> if your token ever stops working.
          </p>
        </>
      )}
    </main>
  );
}
