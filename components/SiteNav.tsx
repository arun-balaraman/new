"use client";
import { usePathname } from "next/navigation";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import { Button } from "@astryxdesign/core/Button";

type Props = { signedIn: boolean; isAdmin: boolean; showPhoto: boolean };

export default function SiteNav({ signedIn, isAdmin, showPhoto }: Props) {
  const path = usePathname();
  const on = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const items: [string, string][] = [
    ["/make", "Make it now"],
    ["/ideas", "Your ideas"],
    ["/print", "Your prints"],
    ...(showPhoto ? [["/create", "Photo to 3D"] as [string, string]] : []),
    ["/store", "Store"],
    ["/pricing", "Pricing"],
    ...(isAdmin ? [["/admin", "Admin"] as [string, string]] : []),
  ];
  return (
    <TopNav
      label="Filamint"
      heading={<TopNavHeading heading="Filamint" headingHref="/" subheading="3D designs, made daily" />}
      startContent={<>{items.map(([href, label]) => <TopNavItem key={href} href={href} label={label} isSelected={on(href)} />)}</>}
      endContent={signedIn
        ? <Button href="/account" label="Account" variant="secondary" size="sm" />
        : <Button href="/login" label="Sign in" variant="primary" size="sm" />}
    />
  );
}
