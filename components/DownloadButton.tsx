"use client";
import { forwardRef } from "react";
import { Button } from "@astryxdesign/core/Button";

// A plain <a>, so Next.js never prefetches the download route the way it does for <Link>.
const PlainLink = forwardRef<HTMLAnchorElement, React.AnchorHTMLAttributes<HTMLAnchorElement>>(function PlainLink(props, ref) {
  return <a ref={ref} {...props} />;
});

export default function DownloadButton({ href, label = "Download", size = "sm" }: { href: string; label?: string; size?: "sm" | "md" }) {
  return <Button href={href} as={PlainLink} label={label} size={size} variant="primary" />;
}
