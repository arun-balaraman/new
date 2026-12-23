"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/VStack";
import { Text } from "@astryxdesign/core/Text";
import { postJson } from "@/lib/fetchjson";

type Props = {
  endpoint: string; body?: unknown; label: string;
  variant?: "primary" | "secondary" | "ghost"; size?: "sm" | "md" | "lg"; width?: string;
};

export default function PayButton({ endpoint, body, label, variant = "primary", size = "md", width }: Props) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <VStack gap={1} hAlign={width ? "stretch" : "start"}>
      <Button label={label} variant={variant} size={size} width={width} isLoading={busy} onClick={async () => {
        setBusy(true); setErr("");
        const r = await postJson(endpoint, body);
        if (r.status === 401) { location.href = "/login?next=" + encodeURIComponent(location.pathname); return; }
        if (r.ok && typeof r.data.url === "string" && r.data.url.startsWith("https://")) { location.href = r.data.url; return; }
        setErr(r.data.error ?? "Something went wrong"); setBusy(false);
      }} />
      {err && <Text type="supporting" color="accent" role="alert">{err}</Text>}
    </VStack>
  );
}
