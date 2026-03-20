import { NextResponse } from "next/server";
import OpenAI from "openai";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface ItineraryRequestBody {
  destination?: string;
  startDate?: string;
  endDate?: string;
  budget?: number | string;
  travelers?: number | string;
  preferences?: string;
  specialNotes?: string;
  aiNotes?: string;
  userId?: string | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a mock itinerary so the user always gets *something* back. */
function buildMockItinerary(body: ItineraryRequestBody) {
  const {
    destination = "Bilinmeyen Şehir",
    startDate,
    endDate,
    budget,
    travelers = 1,
  } = body;

  let dayCount = 3;
  if (startDate && endDate) {
    const diff =
      Math.ceil(
        (new Date(endDate).getTime() - new Date(startDate).getTime()) /
          (1000 * 60 * 60 * 24)
      ) + 1;
    if (diff > 0 && diff < 15) dayCount = diff;
  }

  const days = Array.from({ length: dayCount }, (_, i) => ({
    day: i + 1,
    title: `${destination} - Gün ${i + 1}`,
    activities: [
      `${destination} şehir merkezini keşfet`,
      `${destination}'de yerel lezzetleri dene`,
      `${destination}'de keyifli bir yürüyüş yap`,
    ],
  }));

  return {
    destination,
    days,
    estimatedBudget: Number(budget) || dayCount * 150 * Number(travelers || 1),
  };
}

const SYSTEM_PROMPT = `
Sen Türk gezginler için gün gün seyahat planı hazırlayan uzman bir seyahat planlayıcısın.

KURALLAR:
- Gidilecek yer, tarihler, bütçe, kişi sayısı ve tercihlere göre gerçekçi bir plan yap.
- Kültür, yeme-içme, doğa, fotoğraf noktaları ve gizli öneriler karışımı olsun.
- "preferences" ve "specialNotes" alanında geçen her yeri mutlaka bir güne yerleştir.
- Metin Türkçe olsun.

ÇIKTI (sadece geçerli JSON, başka metin yok):
{
  "destination": string,
  "days": [
    { "day": number, "title": string, "activities": string[] }
  ],
  "estimatedBudget": number
}
`.trim();

// ---------------------------------------------------------------------------
// POST handler
// ---------------------------------------------------------------------------
export async function POST(req: Request) {
  const route = "POST /api/generate-itinerary";

  // 1) Parse body --------------------------------------------------------
  let body: ItineraryRequestBody;
  try {
    body = (await req.json()) as ItineraryRequestBody;
  } catch (e) {
    console.error(`[${route}] Body parse error:`, e);
    return NextResponse.json(
      { error: "Invalid request body", code: "INVALID_BODY" },
      { status: 400 }
    );
  }

  // 2) Validate required fields ------------------------------------------
  const missing: string[] = [];
  if (!body.destination) missing.push("destination");
  if (!body.startDate) missing.push("startDate");
  if (!body.endDate) missing.push("endDate");

  if (missing.length > 0) {
    console.error(`[${route}] Missing fields: ${missing.join(", ")}`);
    return NextResponse.json(
      {
        error: `Missing required fields: ${missing.join(", ")}`,
        code: "MISSING_FIELDS",
      },
      { status: 400 }
    );
  }

  // 3) Check API key -----------------------------------------------------
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error(`[${route}] OPENAI_API_KEY is not set — returning mock`);
    return NextResponse.json(buildMockItinerary(body));
  }

  // 4) Build the prompt --------------------------------------------------
  const {
    destination,
    startDate,
    endDate,
    budget = 0,
    travelers = 1,
    preferences = "",
    specialNotes = "",
    aiNotes = "",
  } = body;

  const extraNotes = [specialNotes, aiNotes, preferences]
    .filter(Boolean)
    .join("\n");

  const userPrompt = `
Destination: ${destination}
Start Date: ${startDate}
End Date: ${endDate}
Budget: ${budget}
Travelers: ${travelers}
Preferences / Notes:
${extraNotes || "(yok)"}

Lütfen yukarıdaki formatta JSON seyahat planı oluştur.
  `.trim();

  // 5) Call OpenAI with timeout ------------------------------------------
  try {
    const client = new OpenAI({ apiKey });

    const completion = await client.chat.completions.create(
      {
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        response_format: { type: "json_object" },
      },
      { timeout: 30_000 } // 30-second timeout
    );

    const raw = completion.choices?.[0]?.message?.content;

    if (!raw) {
      console.error(`[${route}] OpenAI returned empty content — using mock`);
      return NextResponse.json(buildMockItinerary(body));
    }

    let itinerary: unknown;
    try {
      itinerary = JSON.parse(raw);
    } catch (parseErr) {
      console.error(`[${route}] JSON parse failed:`, parseErr, raw);
      return NextResponse.json(buildMockItinerary(body));
    }

    return NextResponse.json(itinerary);
  } catch (err: unknown) {
    // Structured server-side logging
    const message =
      err instanceof Error ? err.message : "Unknown error";
    const stack = err instanceof Error ? err.stack : undefined;
    console.error(`[${route}] OpenAI call failed — status: 500`, {
      message,
      stack,
    });

    // If it's an OpenAI auth error, hint at the cause
    if (
      err instanceof OpenAI.AuthenticationError ||
      (err instanceof Error && err.message.includes("401"))
    ) {
      return NextResponse.json(
        { error: "OpenAI authentication failed. Check your API key.", code: "OPENAI_AUTH" },
        { status: 500 }
      );
    }

    // If it's a timeout / abort, return 504
    if (err instanceof Error && err.name === "AbortError") {
      return NextResponse.json(
        { error: "AI request timed out. Please try again.", code: "TIMEOUT" },
        { status: 504 }
      );
    }

    // Fallback: return mock so the user still gets something
    console.error(`[${route}] Returning mock itinerary as fallback`);
    return NextResponse.json(buildMockItinerary(body));
  }
}
