import { NextResponse } from "next/server";
import { supabase } from "../../../lib/supabaseClient";

export async function GET() {
  if (!supabase) {
    return NextResponse.json({
      success: false,
      data: null,
      error: "Supabase not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    });
  }

  const { data, error } = await supabase.from("profiles").select("*");

  return NextResponse.json({
    success: !error,
    data,
    error,
  });
}
