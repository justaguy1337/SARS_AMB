from fastapi import APIRouter, Depends, HTTPException
from time import time
from uuid import uuid4

from psycopg2.errors import UniqueViolation
from psycopg2.extras import Json
from pydantic import BaseModel, Field
from services.accounts import current_account, require_operator
from services.journeys import Latitude, Longitude
from services.operations import DISPATCH_ROWS, end_dispatch, fleet_snapshot, get_ambulance as lockable_ambulance, get_latest_dispatch, insert_ambulance
from services.postgres import transaction

router = APIRouter()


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


def find_ambulance(ambulance_id):
    with transaction() as cursor:
        return lockable_ambulance(cursor, ambulance_id)


def visible_ambulance(data, account):
    if account["role"] == "driver":
        return {key: value for key, value in data.items() if key in {"id", "type", "status", "current_location", "journey"}}
    return data


@router.get("/")
def get_all_ambulances(account=Depends(current_account)):
    driver = account["role"] == "driver"
    predicate = "WHERE a.id = %s" if driver else ""
    params = (account["ambulance_id"],) if driver else ()
    with transaction() as cursor:
        cursor.execute(f"""
            SELECT a.*, to_jsonb(trip) AS dispatch
            FROM ambulances a LEFT JOIN LATERAL (
                {DISPATCH_ROWS} WHERE d.ambulance_id = a.id AND d.ended_at IS NULL
            ) trip ON true {predicate} ORDER BY a.id
        """, params)
        now = time()
        return [visible_ambulance(fleet_snapshot(row, row["dispatch"], now), account) for row in cursor.fetchall()]


@router.post("/", status_code=201, dependencies=[Depends(require_operator)])
def create_ambulance(data: NewAmbulance):
    if data.status not in {"available", "maintenance", "out_of_service"}:
        raise HTTPException(status_code=422, detail="Invalid starting status")
    number = data.vehicle_number.strip().upper()
    if not number or not data.driver.name.strip() or not data.current_location.address.strip():
        raise HTTPException(status_code=422, detail="Vehicle, driver, and location are required")
    ambulance = {**data.model_dump(), "id": f"AMB-{uuid4().hex[:8].upper()}", "vehicle_number": number}
    try:
        with transaction() as cursor:
            insert_ambulance(cursor, ambulance)
    except UniqueViolation as error:
        raise HTTPException(status_code=409, detail="This vehicle number is already registered") from error
    return ambulance


@router.get("/{ambulance_id}")
def get_ambulance(ambulance_id: str, account=Depends(current_account)):
    if account["role"] == "driver" and account["ambulance_id"] != ambulance_id:
        raise HTTPException(status_code=404, detail="Ambulance not found")
    with transaction() as cursor:
        ambulance = lockable_ambulance(cursor, ambulance_id)
        if not ambulance:
            raise HTTPException(status_code=404, detail="Ambulance not found")
        dispatch = get_latest_dispatch(cursor, ambulance_id)
        return visible_ambulance(fleet_snapshot(ambulance, dispatch, time()), account)


@router.put("/{ambulance_id}/status")
def update_ambulance_status(ambulance_id: str, status: dict[str, str], account=Depends(require_operator)):
    new_status = status.get("status")
    if new_status not in {"available", "en_route", "at_scene", "maintenance", "out_of_service"}:
        raise HTTPException(status_code=400, detail="Invalid ambulance status")
    with transaction() as cursor:
        ambulance = lockable_ambulance(cursor, ambulance_id, lock=True)
        if not ambulance:
            raise HTTPException(status_code=404, detail="Ambulance not found")
        dispatch = get_latest_dispatch(cursor, ambulance_id)
        location = ambulance["location"]
        if dispatch and dispatch["ended_at"] is None:
            if new_status in {"en_route", "at_scene"} and dispatch["geometry"]:
                raise HTTPException(status_code=409, detail="A tracked dispatch controls this ambulance's current status")
            if new_status not in {"en_route", "at_scene"}:
                location = end_dispatch(cursor, dispatch, ambulance, account["id"])
        cursor.execute("UPDATE ambulances SET status = %s, location = %s WHERE id = %s", (new_status, Json(location), ambulance_id))
    return {"success": True, "ambulance_id": ambulance_id, "new_status": new_status}
