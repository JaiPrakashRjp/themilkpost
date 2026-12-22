"""Sends email through any SMTP service (see the SMTP_* settings)."""

import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import get_settings

log = logging.getLogger("app.mail")


class MailNotConfigured(Exception):
    """No SMTP host is set, so nothing can be sent."""


class MailFailed(Exception):
    """The mail service refused or could not be reached."""


def _deliver(msg: EmailMessage) -> None:
    """The one place that touches the network. Tests replace it to collect what would have been sent."""
    s = get_settings()
    if not s.smtp_host:
        if s.app_env == "production":
            raise MailNotConfigured()
        # Development: no mail service, so show the message where the developer will see it.
        body = msg.get_body(("plain",))
        log.warning("EMAIL not sent (no SMTP_HOST). To: %s | %s\n%s", msg["To"], msg["Subject"],
                    body.get_content() if body else "")
        return
    try:
        if s.smtp_security == "ssl":
            server: smtplib.SMTP = smtplib.SMTP_SSL(s.smtp_host, s.smtp_port, timeout=15,
                                                    context=ssl.create_default_context())
        else:
            server = smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=15)
        with server:
            if s.smtp_security == "starttls":
                server.starttls(context=ssl.create_default_context())
            if s.smtp_user:
                server.login(s.smtp_user, s.smtp_password)
            server.send_message(msg)
    except (smtplib.SMTPException, OSError) as e:
        log.exception("Could not send email to %s", msg["To"])
        raise MailFailed() from e


def send_email(to: str, subject: str, text: str, html: str | None = None) -> None:
    s = get_settings()
    msg = EmailMessage()
    msg["From"] = s.smtp_from or s.smtp_user or f"{s.app_name} <no-reply@localhost>"
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(text)
    if html:
        msg.add_alternative(html, subtype="html")
    _deliver(msg)


def code_email(to: str, code: str, why: str, minutes: int) -> None:
    """The email carrying a one-time code. `why` finishes the sentence "Use this code to ..."."""
    brand = get_settings().app_name
    text = (f"Your {brand} code is {code}\n\nUse it to {why}. It works for {minutes} minutes and only once.\n\n"
            "If you did not ask for this, you can ignore this email: nothing changes unless the code is used.\n")
    html = (
        '<div style="font-family:Arial,Helvetica,sans-serif;max-width:420px;margin:0 auto;padding:24px;color:#0a0a0a">'
        f'<p style="font-size:20px;font-weight:700;margin:0 0 16px">{brand}</p>'
        f'<p style="margin:0 0 8px">Use this code to {why}:</p>'
        '<p style="font-size:34px;letter-spacing:8px;font-weight:700;margin:12px 0;padding:14px 0;text-align:center;'
        f'background:#f4f4f4;border-radius:12px">{code}</p>'
        f'<p style="color:#555;font-size:13px;margin:16px 0 0">It works for {minutes} minutes and only once. '
        "If you did not ask for this, ignore this email: nothing changes unless the code is used.</p></div>"
    )
    send_email(to, f"{code} is your {brand} code", text, html)
