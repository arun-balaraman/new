import { Banner } from "@astryxdesign/core/Banner";

/** One-line status message (success, warning or error) in the Astryx banner style. */
export default function Notice({ tone, children }: { tone: "success" | "warning" | "error" | "info"; children: React.ReactNode }) {
  return <Banner status={tone} title={children} />;
}
