from fastapi import APIRouter, Depends, HTTPException
from typing import Dict, Any
from time import time
from uuid import uuid4

from pydantic import ValidationError
from routers.ambulances import active_journeys, find_ambulance
from services.accounts import current_account, require_operator
from services.journeys import JourneyRoute, distance_between, journey_snapshot, start_journey
from services.sms_service import sms_service

router = APIRouter()

# In-memory storage for dispatches (replace with database in production)
dispatches = {}
journeys = {}


def dispatch_response(dispatch):
    return {
        "success": True,
        "message": "Ambulance dispatched successfully",
        **{field: dispatch[field] for field in ("dispatch_id", "ambulance_id", "emergency_id", "hospital_name", "eta")},
        "whatsapp_status": {
            "sent": dispatch["whatsapp_sent"],
            "message_sid": dispatch["whatsapp_sid"],
            "status": dispatch.get("whatsapp_status_at_submission"),
            "error": dispatch["whatsapp_error"],
        },
    }


@router.post("/", dependencies=[Depends(require_operator)])
async def dispatch_ambulance(dispatch_data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Dispatch an ambulance to an emergency location via WhatsApp

    Expected data:
    - ambulance_id: ID of the ambulance to dispatch
    - emergency_id: ID of the emergency
    - patient_info: Patient information (optional)
    - hospital_name: Name of the destination hospital
    - hospital_address: Address of the destination hospital
    - driver_phone: Driver's phone number (E.164 format, e.g., +919876543210)
    - eta: Estimated time of arrival (optional)
    """
    ambulance_id = dispatch_data.get("ambulance_id")
    hospital_name = dispatch_data.get("hospital_name")
    hospital_address = dispatch_data.get("hospital_address")
    driver_phone = dispatch_data.get("driver_phone")
    emergency_id = dispatch_data.get("emergency_id")

    # Validate required fields
    if not all([ambulance_id, hospital_name, hospital_address, driver_phone]):
        raise HTTPException(
            status_code=400,
            detail="Missing required fields: ambulance_id, hospital_name, hospital_address, driver_phone"
        )

    ambulance = find_ambulance(ambulance_id)
    route = None
    address = dispatch_data.get("destination_address")
    if dispatch_data.get("journey_route") is not None:
        if not ambulance:
            raise HTTPException(status_code=404, detail="Ambulance not found")
        if not emergency_id or not isinstance(address, str) or not address.strip():
            raise HTTPException(status_code=422, detail="Emergency ID and pickup address are required for tracking")
        for dispatch in dispatches.values():
            if dispatch["emergency_id"] == emergency_id:
                if dispatch["ambulance_id"] != ambulance_id:
                    raise HTTPException(status_code=409, detail="This emergency is already assigned to another ambulance")
                return dispatch_response(dispatch)
        try:
            route = JourneyRoute.model_validate(dispatch_data["journey_route"])
        except ValidationError as error:
            raise HTTPException(status_code=422, detail="Invalid dispatch route geometry or duration") from error
        location = ambulance["current_location"]
        origin = (location["longitude"], location["latitude"])
        if distance_between(origin, route.coordinates[0]) > 300:
            raise HTTPException(status_code=409, detail="Ambulance position changed. Recalculate routes before dispatching.")
    if ambulance and (ambulance["status"] != "available" or ambulance_id in active_journeys):
        raise HTTPException(status_code=409, detail="This ambulance is no longer available")

    dispatch_id = f"DSP-{uuid4().hex[:12].upper()}"
    eta = f"{(route.duration_seconds + 59) // 60} minutes" if route else dispatch_data.get("eta", "8 minutes")
    notification_eta = eta
    if route:
        minutes, seconds = divmod(route.duration_seconds, 60)
        notification_eta = f"{minutes} minutes {seconds} seconds to pickup"

    # Send WhatsApp notification
    whatsapp_result = sms_service.send_hospital_assignment(
        driver_phone=driver_phone,
        ambulance_id=ambulance_id,
        hospital_name=hospital_name,
        hospital_address=hospital_address,
        patient_info=dispatch_data.get("patient_info"),
        eta=notification_eta,
        driver_name=ambulance["driver"]["name"] if ambulance else dispatch_data.get("driver_name"),
    )

    # Store dispatch information
    dispatches[dispatch_id] = {
        "dispatch_id": dispatch_id,
        "ambulance_id": ambulance_id,
        "emergency_id": emergency_id,
        "hospital_name": hospital_name,
        "hospital_address": hospital_address,
        "driver_phone": driver_phone,
        "patient_info": dispatch_data.get("patient_info"),
        "eta": eta,
        "status": "dispatched",
        "whatsapp_sent": whatsapp_result.get("success", False),
        "whatsapp_sid": whatsapp_result.get("message_sid"),
        "whatsapp_status_at_submission": whatsapp_result.get("status"),
        "whatsapp_error": whatsapp_result.get("error")
    }

    if route is not None:
        journey = start_journey(route, dispatch_id, emergency_id, address)
        journeys[dispatch_id] = journey
        active_journeys[ambulance_id] = journey
    elif ambulance:
        ambulance["status"] = "en_route"

    return dispatch_response(dispatches[dispatch_id])


@router.get("/{dispatch_id}")
async def get_dispatch_status(dispatch_id: str, account=Depends(current_account)) -> Dict[str, Any]:
    """Get status of a dispatch"""
    dispatch = dispatches.get(dispatch_id)

    if not dispatch or (account["role"] == "driver" and account["ambulance_id"] != dispatch["ambulance_id"]):
        raise HTTPException(status_code=404, detail="Dispatch not found")

    ambulance = find_ambulance(dispatch["ambulance_id"])
    journey = journeys.get(dispatch_id)
    tracking = journey_snapshot(journey, time()) if journey else {}
    return {
        "dispatch_id": dispatch_id,
        "status": dispatch.get("status", "en_route"),
        "ambulance_id": dispatch.get("ambulance_id"),
        "hospital_name": dispatch.get("hospital_name"),
        "hospital_address": dispatch.get("hospital_address"),
        "eta": dispatch.get("eta", "5 minutes"),
        "whatsapp_sent": dispatch.get("whatsapp_sent", False),
        "current_location": ambulance["current_location"] if ambulance else None,
        **tracking,
        "route": journey["route"].model_dump() if journey else None,
    }


@router.post("/{dispatch_id}/send-update", dependencies=[Depends(require_operator)])
async def send_dispatch_update(dispatch_id: str, update_data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Send an update message to the ambulance driver via WhatsApp

    Expected data:
    - update_type: Type of update (e.g., "ROUTE_CHANGE", "PRIORITY_UPDATE")
    - details: Update details message
    """
    dispatch = dispatches.get(dispatch_id)

    if not dispatch:
        raise HTTPException(status_code=404, detail="Dispatch not found")

    update_type = update_data.get("update_type", "UPDATE")
    details = update_data.get("details", "")

    if not details:
        raise HTTPException(
            status_code=400, detail="Update details are required")

    # Send WhatsApp update
    whatsapp_result = sms_service.send_emergency_update(
        driver_phone=dispatch.get("driver_phone"),
        ambulance_id=dispatch.get("ambulance_id"),
        update_type=update_type,
        details=details
    )

    return {
        "success": True,
        "message": "Update sent to driver via WhatsApp",
        "dispatch_id": dispatch_id,
        "whatsapp_status": {
            "sent": whatsapp_result.get("success", False),
            "message_sid": whatsapp_result.get("message_sid"),
            "error": whatsapp_result.get("error") if not whatsapp_result.get("success") else None
        }
    }


@router.get("/")
async def get_all_dispatches(account=Depends(current_account)) -> Dict[str, Any]:
    """Get all dispatches"""
    now = time()
    records = []
    for dispatch_id, dispatch in dispatches.items():
        if account["role"] == "driver":
            if account["ambulance_id"] != dispatch["ambulance_id"]:
                continue
            record = {key: dispatch[key] for key in ("dispatch_id", "ambulance_id", "status", "hospital_name", "eta")}
        else:
            record = {**dispatch}
        if dispatch_id in journeys:
            record.update(journey_snapshot(journeys[dispatch_id], now))
        records.append(record)
    return {"dispatches": records, "total": len(records)}
