import html
import os
from datetime import datetime, timedelta, timezone

from flask import current_app


def _frontend_base_url():
    """Resolve the frontend portal URL for email links, logo asset, and footer metadata."""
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


NOTIFICATION_VARIANTS = {
    "application_approved": {
        "category": "Application Decision",
        "badge": "APPROVED",
        "tone": "success",
        "details_title": "Application Details",
    },
    "application_rejected": {
        "category": "Application Decision",
        "badge": "REJECTED",
        "tone": "danger",
        "details_title": "Application Details",
    },
    "application_submitted": {
        "category": "Application Submission",
        "badge": "SUBMITTED",
        "tone": "info",
        "details_title": "Submission Details",
    },
    "application_pending": {
        "category": "Workflow Update",
        "badge": "PENDING",
        "tone": "warning",
        "details_title": "Application Details",
    },
    "leave_update": {
        "category": "Leave Management",
        "badge": "UPDATED",
        "tone": "info",
        "details_title": "Leave Request Details",
    },
    "course_enrollment": {
        "category": "Academic Registry",
        "badge": "ENROLLED",
        "tone": "success",
        "details_title": "Course Enrollment Details",
    },
    "assessment_results": {
        "category": "Academic Assessment",
        "badge": "COMPLETED",
        "tone": "info",
        "details_title": "Assessment Summary",
    },
    "certification_update": {
        "category": "Certifications",
        "badge": "COMPLETED",
        "tone": "success",
        "details_title": "Certification Details",
    },
    "password_reset": {
        "category": "Account Security",
        "badge": "PASSWORD RESET",
        "tone": "info",
        "details_title": "Verification Details",
    },
    "account_verification": {
        "category": "Account Verification",
        "badge": "VERIFIED",
        "tone": "success",
        "details_title": "Account Details",
    },
    "general_announcement": {
        "category": "Institutional Notice",
        "badge": "ANNOUNCEMENT",
        "tone": "info",
        "details_title": "Announcement Details",
    },
}

_TONE_STYLES = {
    "success": {
        "accent": "#16A34A",
        "badge_bg": "#DCFCE7",
        "badge_border": "#86EFAC",
        "badge_text": "#15803D",
        "badge_prefix": "&#10003;&nbsp;",
    },
    "danger": {
        "accent": "#DC2626",
        "badge_bg": "#FEE2E2",
        "badge_border": "#FCA5A5",
        "badge_text": "#B91C1C",
        "badge_prefix": "&#10005;&nbsp;",
    },
    "warning": {
        "accent": "#D97706",
        "badge_bg": "#FEF3C7",
        "badge_border": "#FCD34D",
        "badge_text": "#B45309",
        "badge_prefix": "",
    },
    "info": {
        "accent": "#2563EB",
        "badge_bg": "#EFF6FF",
        "badge_border": "#BFDBFE",
        "badge_text": "#1D4ED8",
        "badge_prefix": "",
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
    notice_lines=None,
    cta_label="View Application Details",
    cta_path="/",
    highlight_code=None,
    badge_override=None,
    category_override=None,
    details_title_override=None,
):
    """
    Render a Gmail/Outlook-safe enterprise SaaS HTML email using the official
    PermiTrack PNG emblem, Deep Navy (#172B78) + Inter typography, clean table rows,
    and plain-text fallback (without SVG elements that Gmail strips).
    """
    spec = NOTIFICATION_VARIANTS.get(variant, NOTIFICATION_VARIANTS["general_announcement"])
    tone_key = spec["tone"]
    tone = _TONE_STYLES[tone_key]

    badge_text = badge_override or spec["badge"]
    category_text = category_override or spec["category"]
    details_title = details_title_override or spec["details_title"]

    portal_url = _frontend_base_url()
    logo_url = f"{portal_url}/static/logo.png"
    cta_url = f"{portal_url}{cta_path}" if cta_path.startswith("/") else cta_path
    support_email = _support_contact_email()
    year_now = datetime.now(timezone.utc).year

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
        dot_color = row.get("icon_color", "#2563EB")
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

        dot_html = (
            f'<span style="display:inline-block;width:7px;height:7px;border-radius:9999px;'
            f'background-color:{dot_color};vertical-align:middle;"></span>'
        )
        row_html_parts.append(
            f'<tr>'
            f'<td style="padding:10px 8px 10px 0;width:16px;vertical-align:middle;{border_bottom}">{dot_html}</td>'
            f'<td style="padding:10px 8px 10px 0;width:160px;vertical-align:top;font-size:13px;font-weight:500;color:#64748B;white-space:nowrap;{border_bottom}">{esc_label}</td>'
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

    text_lines.extend(
        [
            "",
            f"{cta_label}: {cta_url}",
            "",
            f"PermiTrack Institutional Portal | {portal_url} | Support: {support_email}",
            "This is an automated institutional notification generated by PermiTrack.",
            f"Copyright (c) {year_now} PermiTrack. All rights reserved.",
        ]
    )
    text_body = "\n".join(text_lines)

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

          <!-- 1. Enterprise Header with PermiTrack Logo -->
          <tr>
            <td style="padding:18px 26px;background-color:#FFFFFF;border-bottom:1px solid #E2E8F0;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left" valign="middle">
                    <table role="presentation" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" style="padding-right:10px;">
                          <table role="presentation" cellspacing="0" cellpadding="0" style="width:40px;height:40px;border-radius:9999px;background-color:#FFFFFF;border:1px solid #E2E8F0;">
                            <tr>
                              <td align="center" valign="middle" style="padding:3px;">
                                <img src="{html.escape(logo_url)}" alt="PermiTrack Logo" width="32" height="32" style="display:block;width:32px;height:32px;border-radius:9999px;border:0;" />
                              </td>
                            </tr>
                          </table>
                        </td>
                        <td valign="middle">
                          <div style="font-size:14px;font-weight:700;letter-spacing:0.06em;color:#172B78;line-height:1.2;">PERMITRACK</div>
                          <div style="font-size:11px;font-weight:500;color:#64748B;margin-top:2px;">University Academic &amp; Leave Portal</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 11px;border-radius:9999px;background-color:#F8FAFC;border:1px solid #E2E8F0;font-size:11px;font-weight:600;color:#475569;letter-spacing:0.03em;">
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

              <!-- 2 & 3. Clean Greeting + Status Pill (No empty left circle) -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px;">
                <tr>
                  <td align="left" valign="middle" style="padding-right:14px;">
                    <h1 style="margin:0 0 6px;font-size:20px;font-weight:700;color:#111827;letter-spacing:-0.01em;">
                      Dear {esc_recipient},
                    </h1>
                    <p style="margin:0;font-size:13.5px;line-height:1.55;color:#475569;">
                      {esc_intro}
                    </p>
                  </td>
                  <td align="right" valign="middle" style="white-space:nowrap;">
                    <span style="display:inline-block;padding:5px 14px;border-radius:9999px;background-color:{tone['badge_bg']};border:1px solid {tone['badge_border']};color:{tone['badge_text']};font-size:11.5px;font-weight:700;letter-spacing:0.06em;">
                      {tone['badge_prefix']}{html.escape(badge_text)}
                    </span>
                  </td>
                </tr>
              </table>

              <!-- 4. Details Card with Deep Navy Pill Heading -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px;">
                <tr>
                  <td style="padding-left:14px;">
                    <span style="display:inline-block;background-color:#172B78;color:#FFFFFF;font-size:13px;font-weight:600;padding:7px 18px;border-radius:9999px;letter-spacing:0.01em;">
                      {html.escape(details_title)}
                    </span>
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

              <!-- 5. Deep Navy Call-to-Action Button -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:22px;">
                <tr>
                  <td align="center">
                    <a href="{html.escape(cta_url)}" target="_blank" rel="noopener noreferrer"
                       style="display:inline-block;background-color:#172B78;color:#FFFFFF;font-size:13.5px;font-weight:600;padding:12px 26px;border-radius:9999px;text-decoration:none;box-shadow:0 4px 12px rgba(23,43,120,0.22);">
                      {html.escape(cta_label)} &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- 6. Enterprise Institutional Footer -->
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
    """Build Application Approved / Rejected email with PermiTrack logo and clean Details Card."""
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
    else:
        variant = "application_rejected"
        intro_prefix = f"We regret to inform you that your {kind_label} application has been "
        intro_highlight = "rejected"
        intro_suffix = " by the concerned authority."

    rows = [
        {"icon_color": "#2563EB", "label": "Application ID", "value": code},
        {"icon_color": "#172B78", "label": "Student Name", "value": student_name},
        {"icon_color": "#172B78", "label": "Roll Number", "value": roll_number or "N/A"},
        {
            "icon_color": "#2563EB",
            "label": "Leave Type" if kind == "leave" else "Request Type",
            "value": request_type or ("Academic Leave" if kind == "leave" else "On Duty (OD)"),
        },
        {
            "icon_color": "#2563EB",
            "label": "Leave Dates" if kind == "leave" else "Event Date",
            "value": duration_text,
        },
        {"icon_color": "#2563EB", "label": "Reason", "value": reason or "—"},
        {
            "icon_color": "#16A34A" if approved else "#DC2626",
            "label": "Approved By" if approved else "Rejected By",
            "value": reviewer_name or "Department Authority",
            "sub_value": reviewer_subtitle,
        },
        {
            "icon_color": "#64748B",
            "label": "Approval Timestamp" if approved else "Decision Timestamp",
            "value": decision_timestamp or "Processed",
        },
    ]
    if comment and str(comment).strip():
        rows.append(
            {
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
        cta_label="View Application Details",
        cta_path=cta_path,
    )
    subject_kind = "Leave" if kind == "leave" else "On Duty (OD)"
    subject = f"{subject_kind} Application {'Approved' if approved else 'Rejected'} ({code})"
    return subject, text_body, html_body


def build_otp_reset_email(*, recipient_name, otp_code, expires_minutes=10):
    """Build Password Reset OTP notification using the PermiTrack logo and clean OTP card."""
    text_body, html_body = render_enterprise_email(
        variant="password_reset",
        recipient_name=recipient_name,
        intro_prefix="We received a request to ",
        intro_highlight="reset the password",
        intro_suffix=" associated with your PermiTrack account.",
        rows=[
            {"icon_color": "#2563EB", "label": "Account", "value": recipient_name},
            {"icon_color": "#64748B", "label": "Valid Duration", "value": f"{expires_minutes} Minutes"},
            {"icon_color": "#172B78", "label": "Security Action", "value": "One-Time Password Reset"},
        ],
        highlight_code=otp_code,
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
    notice_lines=None,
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
