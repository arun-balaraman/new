"use client";
import { forwardRef } from "react";
import { Button } from "@astryxdesign/core/Button";

// A plain <a>, so Next.js never prefetches the download route the way it does for <Link>.
const PlainLink = forwardRef<HTMLAnchorElement, React.AnchorHTMLAttributes<HTMLAnchorElement>>(function PlainLink(props, ref) {
  return <a ref={ref} {...props} />;
});

export default function DownloadButton({ href, label = "Download", size = "sm", variant = "primary" }: { href: string; label?: string; size?: "sm" | "md"; variant?: "primary" | "secondary" | "ghost" }) {
  return <Button href={href} as={PlainLink} label={label} size={size} variant={variant} />;
}
