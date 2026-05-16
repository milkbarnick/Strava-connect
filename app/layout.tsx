import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Strava Connect',
  description: 'MCP server for Strava training data',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{
        fontFamily: 'system-ui, -apple-system, sans-serif',
        maxWidth: '640px',
        margin: '40px auto',
        padding: '0 20px',
        lineHeight: '1.6',
        color: '#111',
      }}>
        {children}
      </body>
    </html>
  );
}
