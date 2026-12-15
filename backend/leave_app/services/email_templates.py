import html
import os
from datetime import timedelta

from flask import current_app


def _frontend_base_url():
    """Resolve the best frontend base URL for email CTA links without hardcoding secrets."""
    raw_origins = current_app.config.get("CORS_ALLOWED_ORIGINS") or os.environ.get("CORS_ALLOWED_ORIGINS", "")
    for origin in str(raw_origins).split(","):
        cleaned = origin.strip().rstrip("/")
        if cleaned and cleaned != "*" and cleaned.startswith("http"):
            return cleaned
    return "https://permitackfrontend.vercel.app"


def _format_date_range(start_date, end_date=None):
    """Format single date or date range like '16 - 17 Dec 2026' or '14 Dec 2026'."""
    if end_date is None or end_date == start_date:
        return start_date.strftime("%d %b %Y")
    if start_date.year == end_date.year and start_date.month == end_date.month:
        return f"{start_date.strftime('%d')} - {end_date.strftime('%d %b %Y')}"
    if start_date.year == end_date.year:
        return f"{start_date.strftime('%d %b')} - {end_date.strftime('%d %b %Y')}"
    return f"{start_date.strftime('%d %b %Y')} - {end_date.strftime('%d %b %Y')}"


def _format_ist_timestamp(utc_dt):
    """Format naive UTC datetime into crisp IST timestamp like '15 Dec 2026, 04:32 PM IST'."""
    ist_dt = utc_dt + timedelta(hours=5, minutes=30)
    return f"{ist_dt.strftime('%d %b %Y, %I:%M %p')} IST"


def render_permitrack_email(
    *,
    badge_text,
    badge_tone,
    heading,
    subtitle,
    rows,
    cta_label=None,
    cta_path="/",
    highlight_code=None,
    footer_note="Official automated notification from PermiTrack",
):
    """
    Build a styled dark-charcoal & lavender HTML email (used for security OTP emails)
    alongside a clean plain-text fallback.
    """
    tone_styles = {
        "approved": {"bg": "#173626", "border": "#266943", "text": "#34D399"},
        "rejected": {"bg": "#3B1A1E", "border": "#7F2C33", "text": "#F87171"},
        "lavender": {"bg": "#2E2546", "border": "#6E4EC8", "text": "#CDB5FA"},
    }
    badge = tone_styles.get(badge_tone, tone_styles["lavender"])
    base_url = _frontend_base_url()
    cta_url = f"{base_url}{cta_path}" if cta_path.startswith("/") else cta_path

    row_html_parts = []
    text_lines = [f"PERMITRACK | {badge_text}", heading, subtitle, ""]

    for idx, row in enumerate(rows):
        label = str(row.get("label", ""))
        value = str(row.get("value", ""))
        pill_tone = row.get("pill_tone")
        text_lines.append(f"{label}: {value}")

        pad_top = "0" if idx == 0 else "11px"
        pad_bottom = "0" if idx == len(rows) - 1 else "11px"
        border_bottom = "" if idx == len(rows) - 1 else "border-bottom:1px solid rgba(255,255,255,0.05);"

        escaped_label = html.escape(label)
        escaped_value = html.escape(value)

        if pill_tone in tone_styles:
            pt = tone_styles[pill_tone]
            rendered_value = (
                f'<span style="display:inline-block;padding:3px 11px;border-radius:9999px;'
                f'background-color:{pt["bg"]};border:1px solid {pt["border"]};'
                f'color:{pt["text"]};font-size:12px;font-weight:700;line-height:1.2;">'
                f"{escaped_value}</span>"
            )
        else:
            rendered_value = f'<span style="color:#FFFFFF;font-size:13px;font-weight:600;">{escaped_value}</span>'

        row_html_parts.append(
            f'<tr>'
            f'<td style="padding:{pad_top} 8px {pad_bottom} 0;{border_bottom}color:#9C99A6;font-size:13px;font-weight:500;text-align:left;vertical-align:middle;">{escaped_label}</td>'
            f'<td style="padding:{pad_top} 0 {pad_bottom} 8px;{border_bottom}text-align:right;vertical-align:middle;">{rendered_value}</td>'
            f"</tr>"
        )

    highlight_html = ""
    if highlight_code:
        escaped_code = html.escape(str(highlight_code))
        highlight_html = (
            f'<div style="margin:18px 0 0;padding:16px;border-radius:12px;'
            f'background-color:#191720;border:1px dashed #6E4EC8;text-align:center;">'
            f'<div style="font-size:11px;font-weight:700;letter-spacing:0.14em;color:#9C99A6;text-transform:uppercase;margin-bottom:6px;">One-Time Verification Code</div>'
            f'<div style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:30px;font-weight:800;letter-spacing:0.28em;color:#CDB5FA;">{escaped_code}</div>'
            f"</div>"
        )
        text_lines.append(f"OTP Code: {highlight_code}")

    cta_html = ""
    if cta_label:
        escaped_cta = html.escape(cta_label)
        escaped_url = html.escape(cta_url)
        cta_html = (
            f'<div style="margin-top:20px;">'
            f'<a href="{escaped_url}" target="_blank" rel="noopener noreferrer" '
            f'style="display:block;width:100%;box-sizing:border-box;background-color:#C5B0F8;'
            f'color:#17151D;text-align:center;font-size:14px;font-weight:700;'
            f'padding:13px 20px;border-radius:10px;text-decoration:none;">'
            f"{escaped_cta}</a></div>"
        )
        text_lines.extend(["", f"{cta_label}: {cta_url}"])

    text_lines.extend(["", footer_note])
    text_body = "\n".join(text_lines)

    escaped_badge = html.escape(badge_text)
    escaped_heading = html.escape(heading)
    escaped_subtitle = html.escape(subtitle)
    escaped_footer = html.escape(footer_note)
    rows_html = "".join(row_html_parts)

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{escaped_heading}</title>
</head>
<body style="margin:0;padding:0;background-color:#0D0C12;font-family:'Plus Jakarta Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#FFFFFF;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0D0C12;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#211F26;border:1px solid #322F3A;border-radius:18px;overflow:hidden;">
          <tr>
            <td style="padding:24px 26px 18px;border-bottom:1px solid #322F3A;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left" valign="middle">
                    <table role="presentation" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" style="padding-right:12px;">
                          <div style="width:40px;height:40px;border-radius:10px;background-color:#C5B0F8;text-align:center;line-height:40px;font-size:20px;color:#17151D;font-weight:800;">
                            &#127891;
                          </div>
                        </td>
                        <td valign="middle">
                          <div style="font-size:15px;font-weight:800;letter-spacing:0.08em;color:#FFFFFF;line-height:1.2;">PERMITRACK</div>
                          <div style="font-size:11px;font-weight:600;letter-spacing:0.06em;color:#9C99A6;margin-top:2px;">LEAVE &bull; OD &bull; ATTENDANCE</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 12px;border-radius:9999px;background-color:{badge['bg']};border:1px solid {badge['border']};color:{badge['text']};font-size:11px;font-weight:700;letter-spacing:0.05em;">
                      {escaped_badge}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 26px 26px;">
              <h1 style="margin:0 0 6px;font-size:22px;font-weight:800;color:#FFFFFF;letter-spacing:-0.02em;">{escaped_heading}</h1>
              <p style="margin:0 0 20px;font-size:13.5px;line-height:1.55;color:#A6A3B0;">{escaped_subtitle}</p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#2A2831;border:1px solid #383542;border-radius:12px;padding:14px 18px;">
                {rows_html}
              </table>
              {highlight_html}
              {cta_html}
              <p style="margin:18px 0 0;text-align:center;font-size:11.5px;color:#8B8798;">{escaped_footer}</p>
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
    """
    Build white + soft-lavender Application Approved / Rejected email matching
    the institutional Application Details card layout.
    """
    prefix = "LV" if kind == "leave" else "OD"
    app_year = year or 2026
    code = f"{prefix}-{app_year}-{app_id:03d}"
    kind_label = "leave" if kind == "leave" else "On Duty (OD)"
    cta_path = "/my-leaves" if kind == "leave" else "/my-ods"
    base_url = _frontend_base_url()
    cta_url = f"{base_url}{cta_path}"

    if approved:
        badge_text = "APPROVED"
        intro_verb = "pleased"
        decision_word = "approved"
        decision_color = "#4C2A85"
        orb_bg = "#DED2FC"
        orb_fg = "#4C2A85"
        orb_symbol = "&#10003;"
        pill_bg = "#CCF5DA"
        pill_border = "#82D99E"
        pill_fg = "#166534"
        note_line_1 = f"Your {kind_label} request has been successfully reviewed and approved."
        note_line_2 = "Kindly ensure you complete any pending academic responsibilities."
    else:
        badge_text = "REJECTED"
        intro_verb = "regret"
        decision_word = "rejected"
        decision_color = "#C42E2A"
        orb_bg = "#FCE1DF"
        orb_fg = "#C42E2A"
        orb_symbol = "&#10005;"
        pill_bg = "#FEE2E2"
        pill_border = "#F5A3A3"
        pill_fg = "#991B1B"
        note_line_1 = f"Your {kind_label} request was reviewed and could not be approved."
        note_line_2 = "Please review the remark below or contact your mentor if clarification is needed."

    type_value = request_type or ("Academic Leave" if kind == "leave" else "On Duty (OD)")
    date_label = "Leave Dates" if kind == "leave" else "Event Date"
    actor_label = "Approved By" if approved else "Rejected By"
    ts_label = "Approval Timestamp" if approved else "Decision Timestamp"

    rows = [
        ("&#128100;", "Application ID", code, None),
        ("&#128188;", "Student Name", student_name, None),
        ("&#127891;", "Roll Number", roll_number or "N/A", None),
        ("&#128197;", "Leave Type" if kind == "leave" else "Request Type", type_value, None),
        ("&#128198;", date_label, duration_text, None),
        ("&#128221;", "Reason", reason or "—", None),
        ("&#128100;", actor_label, reviewer_name or "Department Authority", reviewer_subtitle),
        ("&#128339;", ts_label, decision_timestamp or "Processed", None),
    ]
    if comment and str(comment).strip():
        rows.append(("&#128172;", "Reviewer Note", str(comment).strip(), None))

    # Build HTML rows
    detail_rows_html = []
    text_lines = [
        f"Dear {student_name},",
        "",
        f"We are {intro_verb} to inform you that your {kind_label} application has been {decision_word} by the concerned authority."
        if approved
        else f"We regret to inform you that your {kind_label} application has been {decision_word} by the concerned authority.",
        "",
        f"STATUS: {badge_text}",
        "Application Details:",
    ]

    for icon_entity, label, value, sub_val in rows:
        esc_label = html.escape(str(label))
        esc_value = html.escape(str(value))
        sub_html = ""
        sub_text = ""
        if sub_val:
            esc_sub = html.escape(str(sub_val))
            sub_html = f'<div style="font-size:12px;font-weight:500;color:#625D75;margin-top:2px;">({esc_sub})</div>'
            sub_text = f" ({sub_val})"

        text_lines.append(f"- {label}: {value}{sub_text}")

        detail_rows_html.append(
            f'<tr>'
            f'<td style="padding:7px 8px 7px 0;width:26px;vertical-align:top;font-size:13px;color:#52359E;">{icon_entity}</td>'
            f'<td style="padding:7px 10px 7px 0;width:165px;vertical-align:top;font-size:13px;font-weight:600;color:#2E2942;white-space:nowrap;">{esc_label}</td>'
            f'<td style="padding:7px 10px 7px 0;width:12px;vertical-align:top;font-size:13px;font-weight:600;color:#777386;">:</td>'
            f'<td style="padding:7px 0;vertical-align:top;font-size:13.5px;font-weight:700;color:#17151D;line-height:1.35;">{esc_value}{sub_html}</td>'
            f"</tr>"
        )

    text_lines.extend(
        [
            "",
            note_line_1,
            note_line_2,
            "",
            f"View Application Details: {cta_url}",
            "",
            "Official automated notification from PermiTrack",
        ]
    )
    text_body = "\n".join(text_lines)

    esc_student = html.escape(student_name)
    esc_intro = (
        f'We are pleased to inform you that your {html.escape(kind_label)} application has been '
        f'<strong style="color:{decision_color};">approved</strong> by the concerned authority.'
        if approved
        else f'We regret to inform you that your {html.escape(kind_label)} application has been '
        f'<strong style="color:{decision_color};">rejected</strong> by the concerned authority.'
    )
    rows_joined = "".join(detail_rows_html)
    esc_cta_url = html.escape(cta_url)

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PermiTrack Application {badge_text.title()}</title>
</head>
<body style="margin:0;padding:0;background-color:#F3F1F8;font-family:'Plus Jakarta Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#17151D;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F3F1F8;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E3DCF5;border-radius:18px;box-shadow:0 10px 30px rgba(76,42,133,0.08);overflow:hidden;">
          <tr>
            <td style="padding:26px 26px 24px;">
              <!-- Top Greeting + Status Orb Row -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:18px;">
                <tr>
                  <td align="left" valign="middle" style="padding-right:16px;">
                    <h1 style="margin:0 0 8px;font-size:21px;font-weight:800;color:#17151D;letter-spacing:-0.02em;">
                      Dear {esc_student},
                    </h1>
                    <p style="margin:0;font-size:14px;line-height:1.55;color:#2E2942;">
                      {esc_intro}
                    </p>
                  </td>
                  <td align="center" valign="top" style="width:110px;">
                    <div style="width:54px;height:54px;border-radius:9999px;background-color:{orb_bg};border:2px solid #FFFFFF;box-shadow:0 6px 16px rgba(76,42,133,0.16);line-height:54px;text-align:center;font-size:26px;font-weight:800;color:{orb_fg};margin:0 auto;">
                      {orb_symbol}
                    </div>
                    <div style="margin-top:-8px;">
                      <span style="display:inline-block;padding:4px 13px;border-radius:9999px;background-color:{pill_bg};border:1.5px solid {pill_border};color:{pill_fg};font-size:11.5px;font-weight:800;letter-spacing:0.06em;">
                        {badge_text}
                      </span>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Application Details Box with Purple Pill Header -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:18px;">
                <tr>
                  <td style="padding-left:14px;">
                    <span style="display:inline-block;background-color:#4C2A85;color:#FFFFFF;font-size:13px;font-weight:700;padding:7px 18px;border-radius:9999px;letter-spacing:0.01em;">
                      &#128197;&nbsp; Application Details
                    </span>
                  </td>
                </tr>
                <tr>
                  <td style="padding-top:6px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FDFCFF;border:1.5px solid #D9CEF4;border-radius:14px;padding:14px 18px;">
                      {rows_joined}
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Soft Lavender Notice Callout -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#EDE6FC;border-radius:12px;margin-bottom:20px;">
                <tr>
                  <td align="center" valign="middle" style="width:54px;padding:14px 10px 14px 14px;font-size:22px;color:#4C2A85;">
                    &#128161;
                  </td>
                  <td valign="middle" style="padding:12px 16px 12px 14px;border-left:1.5px solid #D1C3F2;font-size:12.5px;line-height:1.55;color:#2E2942;font-weight:500;">
                    {html.escape(note_line_1)}<br />
                    {html.escape(note_line_2)}
                  </td>
                </tr>
              </table>

              <!-- Centered Deep Purple Pill CTA -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center">
                    <a href="{esc_cta_url}" target="_blank" rel="noopener noreferrer"
                       style="display:inline-block;background-color:#4C2A85;color:#FFFFFF;font-size:13.5px;font-weight:700;padding:12px 28px;border-radius:9999px;text-decoration:none;box-shadow:0 6px 16px rgba(76,42,133,0.25);">
                      &#8599;&nbsp; View Application Details &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""

    subject_kind = "Leave" if kind == "leave" else "On Duty (OD)"
    subject = f"{subject_kind} Application {'Approved' if approved else 'Rejected'} ({code})"
    return subject, text_body, html_body


def build_otp_reset_email(*, recipient_name, otp_code, expires_minutes=10):
    """Build the dark-lavender OTP verification email for password reset."""
    text_body, html_body = render_permitrack_email(
        badge_text="SECURITY OTP",
        badge_tone="lavender",
        heading="Password Reset OTP",
        subtitle="Use the one-time verification code below to reset your PermiTrack password.",
        rows=[
            {"label": "Account", "value": recipient_name},
            {"label": "Valid For", "value": f"{expires_minutes} Minutes"},
            {"label": "Action", "value": "Password Reset", "pill_tone": "lavender"},
        ],
        highlight_code=otp_code,
        cta_label="Return to PermiTrack Sign In",
        cta_path="/login",
        footer_note="If you did not request a password reset, you can safely ignore this email.",
    )
    return "Permitrack Password Reset OTP", text_body, html_body
