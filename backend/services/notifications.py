import logging
import os
from urllib.parse import urlsplit
from uuid import uuid4

from psycopg2.extras import Json

from services.postgres import transaction
from services.sms_service import sms_service


logger = logging.getLogger(__name__)
RETRYABLE = {"failed", "undelivered", "canceled"}
STATUS_ORDER = {
    "pending": 0, "submitting": 1, "unknown": 2, "accepted": 3, "scheduled": 3,
    "queued": 4, "sending": 5, "sent": 6, "failed": 7, "undelivered": 7, "canceled": 7,
    "delivered": 8, "read": 9,
}


def callback_url(attempt_id):
    base = os.getenv("SARS_TWILIO_CALLBACK_BASE_URL", "").rstrip("/")
    if not base:
        return None
    parsed = urlsplit(base)
    if parsed.scheme != "https" or not parsed.hostname or parsed.query or parsed.fragment or parsed.username:
        raise ValueError("SARS_TWILIO_CALLBACK_BASE_URL must be a public HTTPS URL without credentials, query, or fragment.")
    return f"{base}/{attempt_id}"


def enqueue(cursor, dispatch_id, kind="assignment", payload=None):
    attempt_id = str(uuid4())
    cursor.execute("INSERT INTO whatsapp_attempts (id, dispatch_id, kind, payload, status) VALUES (%s, %s, %s, %s, 'pending') RETURNING *",
                   (attempt_id, dispatch_id, kind, Json(payload or {})))
    return cursor.fetchone()


def notification_for(cursor, dispatch_id):
    cursor.execute("SELECT * FROM whatsapp_attempts WHERE dispatch_id = %s AND kind = 'assignment' ORDER BY sequence DESC LIMIT 1", (dispatch_id,))
    return cursor.fetchone()


def notification_view(attempt):
    if not attempt:
        return None
    return {"attempt_id": str(attempt["id"]), "sent": bool(attempt["message_sid"]) and attempt["status"] not in RETRYABLE,
            "message_sid": attempt["message_sid"], "status": attempt["status"], "error": attempt["error_message"],
            "error_code": attempt["error_code"]}


def apply_status(attempt_id, *, status, message_sid=None, error_code=None, error=None):
    with transaction() as cursor:
        cursor.execute("SELECT * FROM whatsapp_attempts WHERE id = %s FOR UPDATE", (str(attempt_id),))
        attempt = cursor.fetchone()
        if not attempt or (attempt["message_sid"] and message_sid and attempt["message_sid"] != message_sid):
            return False
        current = attempt["status"]
        # A callback can arrive before the create response. Preserve newer provider states.
        if (status != current and STATUS_ORDER[status] <= STATUS_ORDER[current]) or (
            not message_sid and attempt["message_sid"] and status in RETRYABLE | {"unknown"}
        ):
            return True
        code = str(error_code) if error_code else None
        cursor.execute("""
            UPDATE whatsapp_attempts SET status = %s, message_sid = COALESCE(message_sid, %s),
                error_code = %s, error_message = %s, updated_at = now()
            WHERE id = %s
        """, (status, message_sid, code or (attempt["error_code"] if status == current else None),
              error or (attempt["error_message"] if status == current else None), str(attempt_id)))
        return True


def process_next_notification():
    with transaction() as cursor:
        cursor.execute("""
            UPDATE whatsapp_attempts SET status = 'unknown', error_message = 'Submission was interrupted. Check Twilio before resending.', updated_at = now()
            WHERE status = 'submitting' AND updated_at < now() - interval '2 minutes'
        """)
        cursor.execute("""
            SELECT n.*, d.assignment, d.ambulance_id FROM whatsapp_attempts n JOIN dispatches d ON d.id = n.dispatch_id
            WHERE n.status = 'pending' ORDER BY n.sequence LIMIT 1 FOR UPDATE OF n SKIP LOCKED
        """)
        attempt = cursor.fetchone()
        if not attempt:
            return False
        cursor.execute("UPDATE whatsapp_attempts SET status = 'submitting', updated_at = now() WHERE id = %s", (attempt["id"],))

    assignment = attempt["assignment"]
    callback = callback_url(attempt["id"])
    try:
        if attempt["kind"] == "update":
            result = sms_service.send_emergency_update(
                assignment["driver_phone"], attempt["ambulance_id"], **attempt["payload"], status_callback=callback,
            )
        else:
            result = sms_service.send_hospital_assignment(
                driver_phone=assignment["driver_phone"], ambulance_id=attempt["ambulance_id"],
                hospital_name=assignment["hospital_name"], hospital_address=assignment["hospital_address"],
                patient_info=assignment.get("patient_info"), eta=assignment["notification_eta"],
                driver_name=assignment.get("driver_name"), status_callback=callback,
            )
    except Exception:
        logger.error("WhatsApp attempt %s raised an unexpected submission error", attempt["id"])
        result = {"status": "unknown", "error": "Submission outcome could not be confirmed."}
    status = result.get("status")
    if status not in STATUS_ORDER:
        status = "accepted" if result.get("success") else "failed"
    apply_status(attempt["id"], status=status, message_sid=result.get("message_sid"),
                 error_code=result.get("error_code"), error=result.get("error"))
    return True
