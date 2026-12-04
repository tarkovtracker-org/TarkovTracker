interface FooterNavItemBase {
  label: string;
}
export type FooterNavItem =
  | (FooterNavItemBase & { to: string; href?: never; onClick?: never })
  | (FooterNavItemBase & { href: string; to?: never; onClick?: never })
  | (FooterNavItemBase & { onClick: () => void; to?: never; href?: never });
