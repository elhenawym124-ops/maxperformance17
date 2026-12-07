# Storefront palette sources

This note records the verified source for brand-color corrections applied to the
`tpl-*` storefront themes. Only colours confirmed from a live reference (CSS
custom properties or `<meta name="theme-color">`) were changed; templates whose
reference demo is password-protected, offline, or unresolvable were left with
their existing category-appropriate palette.

## Verified corrections

| Template | Reference | Primary | Accent | Notes |
|---|---|---|---|---|
| `tpl-038-lean-panel-electronics` | WoodMart — Electronics | `#007bc4` | `#fbbc34` | `--wd-primary-color`, `--wd-alternative-color` |
| `tpl-049-oakline-furniture` | Shopify Prestige — Allure | `#1c1c1c` | `#4d4d4d` | monochrome demo (`prestige-theme-allure.myshopify.com`) |
| `tpl-050-marlin-furniture` | WoodMart — Furniture | `#339059` | `#fbbc34` | `--wd-primary-color`, `--wd-alternative-color` |
| `tpl-058-souq-grocery` | WoodMart — Grocery / Supermarket | `#d12c2c` | `#fbbc34` | `--wd-primary-color`, `--wd-alternative-color` |
| `tpl-060-makhzan-grocery` | Shopify Warehouse | `#557b97` | `#436076` | `<meta name="theme-color">`, primary/hover |
| `tpl-062-khudra-produce` | Elessi — Organic Farm | `#6bad0d` | `#e42e2d` | demo CSS primary + sale accent |
| `tpl-065-qassab-noir` | The Organic Butchery (organicbutchery.co.uk) | `#4A5338` | `#b8a356` | `--gf-green` / `--gf-green-dark` CTA, `--gold` accent, `--bone` rail; display face `--display: 'Fraunces'` mapped to Arabic-first `Amiri` |
| `tpl-066-lahma-fresh` | Farmison (farmison.com) | `#945d5e` | `#648381` | `--color-primary-button-background`, accent |

## Untouched (reference not publicly verifiable)

- Zid/Salla storefronts referenced by descriptive Arabic names could not be
  resolved to a live public URL.
- Kalles demos (`kalles.the4.co/*`) and Elessi demos currently return
  Cloudflare `403` / `404`, so their colour tokens could not be read.
- Shopify Sense / Boost / Symmetry / Origin demo domains resolve to a parked
  page, so no palette was taken from them.

These themes keep their existing palettes until a real reference URL is supplied.

## Contrast pass

A WCAG contrast check ran across all `tpl-*` themes. For accents below `3:1`
against their foreground, the foreground was switched to the higher-contrast of
white / near-black. Muted text below `4.5:1` was nudged one step at a time until
it passed.
