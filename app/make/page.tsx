import type { Metadata } from "next";
import ToolGrid from "@/components/ToolGrid";
import IdeaMatch from "./IdeaMatch";

export const metadata: Metadata = {
  title: "Make it now · Filamint",
  description: "Design a name sign, keyring, box, hook, phone stand, plant pot, coaster or bracket in your own size and see it in 3D straight away.",
};

export default function MakePage() {
  return (
    <div className="wrap" style={{ padding: "40px 20px" }}>
      <h1 style={{ margin: 0 }}>Make it now</h1>
      <p className="muted" style={{ margin: "6px 0 24px" }}>Type your details and see your design in 3D straight away. No waiting. Save it when you like it, then print it yourself or send it to our printer.</p>
      <IdeaMatch />
      <div style={{ height: 24 }} />
      <ToolGrid />
    </div>
  );
}
