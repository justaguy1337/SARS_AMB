from time import time
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from pydantic import Field, ValidationError
from psycopg2.extras import Json

from services.emergency_reports import EmergencyReport, ImportedReport
from services.operations import DISPATCH_ROWS, tracking_snapshot
from services.postgres import transaction

router = APIRouter()

EMERGENCY_ROWS = f"""
    SELECT e.*, to_jsonb(trip) AS dispatch
    FROM emergencies e LEFT JOIN LATERAL (
        {DISPATCH_ROWS} WHERE d.emergency_id = e.id ORDER BY d.started_at DESC, d.id DESC LIMIT 1
    ) trip ON true
"""


def emergency_view(row, now):
    record = {**row["report"], "id": row["id"], "status": row["status"]}
    dispatch = row.get("dispatch")
    if dispatch:
        record["dispatchId"] = dispatch["id"]
        if row["status"] in {"en_route", "at_scene", "completed"}:
            record["assignedAmbulanceId"] = dispatch["ambulance_id"]
        if row["status"] in {"en_route", "at_scene"}:
            tracking = tracking_snapshot(dispatch, now)
            if tracking:
                record.update(status=tracking["status"], journey=tracking)
    return record


@router.get("/")
def list_emergencies():
    with transaction() as cursor:
        cursor.execute(EMERGENCY_ROWS + """
            WHERE e.archived_at IS NULL
            ORDER BY (trip.id IS NOT NULL AND trip.ended_at IS NULL) DESC,
                COALESCE(trip.started_at, EXTRACT(EPOCH FROM e.created_at)) DESC, e.id DESC
        """)
        now = time()
        return [emergency_view(row, now) for row in cursor.fetchall()]


@router.post("/", status_code=201)
def create_emergency(report: EmergencyReport):
    record = report.model_dump(mode="json")
    emergency_id = f"EMG-{uuid4().hex[:12].upper()}"
    with transaction() as cursor:
        cursor.execute("INSERT INTO emergencies (id, report, status) VALUES (%s, %s, 'awaiting_dispatch')", (emergency_id, Json(record)))
    return {"success": True, "emergency": {**record, "id": emergency_id, "status": "awaiting_dispatch"}}


@router.post("/import")
def import_emergencies(reports: Annotated[list[ImportedReport], Field(max_length=500)]):
    imported = 0
    with transaction() as cursor:
        for report in reports:
            data = report.model_dump(mode="json", exclude={"id", "status"})
            status = "completed" if report.status == "completed" else "awaiting_dispatch"
            cursor.execute("INSERT INTO emergencies (id, report, status) VALUES (%s, %s, %s) ON CONFLICT (id) DO NOTHING",
                           (report.id, Json(data), status))
            imported += cursor.rowcount
    return {"imported": imported, "skipped": len(reports) - imported}


@router.get("/{emergency_id}")
def get_emergency(emergency_id: str):
    with transaction() as cursor:
        cursor.execute(EMERGENCY_ROWS + " WHERE e.id = %s AND e.archived_at IS NULL", (emergency_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Emergency not found")
        return emergency_view(row, time())


def lock_editable_emergency(cursor, emergency_id):
    cursor.execute("SELECT * FROM emergencies WHERE id = %s AND archived_at IS NULL FOR UPDATE", (emergency_id,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Emergency not found")
    cursor.execute("SELECT id FROM dispatches WHERE emergency_id = %s AND ended_at IS NULL", (emergency_id,))
    if cursor.fetchone():
        raise HTTPException(status_code=409, detail="Release the active ambulance before changing this emergency")
    return row


@router.put("/{emergency_id}")
def update_emergency(emergency_id: str, changes: dict):
    with transaction() as cursor:
        row = lock_editable_emergency(cursor, emergency_id)
        try:
            report = EmergencyReport.model_validate({**row["report"], **changes}).model_dump(mode="json")
        except ValidationError as error:
            raise HTTPException(status_code=422, detail="Invalid emergency details") from error
        cursor.execute("UPDATE emergencies SET report = %s WHERE id = %s", (Json(report), emergency_id))
    return {"success": True, "emergency": {**report, "id": emergency_id, "status": row["status"]}}


@router.delete("/{emergency_id}")
def archive_emergency(emergency_id: str):
    with transaction() as cursor:
        lock_editable_emergency(cursor, emergency_id)
        cursor.execute("UPDATE emergencies SET archived_at = now() WHERE id = %s", (emergency_id,))
    return {"success": True, "emergency_id": emergency_id}
