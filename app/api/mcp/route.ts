import { NextRequest, NextResponse } from 'next/server';
import {
  Activity,
  getActivities,
  getActivity,
  getAthlete,
  getAthleteStats,
  getActivityZones,
  getHrStream,
  hrZonesFromStream,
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
      'Get recent running activities from Strava with pace, distance, heart rate, and duration. Returns up to 30 runs. Each run includes its Strava ID which can be passed to get_run_splits or analyze_run_hr.',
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
  {
    name: 'analyze_run_hr',
    description:
      'Deep heart rate analysis for a specific run: time in each HR zone, cardiac drift (HR creep over the run), effort classification, and HR by km. Use the activity ID from get_recent_runs. If MAX_HEART_RATE is configured, zones are calculated from the raw HR stream; otherwise Strava\'s own zones are used if available.',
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
    name: 'get_hr_trends',
    description:
      'Analyse heart rate trends across recent runs. Shows aerobic efficiency (metres travelled per heartbeat — a reliable fitness marker), average HR trend, and a run-by-run HR summary. A rising efficiency score over time indicates improving aerobic base.',
    inputSchema: {
      type: 'object',
      properties: {
        count: {
          type: 'number',
          description: 'Number of recent runs to analyse (default 20, max 30)',
        },
      },
    },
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

    case 'analyze_run_hr': {
      const id = Number(args.activity_id);
      if (!id) throw new Error('activity_id is required');

      const [activity, zonesData] = await Promise.all([
        getActivity(id),
        getActivityZones(id),
      ]);

      const maxHr = Number(process.env.MAX_HEART_RATE) || null;
      const lines: string[] = [];

      // Header
      lines.push(
        `${activity.name} — ${shortDate(activity.start_date)}`,
        `${km(activity.distance)} · ${duration(activity.moving_time)} · ${pace(activity.average_speed)}`,
        '',
        'Heart Rate',
        `  Average: ${
          activity.average_heartrate
            ? `${Math.round(activity.average_heartrate)} bpm${
                maxHr ? ` (${Math.round((activity.average_heartrate / maxHr) * 100)}% of max)` : ''
              }`
            : 'N/A'
        }`,
        `  Max:     ${
          activity.max_heartrate
            ? `${Math.round(activity.max_heartrate)} bpm${
                maxHr ? ` (${Math.round((activity.max_heartrate / maxHr) * 100)}% of max)` : ''
              }`
            : 'N/A'
        }`,
      );

      // Zone breakdown: prefer Strava's own zones, fall back to stream calculation
      const hrZoneData = zonesData?.find((z) => z.type === 'heartrate');
      if (hrZoneData?.distribution_buckets?.length) {
        const buckets = hrZoneData.distribution_buckets;
        const total = buckets.reduce((s, b) => s + b.time, 0);
        const labels = ['Z1 Recovery', 'Z2 Aerobic', 'Z3 Tempo', 'Z4 Threshold', 'Z5 VO2 Max'];
        lines.push('', 'Time in HR zones (from Strava):');
        buckets.forEach((b, i) => {
          const pct = total > 0 ? Math.round((b.time / total) * 100) : 0;
          const range =
            b.max < 0 ? `${b.min}+ bpm` : b.min === 0 ? `<${b.max} bpm` : `${b.min}–${b.max} bpm`;
          lines.push(`  ${labels[i] ?? `Z${i + 1}`} (${range}): ${duration(b.time)} (${pct}%)`);
        });
      } else if (maxHr) {
        const streams = await getHrStream(id);
        if (streams?.heartrate?.data && streams?.time?.data) {
          const zones = hrZonesFromStream(streams.heartrate.data, streams.time.data, maxHr);
          const total = Object.values(zones).reduce((a, b) => a + b, 0);
          const labels: Record<string, string> = {
            Z1: 'Z1 Recovery   (<60%)',
            Z2: 'Z2 Aerobic    (60–70%)',
            Z3: 'Z3 Tempo      (70–80%)',
            Z4: 'Z4 Threshold  (80–90%)',
            Z5: 'Z5 VO2 Max    (90%+)',
          };
          lines.push('', `Time in HR zones (max HR: ${maxHr} bpm):`);
          for (const [z, secs] of Object.entries(zones)) {
            const pct = total > 0 ? Math.round((secs / total) * 100) : 0;
            lines.push(`  ${labels[z]}: ${duration(secs)} (${pct}%)`);
          }
        }
      } else {
        lines.push(
          '',
          'HR zones: not available. Either set MAX_HEART_RATE in Vercel env vars, or connect a Strava subscription.'
        );
      }

      // Cardiac drift from km splits
      const splits = activity.splits_metric?.filter((s) => s.average_heartrate) ?? [];
      if (splits.length >= 4) {
        const q = Math.floor(splits.length / 4);
        const startHr = Math.round(
          splits.slice(0, q).reduce((s, x) => s + x.average_heartrate!, 0) / q
        );
        const endHr = Math.round(
          splits.slice(-q).reduce((s, x) => s + x.average_heartrate!, 0) / q
        );
        const drift = endHr - startHr;
        lines.push(
          '',
          `Cardiac drift: ${startHr} → ${endHr} bpm (${drift >= 0 ? '+' : ''}${drift} bpm)`,
          drift <= 5
            ? '  Minimal — good aerobic base'
            : drift <= 15
            ? '  Moderate — normal for sustained effort'
            : '  High — possible fatigue, heat, or dehydration'
        );
      }

      // HR by km
      if (splits.length > 0) {
        lines.push('', 'HR & pace by km:');
        splits.forEach((s) => {
          const hrStr = s.average_heartrate ? ` · ${Math.round(s.average_heartrate)} bpm` : '';
          lines.push(`  km ${s.split}: ${pace(s.average_speed)}${hrStr}`);
        });
      }

      // Effort classification
      if (activity.average_heartrate && maxHr) {
        const pct = (activity.average_heartrate / maxHr) * 100;
        const effort =
          pct < 65
            ? 'Easy / recovery'
            : pct < 75
            ? 'Aerobic / moderate'
            : pct < 85
            ? 'Tempo / comfortably hard'
            : 'Hard / race-level effort';
        lines.push('', `Effort: ${effort} (avg HR ${Math.round(pct)}% of max)`);
      }

      return lines.join('\n');
    }

    case 'get_hr_trends': {
      const count = Math.min(Math.max(4, Number(args.count) || 20), 30);
      const activities = await getActivities(count * 3);
      const runs = activities
        .filter(isRun)
        .filter((a) => a.average_heartrate && a.average_speed)
        .slice(0, count) as Activity[];

      if (runs.length < 2) return 'Not enough runs with heart rate data to show trends.';

      const maxHr = Number(process.env.MAX_HEART_RATE) || null;

      // Aerobic efficiency: metres travelled per heartbeat
      // (avg_speed m/s * 60s) / avg_heartrate beats/min = metres per beat
      const metersPerBeat = (a: Activity) => (a.average_speed * 60) / a.average_heartrate!;

      const lines: string[] = ['HR Trends', ''];

      // Run-by-run table
      lines.push('Run-by-run:');
      runs.forEach((a) => {
        const hrPct = maxHr ? ` (${Math.round((a.average_heartrate! / maxHr) * 100)}% max)` : '';
        const mpb = metersPerBeat(a).toFixed(2);
        lines.push(
          `  ${shortDate(a.start_date)}: ${km(a.distance)} @ ${pace(a.average_speed)} ` +
            `· ${Math.round(a.average_heartrate!)} bpm${hrPct} · ${mpb} m/beat`
        );
      });

      // Efficiency trend: compare recent half vs earlier half
      if (runs.length >= 4) {
        const half = Math.floor(runs.length / 2);
        const recent = runs.slice(0, half);
        const earlier = runs.slice(half);
        const recentEff = recent.reduce((s, a) => s + metersPerBeat(a), 0) / recent.length;
        const earlierEff = earlier.reduce((s, a) => s + metersPerBeat(a), 0) / earlier.length;
        const changePct = ((recentEff - earlierEff) / earlierEff) * 100;

        lines.push(
          '',
          'Aerobic efficiency (metres per heartbeat — higher = more fit):',
          `  Recent ${recent.length} runs:  ${recentEff.toFixed(2)} m/beat`,
          `  Earlier ${earlier.length} runs: ${earlierEff.toFixed(2)} m/beat`,
          `  Change: ${changePct >= 0 ? '+' : ''}${changePct.toFixed(1)}% — ${
            changePct > 3
              ? 'improving ✔ (aerobic base building)'
              : changePct < -3
              ? 'declining (check fatigue, heat, illness)'
              : 'stable'
          }`
        );
      }

      // Average HR trend
      if (runs.length >= 4) {
        const half = Math.floor(runs.length / 2);
        const recentAvg = Math.round(
          runs.slice(0, half).reduce((s, a) => s + a.average_heartrate!, 0) / half
        );
        const earlierAvg = Math.round(
          runs.slice(half).reduce((s, a) => s + a.average_heartrate!, 0) / (runs.length - half)
        );
        const diff = recentAvg - earlierAvg;
        lines.push(
          '',
          'Average HR comparison:',
          `  Recent:  ${recentAvg} bpm`,
          `  Earlier: ${earlierAvg} bpm`,
          `  Trend: ${diff >= 0 ? '+' : ''}${diff} bpm — ${
            Math.abs(diff) <= 3
              ? 'stable'
              : diff < -3
              ? 'falling (cardiac adaptation — good sign)'
              : 'rising (possible fatigue, overtraining, or heat)'
          }`
        );
      }

      if (!maxHr) {
        lines.push(
          '',
          'Tip: add MAX_HEART_RATE to your Vercel env vars to see zone % alongside each run.'
        );
      }

      return lines.join('\n');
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
