import { NextRequest, NextResponse } from 'next/server';
import {
  getActivities,
  getActivity,
  getAthlete,
  getAthleteStats,
  pace,
  km,
  duration,
  shortDate,
  isRun,
} from '@/lib/strava';

function authorized(request: NextRequest): boolean {
  const apiKey = process.env.MCP_API_KEY;
  if (!apiKey) return true;
  return request.headers.get('authorization') === `Bearer ${apiKey}`;
}

const TOOLS = [
  {
    name: 'get_recent_runs',
    description:
      'Get recent running activities from Strava with pace, distance, heart rate, and duration. Returns up to 30 runs. Each run includes its Strava ID which can be passed to get_run_splits.',
    inputSchema: {
      type: 'object',
      properties: {
        count: {
          type: 'number',
          description: 'Number of runs to return (default 10, max 30)',
        },
      },
    },
  },
  {
    name: 'get_training_summary',
    description:
      'Get a structured overview of training over the past 14 days: total distance, time, run count, average heart rate, and each run listed.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_run_splits',
    description:
      'Get kilometre-by-kilometre pace and heart rate splits for a specific run. Use the activity ID returned by get_recent_runs.',
    inputSchema: {
      type: 'object',
      properties: {
        activity_id: {
          type: 'number',
          description: 'Strava activity ID (from get_recent_runs)',
        },
      },
      required: ['activity_id'],
    },
  },
  {
    name: 'get_athlete_stats',
    description: 'Get year-to-date, recent 4-week, and all-time running statistics for the athlete.',
    inputSchema: { type: 'object', properties: {} },
  },
];

async function callTool(name: string, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case 'get_recent_runs': {
      const count = Math.min(Math.max(1, Number(args.count) || 10), 30);
      const activities = await getActivities(count * 3);
      const runs = activities.filter(isRun).slice(0, count);
      if (!runs.length) return 'No recent runs found.';

      return runs
        .map((a) => {
          const lines = [
            `${shortDate(a.start_date)}: ${a.name}`,
            `  Distance: ${km(a.distance)}  Time: ${duration(a.moving_time)}  Pace: ${pace(a.average_speed)}`,
          ];
          if (a.average_heartrate) lines.push(`  Avg HR: ${Math.round(a.average_heartrate)} bpm`);
          if (a.total_elevation_gain > 5)
            lines.push(`  Elevation gain: +${Math.round(a.total_elevation_gain)}m`);
          lines.push(`  ID: ${a.id}`);
          return lines.join('\n');
        })
        .join('\n\n');
    }

    case 'get_training_summary': {
      const activities = await getActivities(60);
      const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
      const runs = activities
        .filter(isRun)
        .filter((a) => new Date(a.start_date).getTime() > cutoff);

      if (!runs.length) return 'No runs in the past 14 days.';

      const totalDist = runs.reduce((s, a) => s + a.distance, 0);
      const totalTime = runs.reduce((s, a) => s + a.moving_time, 0);
      const hrVals = runs.filter((a) => a.average_heartrate).map((a) => a.average_heartrate!);
      const avgHR = hrVals.length
        ? Math.round(hrVals.reduce((a, b) => a + b, 0) / hrVals.length)
        : null;

      const lines = [
        '14-day training summary',
        `Runs: ${runs.length}`,
        `Total distance: ${km(totalDist)}`,
        `Total time: ${duration(totalTime)}`,
        avgHR != null ? `Avg heart rate: ${avgHR} bpm` : null,
        '',
        'Individual runs:',
        ...runs.map(
          (a) =>
            `  ${shortDate(a.start_date)}: ${km(a.distance)} · ${duration(a.moving_time)} · ${pace(a.average_speed)}${
              a.average_heartrate ? ` · ${Math.round(a.average_heartrate)} bpm` : ''
            }`
        ),
      ].filter((l): l is string => l != null);

      return lines.join('\n');
    }

    case 'get_run_splits': {
      const id = Number(args.activity_id);
      if (!id) throw new Error('activity_id is required');
      const a = await getActivity(id);

      if (!a.splits_metric?.length) return `No km splits available for activity ${id}.`;

      const header = [
        `${a.name} — ${shortDate(a.start_date)}`,
        `${km(a.distance)} · ${duration(a.moving_time)} · ${pace(a.average_speed)}`,
        '',
        'Km splits:',
      ].join('\n');

      const splits = a.splits_metric.map((s) => {
        const hr = s.average_heartrate ? ` · ${Math.round(s.average_heartrate)} bpm` : '';
        return `  km ${s.split}: ${pace(s.average_speed)}${hr}`;
      });

      return [header, ...splits].join('\n');
    }

    case 'get_athlete_stats': {
      const athlete = await getAthlete();
      const stats = (await getAthleteStats(athlete.id)) as {
        ytd_run_totals: { count: number; distance: number; moving_time: number };
        recent_run_totals: { count: number; distance: number; moving_time: number };
        all_run_totals: { count: number; distance: number; moving_time: number };
      };

      const fmt = (t: { count: number; distance: number; moving_time: number }) =>
        `${t.count} runs · ${km(t.distance)} · ${duration(t.moving_time)}`;

      return [
        `Athlete: ${athlete.firstname} ${athlete.lastname}`,
        '',
        `This year:     ${fmt(stats.ytd_run_totals)}`,
        `Last 4 weeks:  ${fmt(stats.recent_run_totals)}`,
        `All time:      ${fmt(stats.all_run_totals)}`,
      ].join('\n');
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json({ name: 'strava-connect', version: '1.0.0', status: 'ok' });
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json(
      { jsonrpc: '2.0', error: { code: -32001, message: 'Unauthorized' }, id: null },
      { status: 401 }
    );
  }

  let body: { method: string; params?: unknown; id?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({
      jsonrpc: '2.0',
      error: { code: -32700, message: 'Parse error' },
      id: null,
    });
  }

  const { method, params, id } = body;

  if (method === 'notifications/initialized') {
    return new Response(null, { status: 202 });
  }

  try {
    let result: unknown;

    switch (method) {
      case 'initialize':
        result = {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'strava-connect', version: '1.0.0' },
        };
        break;

      case 'ping':
        result = {};
        break;

      case 'tools/list':
        result = { tools: TOOLS };
        break;

      case 'tools/call': {
        const { name, arguments: args = {} } = params as {
          name: string;
          arguments?: Record<string, unknown>;
        };
        const text = await callTool(name, args);
        result = { content: [{ type: 'text', text }] };
        break;
      }

      default:
        return NextResponse.json({
          jsonrpc: '2.0',
          error: { code: -32601, message: `Method not found: ${method}` },
          id,
        });
    }

    return NextResponse.json({ jsonrpc: '2.0', result, id });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({
      jsonrpc: '2.0',
      error: { code: -32603, message },
      id,
    });
  }
}
