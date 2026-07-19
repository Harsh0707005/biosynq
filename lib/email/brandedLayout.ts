/**
 * Shared HTML shell for transactional emails — matches Uveraa dashboard theme
 * (orange #FF4800, ink #111111, DM Sans / DM Serif Display).
 */

export const EMAIL_BRAND = {
  orange: '#FF4800',
  orangeLight: '#FFF5F0',
  black: '#111111',
  grey: '#F4F4F4',
  rule: '#EEEEEE',
  muted: '#8a8a84',
  inkMid: '#555555',
  white: '#FFFFFF',
  green: '#1B5E3F',
} as const;

export function appBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ||
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ||
    process.env.NEXTAUTH_URL?.replace(/\/$/, '') ||
    'https://uveraa.com'
  );
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface BrandedEmailContent {
  /** Small uppercase label above the headline */
  eyebrow?: string;
  headline: string;
  /** One short supporting sentence under the headline */
  intro?: string;
  /** Main HTML body (already escaped / trusted fragments) */
  bodyHtml: string;
  /** Optional primary CTA */
  cta?: { label: string; href: string };
}

/** Full HTML document for a branded Uveraa transactional email. */
export function renderBrandedEmail(content: BrandedEmailContent): string {
  const { orange, orangeLight, black, grey, rule, muted, inkMid, white } = EMAIL_BRAND;
  const dashboardUrl = `${appBaseUrl()}/dashboard`;
  const cta = content.cta ?? { label: 'Open your dashboard', href: dashboardUrl };
  const eyebrow = content.eyebrow
    ? `<p style="margin:0 0 10px;font-family:'DM Mono',ui-monospace,monospace;font-size:10px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:${muted};">${escapeHtml(content.eyebrow)}</p>`
    : '';
  const intro = content.intro
    ? `<p style="margin:0 0 22px;font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:${inkMid};">${escapeHtml(content.intro)}</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <title>Uveraa</title>
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Serif+Display:ital@0;1&family=DM+Mono:wght@500&display=swap" rel="stylesheet" />
</head>
<body style="margin:0;padding:0;background:${grey};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${grey};padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${white};border-radius:16px;overflow:hidden;border:1px solid ${rule};">
          <!-- Header -->
          <tr>
            <td style="background:${black};padding:22px 28px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:13px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:${white};">
                    Uveraa
                  </td>
                  <td align="right" style="font-family:'DM Mono',ui-monospace,monospace;font-size:10px;letter-spacing:0.08em;text-transform:uppercase;color:rgba(255,255,255,0.55);">
                    Personalized nutrition
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Accent bar -->
          <tr>
            <td style="height:3px;background:${orange};font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:32px 28px 28px;">
              ${eyebrow}
              <h1 style="margin:0 0 12px;font-family:'DM Serif Display',Georgia,serif;font-size:28px;font-weight:400;line-height:1.2;color:${black};">
                ${escapeHtml(content.headline)}
              </h1>
              ${intro}
              <div style="font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:${black};">
                ${content.bodyHtml}
              </div>
              <!-- CTA -->
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 0;">
                <tr>
                  <td style="border-radius:12px;background:${black};">
                    <a href="${escapeHtml(cta.href)}" style="display:inline-block;padding:14px 22px;font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:14px;font-weight:600;color:${white};text-decoration:none;">
                      ${escapeHtml(cta.label)}
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Soft tip band -->
          <tr>
            <td style="padding:0 28px 28px;">
              <div style="background:${orangeLight};border-radius:12px;padding:14px 16px;font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:${inkMid};">
                Questions? Reply to this email or message us on WhatsApp — we're here for you.
              </div>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="border-top:1px solid ${rule};padding:20px 28px 24px;background:#FAFAFA;">
              <p style="margin:0 0 4px;font-family:'DM Serif Display',Georgia,serif;font-size:16px;color:${black};">
                Team Uveraa
              </p>
              <p style="margin:0;font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:${muted};">
                Personalized supplements, clinically guided.<br />
                <a href="${escapeHtml(appBaseUrl())}" style="color:${orange};text-decoration:none;">uveraa.com</a>
              </p>
            </td>
          </tr>
        </table>
        <p style="margin:16px 0 0;font-family:'DM Sans',Helvetica,Arial,sans-serif;font-size:11px;color:${muted};max-width:560px;">
          You’re receiving this because you placed an order with Uveraa.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** Plain-text footer used across transactional emails. */
export function plainTextSignOff(): string {
  return `\n\n—\nTeam Uveraa\nhttps://uveraa.com`;
}
