from fastapi import APIRouter, Depends, HTTPException
from typing import List, Dict, Any
from time import time
from uuid import uuid4

from pydantic import BaseModel, Field
from services.accounts import current_account, require_operator
from services.journeys import Latitude, Longitude, journey_snapshot

router = APIRouter()
active_journeys = {}


class AmbulanceLocation(BaseModel):
    latitude: Latitude
    longitude: Longitude
    address: str = Field(min_length=1)


class AmbulanceDriver(BaseModel):
    name: str = Field(min_length=1)
    phone: str = Field(pattern=r"^\+[1-9][0-9]{6,14}$")


class NewAmbulance(BaseModel):
    vehicle_number: str = Field(min_length=1)
    type: str = Field(min_length=1)
    status: str = "available"
    current_location: AmbulanceLocation
    driver: AmbulanceDriver
    equipment: list[str] = Field(default_factory=list)

# Mock ambulance data
mock_ambulances = [
    {
        "id": "AMB-105",
        "vehicle_number": "KA-05-MN-9876",
        "type": "Advanced Life Support",
        "status": "available",
        "current_location": {
            "latitude": 28.5672,
            "longitude": 77.2100,
            "address": "AIIMS Hospital, New Delhi"
        },
        "driver": {
            "name": "Amit Sharma",
            "phone": "+917483588380"  # Keep same for demo
        },
        "equipment": ["Defibrillator", "Oxygen", "Stretcher"]
    },
    {
        "id": "AMB-208",
        "vehicle_number": "MH-12-XY-4321",
        "type": "Basic Life Support",
        "status": "available",
        "current_location": {
            "latitude": 28.6129,
            "longitude": 77.2295,
            "address": "India Gate Area"
        },
        "driver": {
            "name": "Priya Verma",
            "phone": "+918618243016"  # Keep same for demo
        },
        "equipment": ["Oxygen", "Stretcher"]
    },
    {
        "id": "AMB-312",
        "vehicle_number": "DL-08-PQ-7890",
        "type": "Advanced Life Support",
        "status": "available",
        "current_location": {
            "latitude": 28.6400,
            "longitude": 77.2300,
            "address": "Karol Bagh Area"
        },
        "driver": {
            "name": "Rahul Singh",
            "phone": "+917483588380"  # Keep same for demo
        },
        "equipment": ["Defibrillator", "Oxygen", "Ventilator", "Stretcher"]
    },
    {
        "id": "AMB-456",
        "vehicle_number": "UP-16-RS-2468",
        "type": "Basic Life Support",
        "status": "available",
        "current_location": {
            "latitude": 28.6050,
            "longitude": 77.2150,
            "address": "Nehru Place Area"
        },
        "driver": {
            "name": "Neha Gupta",
            "phone": "+918618243016"  # Keep same for demo
        },
        "equipment": ["Oxygen", "First Aid Kit", "Stretcher"]
    },
    {
        "id": "AMB-589",
        "vehicle_number": "HR-26-TU-1357",
        "type": "Advanced Life Support",
        "status": "available",
        "current_location": {
            "latitude": 28.6280,
            "longitude": 77.2180,
            "address": "Connaught Place Area"
        },
        "driver": {
            "name": "Vikram Patel",
            "phone": "+917483588380"  # Keep same for demo
        },
        "equipment": ["Defibrillator", "Oxygen", "ECG Monitor", "Stretcher"]
    }
]


def find_ambulance(ambulance_id):
    return next((ambulance for ambulance in mock_ambulances if ambulance["id"] == ambulance_id), None)


def fleet_snapshot(ambulance, now):
    journey = active_journeys.get(ambulance["id"])
    if journey is None:
        return ambulance
    tracking = journey_snapshot(journey, now)
    return {
        **ambulance,
        "status": tracking["status"],
        "current_location": tracking["current_location"],
        "journey": tracking,
    }


@router.get("/")
async def get_all_ambulances(account=Depends(current_account)) -> List[Dict[str, Any]]:
    """Get all ambulances with their current status and location"""
    now = time()
    if account["role"] == "driver":
        ambulance = find_ambulance(account["ambulance_id"])
        return [driver_snapshot(ambulance, now)] if ambulance else []
    return [fleet_snapshot(ambulance, now) for ambulance in mock_ambulances]


@router.post("/", status_code=201, dependencies=[Depends(require_operator)])
async def create_ambulance(data: NewAmbulance):
    if data.status not in {"available", "maintenance", "out_of_service"}:
        raise HTTPException(status_code=422, detail="Invalid starting status")
    number = data.vehicle_number.strip().upper()
    if not number or not data.driver.name.strip() or not data.current_location.address.strip():
        raise HTTPException(status_code=422, detail="Vehicle, driver, and location are required")
    if any(ambulance["vehicle_number"] == number for ambulance in mock_ambulances):
        raise HTTPException(status_code=409, detail="This vehicle number is already registered")
    ambulance = {**data.model_dump(), "id": f"AMB-{uuid4().hex[:8].upper()}", "vehicle_number": number}
    mock_ambulances.append(ambulance)
    return ambulance


def driver_snapshot(ambulance, now):
    fields = {"id", "type", "status", "current_location", "journey"}
    return {key: value for key, value in fleet_snapshot(ambulance, now).items() if key in fields}


@router.get("/{ambulance_id}")
async def get_ambulance(ambulance_id: str, account=Depends(current_account)) -> Dict[str, Any]:
    """Get specific ambulance details"""
    ambulance = find_ambulance(ambulance_id)
    if not ambulance or (account["role"] == "driver" and account["ambulance_id"] != ambulance_id):
        raise HTTPException(status_code=404, detail="Ambulance not found")
    return driver_snapshot(ambulance, time()) if account["role"] == "driver" else fleet_snapshot(ambulance, time())


@router.put("/{ambulance_id}/status", dependencies=[Depends(require_operator)])
async def update_ambulance_status(ambulance_id: str, status: Dict[str, str]) -> Dict[str, Any]:
    """Update ambulance status"""
    ambulance = find_ambulance(ambulance_id)
    if not ambulance:
        raise HTTPException(status_code=404, detail="Ambulance not found")
    new_status = status.get("status")
    if new_status not in {"available", "en_route", "at_scene", "maintenance", "out_of_service"}:
        raise HTTPException(status_code=400, detail="Invalid ambulance status")
    journey = active_journeys.pop(ambulance_id, None)
    if journey is not None:
        journey["ended_at"] = time()
        snapshot = journey_snapshot(journey, journey["ended_at"])
        ambulance["last_journey"] = snapshot
        ambulance["current_location"] = {**snapshot["current_location"]}
        if snapshot["status"] == "cancelled":
            ambulance["current_location"]["address"] = "Last simulated position"
    ambulance["status"] = new_status
    return {
        "success": True,
        "message": f"Ambulance {ambulance_id} status updated",
        "ambulance_id": ambulance_id,
        "new_status": new_status
    }
