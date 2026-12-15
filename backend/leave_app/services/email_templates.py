import html
import os
from datetime import datetime, timedelta, timezone

from flask import current_app


def _frontend_base_url():
    """Resolve the frontend portal URL for email links and footer metadata."""
    raw_origins = current_app.config.get("CORS_ALLOWED_ORIGINS") or os.environ.get("CORS_ALLOWED_ORIGINS", "")
    for origin in str(raw_origins).split(","):
        cleaned = origin.strip().rstrip("/")
        if cleaned and cleaned != "*" and cleaned.startswith("http"):
            return cleaned
    return "https://permitackfrontend.vercel.app"


def _support_contact_email():
    """Resolve institutional support contact address from mail config."""
    try:
        sender = current_app.config.get("MAIL_DEFAULT_SENDER") or os.environ.get("MAIL_DEFAULT_SENDER")
        if sender and "@" in str(sender):
            return str(sender).strip()
    except RuntimeError:
        pass
    return "support@permitrack.edu"


def _format_date_range(start_date, end_date=None):
    """Format single date or date range like '16 - 17 Dec 2026' or '18 Dec 2026'."""
    if end_date is None or end_date == start_date:
        return start_date.strftime("%d %b %Y")
    if start_date.year == end_date.year and start_date.month == end_date.month:
        return f"{start_date.strftime('%d')} - {end_date.strftime('%d %b %Y')}"
    if start_date.year == end_date.year:
        return f"{start_date.strftime('%d %b')} - {end_date.strftime('%d %b %Y')}"
    return f"{start_date.strftime('%d %b %Y')} - {end_date.strftime('%d %b %Y')}"


def _format_ist_timestamp(utc_dt):
    """Format naive UTC datetime into IST timestamp like '15 Dec 2026, 10:24 PM IST'."""
    ist_dt = utc_dt + timedelta(hours=5, minutes=30)
    return f"{ist_dt.strftime('%d %b %Y, %I:%M %p')} IST"


# ---------------------------------------------------------------------------
# Lucide-inspired inline SVG icons (email-client compatible, zero emojis)
# ---------------------------------------------------------------------------
_SVG_INNER = {
    "user": '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    "graduation_cap": '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
    "id_card": '<rect width="18" height="14" x="3" y="5" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M6.5 14.5c.6-1 1.5-1.5 2.5-1.5s1.9.5 2.5 1.5M14 10h4M14 13.5h3"/>',
    "file_check": '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m9 15 2 2 4-4"/>',
    "file_text": '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8M16 13H8M16 17H8"/>',
    "calendar": '<path d="M8 2v4M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    "edit": '<path d="M12 20h9"/><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838.838-2.872a2 2 0 0 1 .506-.854z"/>',
    "clock": '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    "message": '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    "shield": '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
    "key": '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    "check": '<path d="M20 6 9 17l-5-5"/>',
    "x": '<path d="M18 6 6 18M6 6l12 12"/>',
    "alert_circle": '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
    "info": '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    "award": '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
    "megaphone": '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    "external_link": '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    "arrow_right": '<path d="M5 12h14M12 5l7 7-7 7"/>',
}


def _svg_icon(name, color="#2563EB", size=16, stroke_width=2):
    inner = _SVG_INNER.get(name, _SVG_INNER["info"])
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" '
        f'viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="{stroke_width}" '
        f'stroke-linecap="round" stroke-linejoin="round" style="display:block;vertical-align:middle;">'
        f"{inner}</svg>"
    )


def _status_emblem_svg(tone, badge_label):
    """Build the clean document + corner status icon matching the reference header badge."""
    palette = {
        "success": ("#16A34A", "#DCFCE7", _SVG_INNER["check"]),
        "danger": ("#DC2626", "#FEE2E2", _SVG_INNER["x"]),
        "warning": ("#D97706", "#FEF3C7", _SVG_INNER["clock"]),
        "info": ("#2563EB", "#DBEAFE", _SVG_INNER["info"]),
    }
    fg, bg, badge_inner = palette.get(tone, palette["info"])
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="56" height="48" viewBox="0 0 56 48" '
        f'fill="none" style="display:block;margin:0 auto;">'
        f'<rect x="6" y="3" width="32" height="38" rx="5" fill="#F8FAFC" stroke="#172B78" stroke-width="1.8"/>'
        f'<path d="M27 3v9a2 2 0 0 0 2 2h9" stroke="#172B78" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'
        f'<path d="M13 15h10M13 21h14M13 27h9" stroke="#94A3B8" stroke-width="1.8" stroke-linecap="round"/>'
        f'<circle cx="39" cy="33" r="11.5" fill="{fg}" stroke="#FFFFFF" stroke-width="2.5"/>'
        f'<g transform="translate(31.5, 25.5) scale(0.625)" stroke="#FFFFFF" stroke-width="3" '
        f'stroke-linecap="round" stroke-linejoin="round" fill="none">{badge_inner}</g>'
        f"</svg>"
    )


NOTIFICATION_VARIANTS = {
    "application_approved": {
        "category": "Application Decision",
        "badge": "APPROVED",
        "tone": "success",
        "details_title": "Application Details",
        "details_icon": "file_check",
    },
    "application_rejected": {
        "category": "Application Decision",
        "badge": "REJECTED",
        "tone": "danger",
        "details_title": "Application Details",
        "details_icon": "file_text",
    },
    "application_submitted": {
        "category": "Application Submission",
        "badge": "SUBMITTED",
        "tone": "info",
        "details_title": "Submission Details",
        "details_icon": "file_text",
    },
    "application_pending": {
        "category": "Workflow Update",
        "badge": "PENDING",
        "tone": "warning",
        "details_title": "Application Details",
        "details_icon": "clock",
    },
    "leave_update": {
        "category": "Leave Management",
        "badge": "UPDATED",
        "tone": "info",
        "details_title": "Leave Request Details",
        "details_icon": "calendar",
    },
    "course_enrollment": {
        "category": "Academic Registry",
        "badge": "ENROLLED",
        "tone": "success",
        "details_title": "Course Enrollment Details",
        "details_icon": "graduation_cap",
    },
    "assessment_results": {
        "category": "Academic Assessment",
        "badge": "COMPLETED",
        "tone": "info",
        "details_title": "Assessment Summary",
        "details_icon": "file_check",
    },
    "certification_update": {
        "category": "Certifications",
        "badge": "COMPLETED",
        "tone": "success",
        "details_title": "Certification Details",
        "details_icon": "award",
    },
    "password_reset": {
        "category": "Account Security",
        "badge": "PASSWORD RESET",
        "tone": "info",
        "details_title": "Verification Details",
        "details_icon": "shield",
    },
    "account_verification": {
        "category": "Account Verification",
        "badge": "VERIFIED",
        "tone": "success",
        "details_title": "Account Details",
        "details_icon": "shield",
    },
    "general_announcement": {
        "category": "Institutional Notice",
        "badge": "ANNOUNCEMENT",
        "tone": "info",
        "details_title": "Announcement Details",
        "details_icon": "megaphone",
    },
}

_TONE_STYLES = {
    "success": {
        "accent": "#16A34A",
        "circle_bg": "#DCFCE7",
        "badge_bg": "#DCFCE7",
        "badge_border": "#86EFAC",
        "badge_text": "#15803D",
        "alert_bg": "#F0FDF4",
        "alert_border": "#BBF7D0",
        "status_icon": "check",
        "alert_icon": "check",
    },
    "danger": {
        "accent": "#DC2626",
        "circle_bg": "#FEE2E2",
        "badge_bg": "#FEE2E2",
        "badge_border": "#FCA5A5",
        "badge_text": "#B91C1C",
        "alert_bg": "#FEF2F2",
        "alert_border": "#FECACA",
        "status_icon": "x",
        "alert_icon": "alert_circle",
    },
    "warning": {
        "accent": "#D97706",
        "circle_bg": "#FEF3C7",
        "badge_bg": "#FEF3C7",
        "badge_border": "#FCD34D",
        "badge_text": "#B45309",
        "alert_bg": "#FFFBEB",
        "alert_border": "#FDE68A",
        "status_icon": "clock",
        "alert_icon": "alert_circle",
    },
    "info": {
        "accent": "#2563EB",
        "circle_bg": "#DBEAFE",
        "badge_bg": "#EFF6FF",
        "badge_border": "#BFDBFE",
        "badge_text": "#1D4ED8",
        "alert_bg": "#EFF6FF",
        "alert_border": "#BFDBFE",
        "status_icon": "info",
        "alert_icon": "info",
    },
}


def render_enterprise_email(
    *,
    variant="application_approved",
    recipient_name,
    intro_prefix,
    intro_highlight,
    intro_suffix,
    rows,
    notice_lines,
    cta_label="View Application Details",
    cta_path="/",
    highlight_code=None,
    badge_override=None,
    category_override=None,
    details_title_override=None,
):
    """
    Render a clean, enterprise SaaS HTML email (Deep Navy #172B78 + Royal Blue #2563EB
    with Inter typography and inline Lucide-style outline SVG icons) and plain-text fallback.
    """
    spec = NOTIFICATION_VARIANTS.get(variant, NOTIFICATION_VARIANTS["general_announcement"])
    tone_key = spec["tone"]
    tone = _TONE_STYLES[tone_key]

    badge_text = badge_override or spec["badge"]
    category_text = category_override or spec["category"]
    details_title = details_title_override or spec["details_title"]
    details_icon_svg = _svg_icon(spec["details_icon"], color="#FFFFFF", size=15, stroke_width=2)

    portal_url = _frontend_base_url()
    cta_url = f"{portal_url}{cta_path}" if cta_path.startswith("/") else cta_path
    support_email = _support_contact_email()
    year_now = datetime.now(timezone.utc).year

    # Build clean rows with inline Lucide SVG icons
    row_html_parts = []
    text_lines = [
        f"PERMITRACK | {category_text} [{badge_text}]",
        f"Dear {recipient_name},",
        "",
        f"{intro_prefix}{intro_highlight}{intro_suffix}",
        "",
        f"{details_title}:",
    ]

    for idx, row in enumerate(rows):
        icon_name = row.get("icon", "info")
        icon_color = row.get("icon_color", "#2563EB")
        label = str(row.get("label", ""))
        value = str(row.get("value", ""))
        sub_value = row.get("sub_value")

        border_bottom = "" if idx == len(rows) - 1 else "border-bottom:1px solid #F1F5F9;"
        esc_label = html.escape(label)
        esc_value = html.escape(value)

        sub_html = ""
        sub_text = ""
        if sub_value:
            esc_sub = html.escape(str(sub_value))
            sub_html = f'<div style="font-size:12px;font-weight:400;color:#64748B;margin-top:2px;">({esc_sub})</div>'
            sub_text = f" ({sub_value})"

        text_lines.append(f"- {label}: {value}{sub_text}")

        icon_svg = _svg_icon(icon_name, color=icon_color, size=16, stroke_width=2)
        row_html_parts.append(
            f'<tr>'
            f'<td style="padding:10px 8px 10px 0;width:28px;vertical-align:top;{border_bottom}">{icon_svg}</td>'
            f'<td style="padding:10px 8px 10px 0;width:162px;vertical-align:top;font-size:13px;font-weight:500;color:#64748B;white-space:nowrap;{border_bottom}">{esc_label}</td>'
            f'<td style="padding:10px 10px 10px 0;width:12px;vertical-align:top;font-size:13px;font-weight:600;color:#94A3B8;{border_bottom}">:</td>'
            f'<td style="padding:10px 0;vertical-align:top;font-size:13.5px;font-weight:600;color:#111827;line-height:1.4;{border_bottom}">{esc_value}{sub_html}</td>'
            f"</tr>"
        )

    highlight_html = ""
    if highlight_code:
        esc_code = html.escape(str(highlight_code))
        highlight_html = (
            f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" '
            f'style="margin-top:16px;background-color:#F8FAFC;border:1px dashed #2563EB;border-radius:10px;">'
            f'<tr><td align="center" style="padding:16px 14px;">'
            f'<div style="font-size:11px;font-weight:600;letter-spacing:0.12em;color:#64748B;text-transform:uppercase;margin-bottom:6px;">One-Time Verification Code</div>'
            f'<div style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:0.26em;color:#172B78;">{esc_code}</div>'
            f"</td></tr></table>"
        )
        text_lines.append(f"OTP Code: {highlight_code}")

    notice_html_lines = "<br />".join(html.escape(line) for line in notice_lines if line)
    for line in notice_lines:
        if line:
            text_lines.append(line)

    text_lines.extend(
        [
            "",
            f"{cta_label}: {cta_url}",
            "",
            f"PermiTrack Academic Management System | {portal_url} | Support: {support_email}",
            "This is an automated institutional notification. Please do not reply directly unless specified.",
            f"Copyright (c) {year_now} PermiTrack. All rights reserved.",
        ]
    )
    text_body = "\n".join(text_lines)

    status_circle_svg = _svg_icon(tone["status_icon"], color=tone["accent"], size=20, stroke_width=2.4)
    alert_icon_svg = _svg_icon(tone["alert_icon"], color=tone["accent"], size=18, stroke_width=2.2)
    cta_icon_svg = _svg_icon("external_link", color="#FFFFFF", size=14, stroke_width=2.1)
    cta_arrow_svg = _svg_icon("arrow_right", color="#FFFFFF", size=14, stroke_width=2.1)
    header_cap_svg = _svg_icon("graduation_cap", color="#FFFFFF", size=18, stroke_width=2)
    doc_emblem_svg = _status_emblem_svg(tone_key, badge_text)

    esc_recipient = html.escape(recipient_name)
    esc_intro = (
        f'{html.escape(intro_prefix)}'
        f'<strong style="color:{tone["accent"]};font-weight:700;">{html.escape(intro_highlight)}</strong>'
        f'{html.escape(intro_suffix)}'
    )
    rows_joined = "".join(row_html_parts)

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PermiTrack - {html.escape(category_text)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,Helvetica,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F1F5F9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;box-shadow:0 8px 24px rgba(23,43,120,0.06);overflow:hidden;">

          <!-- 1. Minimal Enterprise Header -->
          <tr>
            <td style="padding:18px 26px;background-color:#FFFFFF;border-bottom:1px solid #E2E8F0;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left" valign="middle">
                    <table role="presentation" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" style="padding-right:10px;">
                          <table role="presentation" cellspacing="0" cellpadding="0" style="width:34px;height:34px;border-radius:8px;background-color:#172B78;">
                            <tr><td align="center" valign="middle">{header_cap_svg}</td></tr>
                          </table>
                        </td>
                        <td valign="middle">
                          <div style="font-size:14px;font-weight:700;letter-spacing:0.06em;color:#172B78;line-height:1.2;">PERMITRACK</div>
                          <div style="font-size:11px;font-weight:500;color:#64748B;margin-top:1px;">University Academic &amp; Leave Portal</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 10px;border-radius:9999px;background-color:#F8FAFC;border:1px solid #E2E8F0;font-size:11px;font-weight:600;color:#475569;letter-spacing:0.03em;">
                      {html.escape(category_text)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding:26px 26px 24px;">

              <!-- 2 & 3. Greeting + Prominent Status Hero -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px;">
                <tr>
                  <td align="left" valign="middle" style="width:52px;padding-right:14px;">
                    <table role="presentation" cellspacing="0" cellpadding="0" style="width:42px;height:42px;border-radius:9999px;background-color:{tone['circle_bg']};">
                      <tr><td align="center" valign="middle">{status_circle_svg}</td></tr>
                    </table>
                  </td>
                  <td align="left" valign="middle" style="border-left:1.5px solid #E2E8F0;padding-left:14px;padding-right:12px;">
                    <h1 style="margin:0 0 5px;font-size:20px;font-weight:700;color:#111827;letter-spacing:-0.01em;">
                      Dear {esc_recipient},
                    </h1>
                    <p style="margin:0;font-size:13.5px;line-height:1.55;color:#475569;">
                      {esc_intro}
                    </p>
                  </td>
                  <td align="center" valign="middle" style="width:108px;">
                    {doc_emblem_svg}
                    <div style="margin-top:4px;">
                      <span style="display:inline-block;padding:3px 12px;border-radius:9999px;background-color:{tone['badge_bg']};border:1px solid {tone['badge_border']};color:{tone['badge_text']};font-size:11px;font-weight:700;letter-spacing:0.06em;">
                        {html.escape(badge_text)}
                      </span>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- 4. Details Card with Deep Navy Pill Heading -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:18px;">
                <tr>
                  <td style="padding-left:14px;">
                    <table role="presentation" cellspacing="0" cellpadding="0" style="background-color:#172B78;border-radius:9999px;">
                      <tr>
                        <td style="padding:7px 6px 7px 14px;" valign="middle">{details_icon_svg}</td>
                        <td style="padding:7px 16px 7px 2px;font-size:13px;font-weight:600;color:#FFFFFF;letter-spacing:0.01em;" valign="middle">
                          {html.escape(details_title)}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding-top:6px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;padding:8px 18px;box-shadow:0 2px 8px rgba(15,23,42,0.03);">
                      {rows_joined}
                    </table>
                  </td>
                </tr>
              </table>

              {highlight_html}

              <!-- 5. Information / Alert Section -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:16px;margin-bottom:22px;background-color:{tone['alert_bg']};border:1px solid {tone['alert_border']};border-radius:10px;">
                <tr>
                  <td align="center" valign="middle" style="width:46px;padding:12px 8px 12px 12px;">
                    {alert_icon_svg}
                  </td>
                  <td valign="middle" style="padding:11px 16px 11px 14px;border-left:1px solid {tone['alert_border']};font-size:12.5px;line-height:1.55;color:#334155;font-weight:500;">
                    {notice_html_lines}
                  </td>
                </tr>
              </table>

              <!-- 6. Deep Navy Call-to-Action Button -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center">
                    <a href="{html.escape(cta_url)}" target="_blank" rel="noopener noreferrer"
                       style="display:inline-block;background-color:#172B78;color:#FFFFFF;font-size:13.5px;font-weight:600;padding:12px 24px;border-radius:9999px;text-decoration:none;box-shadow:0 4px 12px rgba(23,43,120,0.22);">
                      <table role="presentation" cellspacing="0" cellpadding="0" style="display:inline-table;vertical-align:middle;">
                        <tr>
                          <td valign="middle" style="padding-right:7px;">{cta_icon_svg}</td>
                          <td valign="middle" style="color:#FFFFFF;font-size:13.5px;font-weight:600;">{html.escape(cta_label)}</td>
                          <td valign="middle" style="padding-left:7px;">{cta_arrow_svg}</td>
                        </tr>
                      </table>
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- 7. Enterprise Institutional Footer -->
          <tr>
            <td style="padding:18px 26px;background-color:#F8FAFC;border-top:1px solid #E2E8F0;text-align:center;">
              <div style="font-size:12px;font-weight:700;color:#172B78;margin-bottom:4px;">
                PermiTrack Institutional Portal
              </div>
              <div style="font-size:11.5px;color:#64748B;line-height:1.5;margin-bottom:6px;">
                Website: <a href="{html.escape(portal_url)}" style="color:#2563EB;text-decoration:none;">{html.escape(portal_url)}</a>
                &nbsp;&bull;&nbsp;
                Contact: <a href="mailto:{html.escape(support_email)}" style="color:#2563EB;text-decoration:none;">{html.escape(support_email)}</a>
              </div>
              <div style="font-size:11px;color:#94A3B8;line-height:1.45;">
                This is an automated system notification generated by PermiTrack. Please do not share sensitive credentials.<br />
                &copy; {year_now} PermiTrack. All rights reserved.
              </div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""

    return text_body, html_body


def build_application_decision_email(
    *,
    kind,
    app_id,
    student_name,
    duration_text,
    approved,
    roll_number=None,
    request_type=None,
    reason=None,
    reviewer_name=None,
    reviewer_subtitle=None,
    decision_timestamp=None,
    year=None,
    comment=None,
):
    """Build Application Approved / Rejected email with enterprise Deep Navy & outline SVG system."""
    prefix = "LV" if kind == "leave" else "OD"
    app_year = year or 2026
    code = f"{prefix}-{app_year}-{app_id:03d}"
    kind_label = "leave" if kind == "leave" else "On Duty (OD)"
    cta_path = "/my-leaves" if kind == "leave" else "/my-ods"

    if approved:
        variant = "application_approved"
        intro_prefix = f"We are pleased to inform you that your {kind_label} application has been "
        intro_highlight = "approved"
        intro_suffix = " by the concerned authority."
        notice_lines = [
            f"Your {kind_label} request has been successfully reviewed and approved.",
            "Kindly ensure you complete any pending academic responsibilities.",
        ]
    else:
        variant = "application_rejected"
        intro_prefix = f"We regret to inform you that your {kind_label} application has been "
        intro_highlight = "rejected"
        intro_suffix = " by the concerned authority."
        notice_lines = [
            f"Your {kind_label} request was reviewed and could not be approved.",
            "Please review the remark below or contact your mentor if clarification is needed.",
        ]

    rows = [
        {"icon": "user", "icon_color": "#2563EB", "label": "Application ID", "value": code},
        {"icon": "graduation_cap", "icon_color": "#172B78", "label": "Student Name", "value": student_name},
        {"icon": "id_card", "icon_color": "#172B78", "label": "Roll Number", "value": roll_number or "N/A"},
        {
            "icon": "file_check",
            "icon_color": "#2563EB",
            "label": "Leave Type" if kind == "leave" else "Request Type",
            "value": request_type or ("Academic Leave" if kind == "leave" else "On Duty (OD)"),
        },
        {
            "icon": "calendar",
            "icon_color": "#2563EB",
            "label": "Leave Dates" if kind == "leave" else "Event Date",
            "value": duration_text,
        },
        {"icon": "edit", "icon_color": "#2563EB", "label": "Reason", "value": reason or "—"},
        {
            "icon": "user",
            "icon_color": "#16A34A" if approved else "#DC2626",
            "label": "Approved By" if approved else "Rejected By",
            "value": reviewer_name or "Department Authority",
            "sub_value": reviewer_subtitle,
        },
        {
            "icon": "clock",
            "icon_color": "#64748B",
            "label": "Approval Timestamp" if approved else "Decision Timestamp",
            "value": decision_timestamp or "Processed",
        },
    ]
    if comment and str(comment).strip():
        rows.append(
            {
                "icon": "message",
                "icon_color": "#64748B",
                "label": "Reviewer Remark",
                "value": str(comment).strip(),
            }
        )

    text_body, html_body = render_enterprise_email(
        variant=variant,
        recipient_name=student_name,
        intro_prefix=intro_prefix,
        intro_highlight=intro_highlight,
        intro_suffix=intro_suffix,
        rows=rows,
        notice_lines=notice_lines,
        cta_label="View Application Details",
        cta_path=cta_path,
    )
    subject_kind = "Leave" if kind == "leave" else "On Duty (OD)"
    subject = f"{subject_kind} Application {'Approved' if approved else 'Rejected'} ({code})"
    return subject, text_body, html_body


def build_otp_reset_email(*, recipient_name, otp_code, expires_minutes=10):
    """Build Password Reset OTP notification matching the enterprise Deep Navy email system."""
    text_body, html_body = render_enterprise_email(
        variant="password_reset",
        recipient_name=recipient_name,
        intro_prefix="We received a request to ",
        intro_highlight="reset the password",
        intro_suffix=" associated with your PermiTrack account.",
        rows=[
            {"icon": "user", "icon_color": "#2563EB", "label": "Account", "value": recipient_name},
            {"icon": "clock", "icon_color": "#64748B", "label": "Valid Duration", "value": f"{expires_minutes} Minutes"},
            {"icon": "shield", "icon_color": "#172B78", "label": "Security Action", "value": "One-Time Password Reset"},
        ],
        highlight_code=otp_code,
        notice_lines=[
            "Enter this 6-digit OTP code on the verification screen to set a new password.",
            "If you did not request a password reset, you can safely ignore this message.",
        ],
        cta_label="Return to PermiTrack Sign In",
        cta_path="/login",
    )
    return "Permitrack Password Reset OTP", text_body, html_body


def build_notification_email(
    *,
    variant,
    subject,
    recipient_name,
    intro_prefix,
    intro_highlight,
    intro_suffix,
    rows,
    notice_lines,
    cta_label="Open PermiTrack Portal",
    cta_path="/",
    highlight_code=None,
):
    """Reusable builder supporting all 11 enterprise notification variants."""
    text_body, html_body = render_enterprise_email(
        variant=variant,
        recipient_name=recipient_name,
        intro_prefix=intro_prefix,
        intro_highlight=intro_highlight,
        intro_suffix=intro_suffix,
        rows=rows,
        notice_lines=notice_lines,
        cta_label=cta_label,
        cta_path=cta_path,
        highlight_code=highlight_code,
    )
    return subject, text_body, html_body
