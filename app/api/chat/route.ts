import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/*  Validation limits                                                  */
/* ------------------------------------------------------------------ */

const MAX_MESSAGES = 30;
const MAX_CONTENT_LEN = 1500;

/* ------------------------------------------------------------------ */
/*  Environment snapshot (safe — never includes the full key)          */
/* ------------------------------------------------------------------ */

function envSnapshot() {
  const key = process.env.OPENAI_API_KEY ?? "";
  return {
    hasKey: key.length > 0,
    keyPrefix: key.length >= 4 ? key.slice(0, 7) + "..." : null,
    vercel: !!process.env.VERCEL,
    vercelEnv: process.env.VERCEL_ENV ?? null,
    vercelUrl: process.env.VERCEL_URL ?? null,
    nodeEnv: process.env.NODE_ENV ?? null,
  };
}

/* ------------------------------------------------------------------ */
/*  Pathory system prompt (used as `instructions` in Responses API)    */
/* ------------------------------------------------------------------ */

function buildInstructions(
  ctx?: {
    page?: string;
    destination?: string;
    startDate?: string;
    endDate?: string;
    tempo?: string;
    selectedDay?: string;
    budget?: string;
    travelers?: string;
    note?: string;
  },
) {
  let base = `Sen Pathory asistanısın — plan-first seyahat planlama motoru.
Kurallar:
- Kısa ve net cevap ver (en fazla 3-4 cümle).
- Kullanıcı plan düzenlemesi isterse küçük bir "patch" listesi ver, uzun paragraflar yazma.
- Yalnızca gerektiğinde açıklama iste.
- Türkçe konuş.
- Seyahat planlamayla ilgili olmayan sorulara kibarca reddet.
- Emoji kullanma.`;

  if (ctx?.page === "home") {
    base += `\nKullanıcı ana sayfada. Hızlı başlatma formunu dolduruyor olabilir.`;
    if (ctx.destination) base += `\nDestiasyon: ${ctx.destination}`;
    if (ctx.startDate && ctx.endDate)
      base += `\nTarih: ${ctx.startDate} – ${ctx.endDate}`;
    if (ctx.tempo) base += `\nTempo: ${ctx.tempo}`;
    if (ctx.selectedDay) base += `\nSeçili gün: ${ctx.selectedDay}`;
  }

  if (ctx?.page === "new-trip") {
    base += `\nKullanıcı yeni seyahat oluşturma sayfasında.`;
    if (ctx.destination) base += `\nDestiasyon: ${ctx.destination}`;
    if (ctx.startDate && ctx.endDate)
      base += `\nTarih: ${ctx.startDate} – ${ctx.endDate}`;
    if (ctx.budget) base += `\nBütçe: ${ctx.budget}`;
    if (ctx.travelers) base += `\nKişi: ${ctx.travelers}`;
    if (ctx.note) base += `\nKullanıcı notu: ${ctx.note}`;
  }

  return base;
}

/* ------------------------------------------------------------------ */
/*  Convert chat messages → Responses API input array                  */
/*                                                                     */
/*  user      → { role: "user", content: "..." }                      */
/*  assistant → full message object with output_text content           */
/* ------------------------------------------------------------------ */

function toResponsesInput(
  cleaned: { role: "user" | "assistant"; content: string }[],
) {
  return cleaned.map((m) => {
    if (m.role === "user") {
      return { role: "user" as const, content: m.content };
    }
    return {
      type: "message" as const,
      role: "assistant" as const,
      status: "completed" as const,
      content: [
        { type: "output_text" as const, text: m.content, annotations: [] },
      ],
    };
  });
}

/* ------------------------------------------------------------------ */
/*  Error codes (used by both server and client)                       */
/* ------------------------------------------------------------------ */

const ERR = {
  ENV_MISSING: "ENV_MISSING",
  INVALID_JSON: "INVALID_JSON",
  MESSAGES_REQUIRED: "MESSAGES_REQUIRED",
  TOO_MANY_MESSAGES: "TOO_MANY_MESSAGES",
  NO_VALID_MESSAGES: "NO_VALID_MESSAGES",
  OPENAI_AUTH: "OPENAI_AUTH",
  RATE_LIMIT: "RATE_LIMIT",
  MODEL_NOT_FOUND: "MODEL_NOT_FOUND",
  OPENAI_ERROR: "OPENAI_ERROR",
  PARSE_FAILED: "PARSE_FAILED",
  INTERNAL: "INTERNAL",
} as const;

/* ------------------------------------------------------------------ */
/*  GET /api/chat — debug probe (never returns full key)               */
/* ------------------------------------------------------------------ */

export async function GET() {
  const env = envSnapshot();
  return NextResponse.json({
    ok: true,
    route: "/api/chat",
    timestamp: new Date().toISOString(),
    ...env,
  });
}

/* ------------------------------------------------------------------ */
/*  POST /api/chat                                                     */
/* ------------------------------------------------------------------ */

export async function POST(req: NextRequest) {
  const env = envSnapshot();

  try {
    /* ---- Step: env check ---- */
    if (!env.hasKey) {
      console.error(
        "[/api/chat] OPENAI_API_KEY missing.",
        JSON.stringify({ vercel: env.vercel, vercelEnv: env.vercelEnv, nodeEnv: env.nodeEnv }),
      );
      return NextResponse.json(
        {
          error: ERR.ENV_MISSING,
          message: "OpenAI API key is not configured on the server.",
          debug: { step: "env_check", ...env },
        },
        { status: 500 },
      );
    }

    /* ---- Step: parse body ---- */
    let body: {
      messages?: { role: string; content: string }[];
      context?: Record<string, string>;
    };

    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        {
          error: ERR.INVALID_JSON,
          message: "Request body is not valid JSON.",
          debug: { step: "parse_body", ...env },
        },
        { status: 400 },
      );
    }

    /* ---- Step: validate messages ---- */
    const { messages, context } = body;

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        {
          error: ERR.MESSAGES_REQUIRED,
          message: "messages array is required and must not be empty.",
          debug: { step: "validate_messages", ...env },
        },
        { status: 400 },
      );
    }

    if (messages.length > MAX_MESSAGES) {
      return NextResponse.json(
        {
          error: ERR.TOO_MANY_MESSAGES,
          message: `Too many messages (max ${MAX_MESSAGES}).`,
          debug: { step: "validate_messages", ...env },
        },
        { status: 400 },
      );
    }

    /* ---- Step: sanitize messages ---- */
    const cleaned = messages
      .filter(
        (m) =>
          m &&
          typeof m.role === "string" &&
          typeof m.content === "string" &&
          ["user", "assistant"].includes(m.role),
      )
      .map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content.slice(0, MAX_CONTENT_LEN),
      }));

    if (cleaned.length === 0) {
      return NextResponse.json(
        {
          error: ERR.NO_VALID_MESSAGES,
          message: "No valid user/assistant messages found after filtering.",
          debug: { step: "sanitize_messages", ...env },
        },
        { status: 400 },
      );
    }

    /* ---- Step: build instructions + input ---- */
    const instructions = buildInstructions(context);
    const input = toResponsesInput(cleaned);

    /* ---- Step: openai call (Responses API) ---- */
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        instructions,
        input,
        temperature: 0.4,
        max_output_tokens: 300,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(
        "[/api/chat] OpenAI error:",
        res.status,
        errText.slice(0, 500),
      );

      let code: string;
      let message: string;
      if (res.status === 401) {
        code = ERR.OPENAI_AUTH;
        message = "OpenAI rejected the API key (401). Verify the key is valid and not revoked.";
      } else if (res.status === 429) {
        code = ERR.RATE_LIMIT;
        message = "OpenAI rate limit reached (429). Try again shortly.";
      } else if (res.status === 404) {
        code = ERR.MODEL_NOT_FOUND;
        message = "OpenAI model or endpoint not found (404). The model may not be available for this key.";
      } else {
        code = ERR.OPENAI_ERROR;
        message = `OpenAI returned status ${res.status}. Check server logs.`;
      }

      return NextResponse.json(
        {
          error: code,
          message,
          debug: { step: "openai_call", openaiStatus: res.status, ...env },
        },
        { status: 502 },
      );
    }

    /* ---- Step: parse response ---- */
    const data = await res.json();

    const reply =
      (typeof data.output_text === "string" && data.output_text.trim()) ||
      data?.output?.[0]?.content?.[0]?.text?.trim() ||
      "";

    if (!reply) {
      console.error("[/api/chat] Empty reply from OpenAI. Response keys:", Object.keys(data));
      return NextResponse.json(
        {
          error: ERR.PARSE_FAILED,
          message: "OpenAI returned an empty response.",
          debug: { step: "parse_response", ...env },
        },
        { status: 502 },
      );
    }

    return NextResponse.json({ reply });
  } catch (err) {
    console.error("[/api/chat] Unexpected:", (err as Error).message);
    return NextResponse.json(
      {
        error: ERR.INTERNAL,
        message: "An unexpected server error occurred.",
        debug: { step: "unknown", ...env },
      },
      { status: 500 },
    );
  }
}
