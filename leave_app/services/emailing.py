import os
import json
from datetime import timedelta
from urllib import error as urllib_error
from urllib import request as urllib_request

from flask import current_app
from flask_mail import Message

from ..extensions import db, mail
from ..models import EmailQueue, EmailStatus, utcnow


def serialize_recipients(recipients):
    return json.dumps(sorted(set(recipients)))


def deserialize_recipients(raw_value):
    return json.loads(raw_value)


def mail_is_configured():
    backend = current_app.config.get("MAIL_BACKEND", "smtp")
    sender = current_app.config.get("MAIL_DEFAULT_SENDER")

    if backend == "brevo_api":
        return bool(current_app.config.get("BREVO_API_KEY") and sender)

    return bool(current_app.config.get("MAIL_USERNAME") and sender)


def serialize_email_body(body, html_body=None):
    if not html_body:
        return body
    return json.dumps({"__pt_email_v1": True, "text": body, "html": html_body})


def deserialize_email_body(raw_value):
    if isinstance(raw_value, str) and raw_value.startswith('{"__pt_email_v1"'):
        try:
            payload = json.loads(raw_value)
            if isinstance(payload, dict) and payload.get("__pt_email_v1"):
                return payload.get("text", ""), payload.get("html")
        except Exception:
            pass
    return raw_value, None


def queue_email(subject, recipients, body, html_body=None):
    # Always queue the email, even if not fully configured (allows fallback file generation)
    queued_email = EmailQueue(
        subject=subject,
        recipients=serialize_recipients(recipients),
        body=serialize_email_body(body, html_body=html_body),
        status=EmailStatus.QUEUED.value,
        available_at=utcnow(),
    )
    db.session.add(queued_email)
    db.session.commit()
    return queued_email


def send_email_now(subject, recipients, body, html_body=None):
    if not recipients:
        return

    if current_app.config.get("TESTING") or not mail_is_configured():
        if (
            not current_app.config.get("TESTING")
            and str(current_app.config.get("ENV_NAME", "")).lower() == "production"
            and not mail_is_configured()
        ):
            raise RuntimeError("Mail delivery backend is not configured in production.")
        # Fallback to local files in development/testing
        sent_emails_dir = os.path.join(current_app.instance_path, "sent_emails")
        os.makedirs(sent_emails_dir, exist_ok=True)
        filename = f"{utcnow().strftime('%Y%m%d%H%M%S')}_{subject.replace(' ', '_').replace(':', '_')}.txt"
        filepath = os.path.join(sent_emails_dir, filename)
        with open(filepath, "w", encoding="utf-8") as f:
            f.write(f"Subject: {subject}\n")
            f.write(f"Recipients: {', '.join(recipients)}\n")
            f.write("----------------------------------------\n")
            f.write(body)
        current_app.logger.info("Saved local copy of email to %s", filepath)
        return

    if current_app.config.get("MAIL_BACKEND", "smtp") == "brevo_api":
        send_email_via_brevo_api(subject, recipients, body, html_body=html_body)
        return

    username = current_app.config.get("MAIL_USERNAME")
    sender = current_app.config.get("MAIL_DEFAULT_SENDER") or username

    msg = Message(subject=subject, sender=sender, recipients=recipients, body=body, html=html_body)
    mail.send(msg)



def send_email_via_brevo_api(subject, recipients, body, html_body=None):
    sender_email = current_app.config["MAIL_DEFAULT_SENDER"]
    sender_name = current_app.config.get("BREVO_SENDER_NAME") or sender_email
    payload = {
        "sender": {"email": sender_email, "name": sender_name},
        "to": [{"email": recipient} for recipient in recipients],
        "subject": subject,
        "textContent": body,
    }
    if html_body:
        payload["htmlContent"] = html_body
    request_body = json.dumps(payload).encode("utf-8")
    headers = {
        "accept": "application/json",
        "api-key": current_app.config["BREVO_API_KEY"],
        "content-type": "application/json",
        "user-agent": "PermiTrack/1.0",
    }
    request = urllib_request.Request(
        current_app.config["BREVO_API_URL"],
        data=request_body,
        headers=headers,
        method="POST",
    )

    try:
        with urllib_request.urlopen(request, timeout=15) as response:
            status_code = getattr(response, "status", response.getcode())
            if status_code >= 400:
                raise RuntimeError(f"Brevo API returned HTTP {status_code}.")
    except urllib_error.HTTPError as exc:
        error_body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Brevo API returned HTTP {exc.code}: {error_body}") from exc
    except urllib_error.URLError as exc:
        raise RuntimeError(f"Brevo API request failed: {exc.reason}") from exc


def send_email(subject, recipients, body, html_body=None, immediate=False):
    mode = current_app.config.get("MAIL_DELIVERY_MODE", "queue")
    if immediate or mode == "sync":
        try:
            send_email_now(subject, recipients, body, html_body=html_body)
            return
        except Exception as exc:
            current_app.logger.warning(
                "Direct email send failed for '%s', falling back to queue: %s",
                subject,
                exc,
            )
            queue_email(subject, recipients, body, html_body=html_body)
            return

    queue_email(subject, recipients, body, html_body=html_body)


def recover_orphaned_sending_emails(now=None, stale_minutes=5, max_retries=None):
    """Recover queued email rows stranded in SENDING past their processing lease deadline."""
    now = now or utcnow()
    retry_limit = max_retries if max_retries is not None else current_app.config.get("EMAIL_MAX_RETRIES", 5)
    recovered = (
        db.session.query(EmailQueue)
        .filter(
            EmailQueue.status == EmailStatus.SENDING.value,
            EmailQueue.available_at <= now,
        )
        .update(
            {
                "status": EmailStatus.FAILED.value,
                "last_error": "Recovered stale SENDING job after worker lease timeout.",
                "available_at": now if retry_limit else now + timedelta(hours=24),
            },
            synchronize_session=False,
        )
    )
    if recovered:
        db.session.commit()
        current_app.logger.warning("Recovered %s orphaned SENDING email job(s).", recovered)
    return int(recovered or 0)


def queued_email_batch(limit=None):
    batch_limit = limit or current_app.config.get("EMAIL_BATCH_SIZE", 50)
    max_retries = current_app.config.get("EMAIL_MAX_RETRIES", 5)
    now = utcnow()
    query = (
        EmailQueue.query.filter(
            EmailQueue.status.in_([EmailStatus.QUEUED.value, EmailStatus.FAILED.value]),
            EmailQueue.attempts < max_retries,
            EmailQueue.available_at <= now,
        )
        .order_by(EmailQueue.available_at.asc(), EmailQueue.created_at.asc())
        .limit(batch_limit)
    )

    engine = db.session.get_bind()
    if engine is not None and engine.dialect.name in {"postgresql", "mysql"}:
        query = query.with_for_update(skip_locked=True)

    return query.all()


def process_email_queue(limit=None):
    processed = 0
    max_retries = current_app.config.get("EMAIL_MAX_RETRIES", 5)
    stale_minutes = max(1, int(current_app.config.get("EMAIL_SENDING_LEASE_MINUTES", 5)))
    now = utcnow()

    recover_orphaned_sending_emails(now=now, stale_minutes=stale_minutes, max_retries=max_retries)

    batch = queued_email_batch(limit=limit)
    if not batch:
        db.session.rollback()
        return 0

    lease_deadline = now + timedelta(minutes=stale_minutes)
    claimed = []
    for queued_email in batch:
        updated = (
            db.session.query(EmailQueue)
            .filter(
                EmailQueue.id == queued_email.id,
                EmailQueue.status.in_([EmailStatus.QUEUED.value, EmailStatus.FAILED.value]),
            )
            .update(
                {
                    "status": EmailStatus.SENDING.value,
                    "attempts": EmailQueue.attempts + 1,
                    "available_at": lease_deadline,
                },
                synchronize_session=False,
            )
        )
        if updated == 1:
            db.session.expire(queued_email)
            claimed.append(queued_email)

    if not claimed:
        db.session.rollback()
        return 0

    # Persist all SENDING transitions in one transaction so DB row locks release before SMTP/API I/O
    db.session.commit()

    for queued_email in claimed:
        recipients = deserialize_recipients(queued_email.recipients)
        text_body, html_body = deserialize_email_body(queued_email.body)

        try:
            if html_body is not None:
                send_email_now(queued_email.subject, recipients, text_body, html_body=html_body)
            else:
                send_email_now(queued_email.subject, recipients, text_body)
        except Exception as exc:
            current_app.logger.warning("Failed to send queued email '%s': %s", queued_email.subject, exc)
            queued_email.last_error = str(exc)
            queued_email.status = EmailStatus.FAILED.value
            if queued_email.attempts >= max_retries:
                queued_email.available_at = utcnow() + timedelta(hours=24)
            else:
                queued_email.available_at = utcnow() + timedelta(minutes=queued_email.attempts * 5)
            db.session.commit()
            continue

        queued_email.status = EmailStatus.SENT.value
        queued_email.sent_at = utcnow()
        queued_email.last_error = None
        db.session.commit()
        processed += 1

    return processed
