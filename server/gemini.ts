import { GoogleGenAI } from '@google/genai';

function getClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface AquaContext {
  userName: string;
  role: string;
  buildingName: string;
  city: string;
  roofAreaSqm: number;
  roofMaterial: string;
  runoffCoeff: number;
  tanks: Array<{
    name: string;
    capacityLitres: number;
    currentLitres: number;
    pct: number;
    pumpStatus: string;
    valveStatus: string;
  }>;
  waterQuality?: {
    ph: number;
    turbidityNtu: number;
    tdsPpm: number;
    temperatureC: number;
  };
  forecasts: Array<{
    horizon: string;
    rainMm: number;
    probability: number;
    intensity: string;
  }>;
  activeAlerts: string[];
}

export async function generateAquaAIReply(
  userPrompt: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  context: AquaContext
): Promise<string> {
  const ai = getClient();
  if (!ai) {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Configure GEMINI_API_KEY in Settings > Secrets to enable AquaAI responses.'
    );
  }

  const systemInstruction = `You are AquaAI, the intelligent water engineering assistant inside IMBRIX AI ("Intelligence That Turns Rain Into Resources").
Be concise, engineering-grounded, and practical.
IMPORTANT SAFETY & ACCURACY RULES:
1. Never invent live sensor readings. Only cite the real-time telemetry and database context provided below.
2. Never claim water is safe for drinking/potable consumption based solely on pH, turbidity, TDS, or EC sensors — always state that microbiological & lab testing is required for potable verification.
3. Never suggest overriding hardware safety cutoffs or overflow lockouts.
4. Clearly note when telemetry is marked DEMO DATA vs hardware ESP32 input.

LIVE BUILDING & TELEMETRY CONTEXT:
- User: ${context.userName} (${context.role})
- Building: ${context.buildingName}, ${context.city}
- Rooftop Catchment: ${context.roofAreaSqm} m², ${context.roofMaterial} (Runoff Coeff: ${context.runoffCoeff})
- Tanks: ${context.tanks.map(t => `${t.name}: ${t.currentLitres}/${t.capacityLitres} L (${t.pct}%), Pump=${t.pumpStatus}, Valve=${t.valveStatus}`).join(' | ')}
- Latest Water Quality (Non-potable screening): ${context.waterQuality ? `pH ${context.waterQuality.ph}, Turbidity ${context.waterQuality.turbidityNtu} NTU, TDS ${context.waterQuality.tdsPpm} ppm, Temp ${context.waterQuality.temperatureC}°C` : 'No readings'}
- Upcoming Rain Forecasts: ${context.forecasts.map(f => `${f.horizon}: ${f.rainMm}mm (${f.probability}%, ${f.intensity})`).join(' | ')}
- Active Alerts: ${context.activeAlerts.length > 0 ? context.activeAlerts.join('; ') : 'None'}`;

  const recentHistory = history.slice(-6).map((m) => `${m.role === 'user' ? 'User' : 'AquaAI'}: ${m.content}`).join('\n');
  const fullInput = recentHistory
    ? `Previous conversation:\n${recentHistory}\n\nCurrent user question: ${userPrompt}`
    : userPrompt;

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: fullInput,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('AquaAI received an empty response from the Gemini API.');
  }
  return text;
}

export interface RooftopVisionAnalysis {
  estimatedAreaSqm: number;
  detectedMaterial: string;
  detectedRoofType: string;
  suggestedRunoffCoeff: number;
  obstructionPct: number;
  confidence: number;
  notes: string;
  method: 'gemini_vision' | 'cv_heuristic';
}

export async function analyzeRooftopImageWithAI(
  base64Data: string,
  mimeType: string
): Promise<RooftopVisionAnalysis> {
  const ai = getClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured. Switching to manual/geometric estimation.');
  }

  const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: [
      {
        type: 'image',
        mime_type: mimeType || 'image/jpeg',
        data: cleanBase64,
      },
      {
        type: 'text',
        text: 'Analyze this rooftop image for rainwater harvesting catchment potential. Estimate total harvestable roof area in square meters (reasonable building scale 80-2500), roof material (Concrete, Metal Sheet, Clay Tile, Gravel Membrane, or Green Roof), roof geometry type (Flat Catchment, Sloped Gable, or Terraced Flat), recommended runoff coefficient (0.45-0.95), percentage of roof occupied by HVAC/solar obstructions (0-60), confidence (0.5-0.98), and concise engineering notes.',
      },
    ],
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          estimatedAreaSqm: { type: 'number' },
          detectedMaterial: { type: 'string' },
          detectedRoofType: { type: 'string' },
          suggestedRunoffCoeff: { type: 'number' },
          obstructionPct: { type: 'number' },
          confidence: { type: 'number' },
          notes: { type: 'string' },
        },
        required: [
          'estimatedAreaSqm',
          'detectedMaterial',
          'detectedRoofType',
          'suggestedRunoffCoeff',
          'obstructionPct',
          'confidence',
          'notes',
        ],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Empty response from Gemini Vision.');
  }
  const parsed = JSON.parse(raw) as Omit<RooftopVisionAnalysis, 'method'>;
  return {
    ...parsed,
    method: 'gemini_vision',
  };
}
