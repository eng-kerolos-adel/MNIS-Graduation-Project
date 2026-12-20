"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** The former strategist page is now part of the Ministry AI Center (forecasts, Q&A, directives). */
export default function AiStrategistRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/analytics/ai-center");
  }, [router]);
  return null;
}
