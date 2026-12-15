import html
import os

from flask import current_app


def _frontend_base_url():
    """Resolve the best frontend base URL for email CTA links without hardcoding secrets."""
    raw_origins = current_app.config.get("CORS_ALLOWED_ORIGINS") or os.environ.get("CORS_ALLOWED_ORIGINS", "")
    for origin in str(raw_origins).split(","):
        cleaned = origin.strip().rstrip("/")
        if cleaned and cleaned != "*" and cleaned.startswith("http"):
            return cleaned
    return "https://permitackfrontend.vercel.app"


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
    Build a styled dark-charcoal & lavender HTML email matching PermiTrack's UI
    alongside a clean plain-text fallback.
    """
    tone_styles = {
        "approved": {
            "bg": "#173626",
            "border": "#266943",
            "text": "#34D399",
        },
        "rejected": {
            "bg": "#3B1A1E",
            "border": "#7F2C33",
            "text": "#F87171",
        },
        "lavender": {
            "bg": "#2E2546",
            "border": "#6E4EC8",
            "text": "#CDB5FA",
        },
    }
    badge = tone_styles.get(badge_tone, tone_styles["lavender"])
    base_url = _frontend_base_url()
    cta_url = f"{base_url}{cta_path}" if cta_path.startswith("/") else cta_path

    # Build key-value rows
    row_html_parts = []
    text_lines = [
        f"PERMITRACK | {badge_text}",
        heading,
        subtitle,
        "",
    ]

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


def build_application_decision_email(*, kind, app_id, student_name, duration_text, approved, comment=None):
    """Build final approval or rejection email content for Leave or OD applications."""
    prefix = "LV" if kind == "leave" else "OD"
    code = f"{prefix}-{app_id:04d}"
    kind_label = "Leave" if kind == "leave" else "On Duty (OD)"
    cta_path = "/my-leaves" if kind == "leave" else "/my-ods"

    if approved:
        badge_text = "APPROVED"
        badge_tone = "approved"
        heading = "Application Approved!"
        subtitle = f"Your {kind_label} request has completed all required approval stages."
        decision_label = "Approved"
        decision_tone = "approved"
    else:
        badge_text = "REJECTED"
        badge_tone = "rejected"
        heading = "Application Rejected"
        subtitle = f"Your {kind_label} request was not approved during review."
        decision_label = "Rejected"
        decision_tone = "rejected"

    rows = [
        {"label": "Application ID", "value": code},
        {"label": "Student", "value": student_name},
        {"label": "Duration" if kind == "leave" else "Event Date", "value": duration_text},
        {"label": "Decision", "value": decision_label, "pill_tone": decision_tone},
    ]
    if comment:
        rows.append({"label": "Reviewer Note", "value": comment})

    text_body, html_body = render_permitrack_email(
        badge_text=badge_text,
        badge_tone=badge_tone,
        heading=heading,
        subtitle=subtitle,
        rows=rows,
        cta_label="View Application Details",
        cta_path=cta_path,
    )
    subject = f"{kind_label} Application {'Approved' if approved else 'Rejected'} ({code})"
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
