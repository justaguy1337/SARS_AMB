import re
from time import time
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from psycopg2.errors import UniqueViolation
from psycopg2.extras import Json
from starlette.concurrency import run_in_threadpool

from services.accounts import current_account, require_operator
from services.emergency_reports import EmergencyReport, Pickup
from services.journeys import JourneyRoute, distance_between, start_journey
from services.notifications import RETRYABLE, STATUS_ORDER, apply_status, callback_url, enqueue, notification_for, notification_view
from services.operations import DISPATCH_ROWS, get_ambulance, get_dispatch, record_event, tracking_snapshot
from services.postgres import transaction
from services.sms_service import sms_service


router = APIRouter()


class DispatchRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    request_id: str | None = Field(default=None, min_length=1, max_length=120)
    emergency_id: str | None = Field(default=None, min_length=1, max_length=80)
    ambulance_id: str = Field(min_length=1, max_length=64)
    hospital_name: str = Field(min_length=1, max_length=200)
    hospital_address: str = Field(min_length=1, max_length=500)
    # Older callers supply a phone number. The stored fleet record is authoritative.
    patient_info: str | None = Field(default=None, max_length=4500)
    eta: str | int = "8 minutes"
    destination_address: str | None = Field(default=None, min_length=1, max_length=500)
    emergency_report: EmergencyReport | None = None
    journey_route: JourneyRoute | None = None


class RetryRequest(BaseModel):
    attempt_id: UUID


class DispatchUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    update_type: str = Field(default="UPDATE", min_length=1, max_length=80)
    details: str = Field(min_length=1, max_length=1400)


def submission_response(dispatch, attempt):
    return {"success": True, "message": "Ambulance dispatched successfully", "dispatch_id": dispatch["id"],
            "ambulance_id": dispatch["ambulance_id"], "emergency_id": dispatch["emergency_id"],
            "hospital_name": dispatch["assignment"]["hospital_name"], "eta": dispatch["assignment"]["eta"],
            "whatsapp_status": notification_view(attempt)}


@router.post("/")
def dispatch_ambulance(data: DispatchRequest, account=Depends(require_operator)):
    route = data.journey_route
    if route and (not data.emergency_id or not data.destination_address):
        raise HTTPException(status_code=422, detail="Emergency ID and pickup address are required for a tracked dispatch")

    dispatch_id = f"DSP-{uuid4().hex.upper()}"
    emergency_id = data.emergency_id or f"EMG-{uuid4().hex[:12].upper()}"
    request_id = data.request_id or data.emergency_id or dispatch_id
    address = data.destination_address or data.hospital_address
    with transaction() as cursor:
        # Serialize retries even before there is a dispatch row to lock.
        cursor.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", (f"sars-dispatch:{request_id}",))
        cursor.execute("SELECT * FROM dispatches WHERE request_id = %s", (request_id,))
        previous = cursor.fetchone()
        if previous:
            if previous["ambulance_id"] != data.ambulance_id or (data.emergency_id and previous["emergency_id"] != data.emergency_id):
                raise HTTPException(status_code=409, detail="This dispatch request has already been used for a different assignment")
            return submission_response(previous, notification_for(cursor, previous["id"]))

        # Acquire the ambulance before the emergency, including when releasing a dispatch.
        ambulance = get_ambulance(cursor, data.ambulance_id, lock=True)
        if not ambulance:
            raise HTTPException(status_code=404, detail="Ambulance not found")
        report = data.emergency_report
        if not report and (not data.emergency_id or not route):
            report = EmergencyReport(description=(data.patient_info or "Dispatch reported by operator")[:4000], location=Pickup(address=address))
        if report:
            cursor.execute("INSERT INTO emergencies (id, report, status) VALUES (%s, %s, 'awaiting_dispatch') ON CONFLICT (id) DO NOTHING",
                           (emergency_id, Json(report.model_dump(mode="json"))))
        cursor.execute("SELECT * FROM emergencies WHERE id = %s FOR UPDATE", (emergency_id,))
        emergency = cursor.fetchone()
        if not emergency or emergency["archived_at"]:
            raise HTTPException(status_code=404, detail="Emergency not found")
        cursor.execute("SELECT * FROM dispatches WHERE emergency_id = %s AND ended_at IS NULL", (emergency_id,))
        active = cursor.fetchone()
        if active:
            raise HTTPException(status_code=409, detail="This emergency already has an active ambulance")
        if emergency["status"] in {"completed", "cancelled"}:
            raise HTTPException(status_code=409, detail="This emergency is closed")
        if ambulance["status"] != "available":
            raise HTTPException(status_code=409, detail="This ambulance is no longer available")

        if route:
            origin = (ambulance["location"]["longitude"], ambulance["location"]["latitude"])
            if distance_between(origin, route.coordinates[0]) > 300:
                raise HTTPException(status_code=409, detail="Ambulance position changed. Recalculate routes before dispatching.")
            pickup = emergency["report"]["location"]
            if pickup.get("longitude") is None and data.emergency_report and data.emergency_report.location.longitude is not None:
                pickup = data.emergency_report.location.model_dump()
                updated = {**emergency["report"], "location": pickup}
                cursor.execute("UPDATE emergencies SET report = %s WHERE id = %s", (Json(updated), emergency_id))
            if pickup.get("longitude") is not None and distance_between((pickup["longitude"], pickup["latitude"]), route.coordinates[-1]) > 300:
                raise HTTPException(status_code=409, detail="Pickup location changed. Recalculate routes before dispatching.")
            address = pickup["address"]
            minutes, seconds = divmod(route.duration_seconds, 60)
            eta = f"{(route.duration_seconds + 59) // 60} minutes"
            notification_eta = f"{minutes} minutes {seconds} seconds to pickup"
        else:
            eta = notification_eta = str(data.eta)
        driver = ambulance["profile"]["driver"]
        assignment = {"hospital_name": data.hospital_name, "hospital_address": data.hospital_address,
                      "destination_address": address, "patient_info": data.patient_info, "eta": eta,
                      "notification_eta": notification_eta, "driver_phone": driver["phone"], "driver_name": driver["name"]}
        started_at = time()
        cursor.execute("""
            INSERT INTO dispatches (id, request_id, ambulance_id, emergency_id, assignment, started_at)
            VALUES (%s, %s, %s, %s, %s, %s) RETURNING *
        """, (dispatch_id, request_id, data.ambulance_id, emergency_id, Json(assignment), started_at))
        dispatch = cursor.fetchone()
        if route:
            journey = start_journey(route, dispatch_id, emergency_id, address, started_at)
            cursor.execute("INSERT INTO dispatch_routes VALUES (%s, %s, %s)", (dispatch_id, Json(route.model_dump(mode="json")), Json(journey["distances"])))
        cursor.execute("UPDATE ambulances SET status = 'en_route' WHERE id = %s", (data.ambulance_id,))
        cursor.execute("UPDATE emergencies SET status = 'en_route' WHERE id = %s", (emergency_id,))
        record_event(cursor, dispatch_id, "assigned", account["id"])
        attempt = enqueue(cursor, dispatch_id)
    return submission_response(dispatch, attempt)


def accessible_dispatch(cursor, dispatch_id, account):
    dispatch = get_dispatch(cursor, dispatch_id)
    if not dispatch or (account["role"] == "driver" and account["ambulance_id"] != dispatch["ambulance_id"]):
        raise HTTPException(status_code=404, detail="Dispatch not found")
    return dispatch


def dispatch_view(dispatch, now):
    return {"dispatch_id": dispatch["id"], "ambulance_id": dispatch["ambulance_id"], "emergency_id": dispatch["emergency_id"],
            "status": "closed" if dispatch["ended_at"] is not None else "en_route",
            "closed": dispatch["ended_at"] is not None,
            **{key: dispatch["assignment"][key] for key in ("hospital_name", "hospital_address", "eta")},
            **(tracking_snapshot(dispatch, now) or {})}


@router.get("/")
def get_all_dispatches(account=Depends(current_account)):
    with transaction() as cursor:
        predicate = " WHERE d.ambulance_id = %s" if account["role"] == "driver" else ""
        params = (account["ambulance_id"],) if predicate else ()
        cursor.execute(DISPATCH_ROWS + predicate + " ORDER BY d.started_at DESC", params)
        now = time()
        records = [dispatch_view(dispatch, now) for dispatch in cursor.fetchall()]
        return {"dispatches": records, "total": len(records)}


@router.get("/{dispatch_id}")
def get_dispatch_status(dispatch_id: str, account=Depends(current_account)):
    with transaction() as cursor:
        dispatch = accessible_dispatch(cursor, dispatch_id, account)
        return {**dispatch_view(dispatch, time()), "route": dispatch["geometry"]}


@router.get("/{dispatch_id}/notification")
def get_notification(dispatch_id: str, account=Depends(require_operator)):
    with transaction() as cursor:
        accessible_dispatch(cursor, dispatch_id, account)
        return notification_view(notification_for(cursor, dispatch_id))


@router.post("/{dispatch_id}/notification/retry", status_code=202)
def retry_notification(dispatch_id: str, data: RetryRequest, account=Depends(require_operator)):
    with transaction() as cursor:
        cursor.execute("SELECT id, ended_at FROM dispatches WHERE id = %s FOR UPDATE", (dispatch_id,))
        dispatch = cursor.fetchone()
        if not dispatch:
            raise HTTPException(status_code=404, detail="Dispatch not found")
        latest = notification_for(cursor, dispatch_id)
        if latest and str(latest["id"]) != str(data.attempt_id):
            return notification_view(latest)
        if dispatch["ended_at"] is not None or not latest or latest["status"] not in RETRYABLE:
            raise HTTPException(status_code=409, detail="Only a failed notification for an active dispatch can be retried")
        record_event(cursor, dispatch_id, "whatsapp_retry", account["id"])
        return notification_view(enqueue(cursor, dispatch_id))


@router.post("/{dispatch_id}/send-update", status_code=202)
def send_dispatch_update(dispatch_id: str, data: DispatchUpdate, account=Depends(require_operator)):
    with transaction() as cursor:
        accessible_dispatch(cursor, dispatch_id, account)
        attempt = enqueue(cursor, dispatch_id, "update", data.model_dump())
        return {"success": True, "message": "Update queued for WhatsApp", "dispatch_id": dispatch_id, "whatsapp_status": notification_view(attempt)}


@router.post("/whatsapp/callback/{attempt_id}", status_code=204)
async def whatsapp_callback(attempt_id: UUID, request: Request):
    url = callback_url(attempt_id)
    if not url or not sms_service.auth_token or not sms_service.account_sid:
        raise HTTPException(status_code=503, detail="Twilio status callbacks are not configured")
    from twilio.request_validator import RequestValidator

    async with request.form() as form:
        if not RequestValidator(sms_service.auth_token).validate(url, form, request.headers.get("X-Twilio-Signature", "")):
            raise HTTPException(status_code=403, detail="Invalid Twilio signature")
        if form.get("AccountSid") != sms_service.account_sid:
            raise HTTPException(status_code=403, detail="Unexpected Twilio account")
        sid = form.get("MessageSid")
        status = form.get("MessageStatus")
        if not isinstance(sid, str) or not re.fullmatch(r"(?:SM|MM)[0-9a-fA-F]{32}", sid):
            raise HTTPException(status_code=422, detail="Invalid Twilio message SID")
        if not isinstance(status, str) or status not in STATUS_ORDER or status in {"pending", "submitting", "unknown"}:
            return Response(status_code=204)
        code = form.get("ErrorCode")
    try:
        applied = await run_in_threadpool(apply_status, attempt_id, status=status, message_sid=sid, error_code=code)
    except UniqueViolation:
        applied = False
    if not applied:
        raise HTTPException(status_code=404, detail="Matching notification attempt not found")
    return Response(status_code=204)
