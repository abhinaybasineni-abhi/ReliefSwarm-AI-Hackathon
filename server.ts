import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createInitialSeedState } from './src/data/seedData.ts';
import type { ReliefSwarmState, SimulationInput } from './src/types/logistics.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'reliefswarm-state.json');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function normalizeLoadedState(raw: ReliefSwarmState): ReliefSwarmState {
  const seed = createInitialSeedState();
  const hasMissionPlanner = Array.isArray(raw.agents)
    ? raw.agents.some((a) => a.id === 'mission-planner')
    : false;
  let agents = Array.isArray(raw.agents) && raw.agents.length > 0 ? raw.agents : seed.agents;
  if (!hasMissionPlanner) {
    const plannerSeed = seed.agents.find((a) => a.id === 'mission-planner')!;
    const orchIdx = agents.findIndex((a) => a.id === 'central-orchestrator');
    if (orchIdx >= 0) {
      agents = [...agents.slice(0, orchIdx), plannerSeed, ...agents.slice(orchIdx)];
    } else {
      agents = [...agents, plannerSeed];
    }
  }
  return {
    ...raw,
    agents: agents.map((a) => (a.status === 'Analyzing' ? { ...a, status: 'Completed' } : a)),
    latestOrchestrationTrace: raw.latestOrchestrationTrace ?? seed.latestOrchestrationTrace,
    orchestrationHistory: raw.orchestrationHistory ?? seed.orchestrationHistory ?? [],
  };
}

function loadState(): ReliefSwarmState {
  ensureDataDir();
  if (!fs.existsSync(STATE_FILE)) {
    const seed = createInitialSeedState();
    fs.writeFileSync(STATE_FILE, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }
  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf-8');
    return normalizeLoadedState(JSON.parse(raw) as ReliefSwarmState);
  } catch {
    const seed = createInitialSeedState();
    fs.writeFileSync(STATE_FILE, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }
}

function saveState(state: ReliefSwarmState): ReliefSwarmState {
  ensureDataDir();
  const next = {
    ...state,
    lastUpdatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(STATE_FILE, JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '2mb' }));

// Minimal valid 16x16 dark-cyan PNG wrapped inside a standard ICO header (returns 200 OK for legacy /favicon.ico requests)
const FAVICON_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWUlEQVR4nGNgGAWjYBQMI/Dfn/G/D6Mfw/+f/xj+fz/E8P/7fob/3y8x/P/+D8nA/7+/MPz//g3D+O+/GHAY+P/fHxMD/+4z/P++B+79779RMApGwSgYAQAAu14s/cV/sR8AAAAASUVORK5CYII=',
  'base64'
);
const FAVICON_ICO = Buffer.concat([
  Buffer.from([0, 0, 1, 0, 1, 0, 16, 16, 0, 0, 1, 0, 32, 0]),
  (() => {
    const b = Buffer.alloc(8);
    b.writeUInt32LE(FAVICON_PNG.length, 0);
    b.writeUInt32LE(22, 4);
    return b;
  })(),
  FAVICON_PNG,
]);

app.get('/favicon.ico', (_req, res) => {
  res.setHeader('Content-Type', 'image/x-icon');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.status(200).send(FAVICON_ICO);
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'reliefswarm-ai',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
  });
});

app.get('/api/state', (_req, res) => {
  const state = loadState();
  res.json(state);
});

app.put('/api/state', (req, res) => {
  const body = req.body as ReliefSwarmState;
  if (!body || !Array.isArray(body.incidents) || !Array.isArray(body.warehouses)) {
    res.status(400).json({ error: 'Invalid ReliefSwarm state payload.' });
    return;
  }
  const saved = saveState(body);
  res.json(saved);
});

app.post('/api/state/reset', (_req, res) => {
  const seed = createInitialSeedState();
  const saved = saveState(seed);
  res.json(saved);
});

interface OrchestrateBody {
  simulationInput: SimulationInput;
  warehouseSummary: Array<{
    id: string;
    name: string;
    remaining: Record<string, number>;
    status: string;
  }>;
  availableVehicles: Array<{
    id: string;
    callsign: string;
    type: string;
    capacityTons: number;
    fuelPercent: number;
  }>;
  blockedRoads: Array<{
    id: string;
    name: string;
    reason: string;
  }>;
  sharedContext?: Record<string, unknown>;
}

const REQUIRED_BRIEF_FIELDS = [
  'priorityReason',
  'warehouseReason',
  'allocationReason',
  'routeReason',
  'fleetReason',
  'missionPlanReason',
  'orchestratorSummary',
] as const;

app.post('/api/ai/orchestrate', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    res.status(200).json({
      ok: false,
      error: 'GEMINI_API_KEY is not configured in server environment secrets.',
      fallbackAvailable: true,
    });
    return;
  }

  const payload = req.body as OrchestrateBody;
  if (!payload?.simulationInput || !payload.simulationInput.locationName?.trim()) {
    res.status(400).json({ ok: false, error: 'Missing valid simulationInput in request body.' });
    return;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const prompt = `You are the ReliefSwarm AI Central Orchestrator coordinating 5 specialised emergency logistics agents via a shared emergency incident context.
Analyze the incoming emergency telemetry and upstream specialist context, and return crisp, factual reasoning strictly grounded in the provided data. Never fabricate real-world guarantees.

Incoming Emergency:
- Disaster Type: ${payload.simulationInput.disasterType}
- Location: ${payload.simulationInput.locationName}
- Severity: ${payload.simulationInput.severity}
- Affected Population: ${payload.simulationInput.affectedPopulation}
- Required Supplies: ${JSON.stringify(payload.simulationInput.requiredResources)}

Operational Warehouses (remaining unreserved stock):
${JSON.stringify(payload.warehouseSummary)}

Available Fleet Units:
${JSON.stringify(payload.availableVehicles)}

Active Road Blockages:
${JSON.stringify(payload.blockedRoads)}

Upstream Shared Emergency Context:
${JSON.stringify(payload.sharedContext ?? {})}`;

    const response = await Promise.race([
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'Provide concise, factual disaster logistics reasoning in 1-2 sentences per field referencing exact names, metrics, and hazards.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            required: [...REQUIRED_BRIEF_FIELDS],
            properties: {
              priorityReason: { type: Type.STRING },
              warehouseReason: { type: Type.STRING },
              allocationReason: { type: Type.STRING },
              routeReason: { type: Type.STRING },
              fleetReason: { type: Type.STRING },
              missionPlanReason: { type: Type.STRING },
              orchestratorSummary: { type: Type.STRING },
            },
          },
        },
      }),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error('Gemini request exceeded 8.5s latency budget.')), 8500)
      ),
    ]);

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new Error('Gemini API returned an empty response payload.');
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    for (const field of REQUIRED_BRIEF_FIELDS) {
      const val = parsed[field];
      if (typeof val !== 'string' || val.trim().length < 8) {
        throw new Error(`Gemini JSON validation failed: missing or invalid '${field}'.`);
      }
    }

    res.json({
      ok: true,
      modelName: 'gemini-4-hydrogen',
      brief: {
        priorityReason: String(parsed.priorityReason).trim(),
        warehouseReason: String(parsed.warehouseReason).trim(),
        allocationReason: String(parsed.allocationReason).trim(),
        routeReason: String(parsed.routeReason).trim(),
        fleetReason: String(parsed.fleetReason).trim(),
        missionPlanReason: String(parsed.missionPlanReason).trim(),
        orchestratorSummary: String(parsed.orchestratorSummary).trim(),
        modelName: 'gemini-4-hydrogen',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gemini orchestration call failed.';
    res.status(200).json({
      ok: false,
      error: message,
      fallbackAvailable: true,
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ReliefSwarm AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
