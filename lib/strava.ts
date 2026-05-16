const STRAVA_BASE = 'https://www.strava.com';

export interface Activity {
  id: number;
  name: string;
  type: string;
  sport_type: string;
  distance: number;
  moving_time: number;
  elapsed_time: number;
  total_elevation_gain: number;
  start_date: string;
  average_speed: number;
  max_speed: number;
  average_heartrate?: number;
  max_heartrate?: number;
  splits_metric?: KmSplit[];
}

export interface KmSplit {
  distance: number;
  elapsed_time: number;
  elevation_difference: number;
  moving_time: number;
  split: number;
  average_speed: number;
  pace_zone: number;
  average_heartrate?: number;
}

export interface ActivityZone {
  type: string;
  distribution_buckets: Array<{ min: number; max: number; time: number }>;
  score?: number;
  custom_zones?: boolean;
}

export interface HrStreams {
  heartrate?: { data: number[] };
  time?: { data: number[] };
}

export interface ZoneSeconds {
  Z1: number;
  Z2: number;
  Z3: number;
  Z4: number;
  Z5: number;
}

interface TokenCache {
  accessToken: string;
  expiresAt: number;
}

let tokenCache: TokenCache | null = null;

async function getAccessToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() / 1000 + 300) {
    return tokenCache.accessToken;
  }

  const { STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, STRAVA_REFRESH_TOKEN } = process.env;
  if (!STRAVA_CLIENT_ID || !STRAVA_CLIENT_SECRET || !STRAVA_REFRESH_TOKEN) {
    throw new Error(
      'Strava not configured. Set STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, and STRAVA_REFRESH_TOKEN.'
    );
  }

  const res = await fetch(`${STRAVA_BASE}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: STRAVA_CLIENT_ID,
      client_secret: STRAVA_CLIENT_SECRET,
      refresh_token: STRAVA_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Strava token refresh failed (${res.status}): ${text}`);
  }

  const data = await res.json();
  tokenCache = { accessToken: data.access_token, expiresAt: data.expires_at };
  return data.access_token;
}

async function stravaGet(path: string): Promise<unknown> {
  const token = await getAccessToken();
  const res = await fetch(`${STRAVA_BASE}/api/v3${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Strava API error ${res.status}: ${text}`);
  }
  return res.json();
}

export function getActivities(perPage = 30): Promise<Activity[]> {
  return stravaGet(`/athlete/activities?per_page=${perPage}`) as Promise<Activity[]>;
}

export function getActivity(id: number): Promise<Activity> {
  return stravaGet(`/activities/${id}`) as Promise<Activity>;
}

export function getAthlete(): Promise<{ id: number; firstname: string; lastname: string }> {
  return stravaGet('/athlete') as Promise<{ id: number; firstname: string; lastname: string }>;
}

export function getAthleteStats(athleteId: number): Promise<unknown> {
  return stravaGet(`/athletes/${athleteId}/stats`);
}

export async function getActivityZones(id: number): Promise<ActivityZone[] | null> {
  try {
    return (await stravaGet(`/activities/${id}/zones`)) as ActivityZone[];
  } catch {
    return null;
  }
}

export async function getHrStream(id: number): Promise<HrStreams | null> {
  try {
    return (await stravaGet(
      `/activities/${id}/streams?keys=heartrate,time&key_by_type=true`
    )) as HrStreams;
  } catch {
    return null;
  }
}

// Calculate seconds in each HR zone from raw stream data.
// Zones are defined as % of max HR: Z1<60, Z2 60-70, Z3 70-80, Z4 80-90, Z5 90+
export function hrZonesFromStream(
  hrData: number[],
  timeData: number[],
  maxHr: number
): ZoneSeconds {
  const z: ZoneSeconds = { Z1: 0, Z2: 0, Z3: 0, Z4: 0, Z5: 0 };
  for (let i = 1; i < timeData.length; i++) {
    const dt = timeData[i] - timeData[i - 1];
    const pct = (hrData[i] / maxHr) * 100;
    if (pct < 60) z.Z1 += dt;
    else if (pct < 70) z.Z2 += dt;
    else if (pct < 80) z.Z3 += dt;
    else if (pct < 90) z.Z4 += dt;
    else z.Z5 += dt;
  }
  return z;
}

export function pace(metersPerSecond: number): string {
  if (!metersPerSecond || metersPerSecond <= 0) return '—';
  const minPerKm = 1000 / (metersPerSecond * 60);
  const mins = Math.floor(minPerKm);
  const secs = Math.round((minPerKm - mins) * 60);
  return `${mins}:${secs.toString().padStart(2, '0')} /km`;
}

export function km(meters: number): string {
  return `${(meters / 1000).toFixed(2)} km`;
}

export function duration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${s}s`;
}

export function shortDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-AU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function isRun(a: Activity): boolean {
  return (
    a.type === 'Run' ||
    a.sport_type === 'Run' ||
    a.sport_type === 'TrailRun' ||
    a.sport_type === 'VirtualRun'
  );
}
