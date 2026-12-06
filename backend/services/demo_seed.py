from datetime import datetime, timedelta, timezone

from psycopg2.extras import Json

from services.ambulance_seed import demo_ambulances
from services.operations import insert_ambulance


INCIDENT_TYPES = {
    "ALLERGY": "Allergic Reaction",
    "ANIMAL-BITE": "Animal Bite",
    "ASSAULT": "Assault",
    "BREATHING": "Breathing Difficulty",
    "CAR-CRASH": "Severe Car Accident",
    "CARDIAC": "Cardiac Emergency",
    "DIABETIC": "Diabetic Emergency",
    "DROWNING": "Drowning",
    "FALL": "Fall Injury",
    "FIRE": "Fire",
    "HEART": "Heart Attack",
    "MATERNITY": "Pregnancy Complication",
    "MEDICAL": "Medical Emergency",
    "OTHER": "Other",
    "OVERDOSE": "Drug Overdose",
    "RESP-FAIL": "Respiratory Failure",
    "RESPIRATORY": "Respiratory Distress",
    "SEIZURE": "Seizure",
    "STROKE": "Stroke",
    "TRAFFIC": "Traffic Accident",
}


def seed_demo(cursor):
    for ambulance in demo_ambulances:
        insert_ambulance(cursor, ambulance, ignore_existing=True)

    cursor.execute("SELECT id FROM ambulances WHERE id = ANY(%s) ORDER BY id",
                   ([ambulance["id"] for ambulance in demo_ambulances],))
    unit_ids = [row["id"] for row in cursor.fetchall()]
    if not unit_ids:
        return

    now = datetime.now(timezone.utc)
    for index, (code, incident_type) in enumerate(INCIDENT_TYPES.items()):
        emergency_id = f"EMG-DEMO-{code}"
        dispatch_id = f"DSP-DEMO-{code}"
        location = demo_ambulances[index % len(demo_ambulances)]["current_location"]
        reported = now - timedelta(days=1, hours=6 * index)
        report = {
            "type": incident_type, "description": f"Demo report for {incident_type.lower()}.",
            "priority": ("high", "medium", "critical", "low")[index % 4],
            "location": location, "timeReported": reported.isoformat(),
            "patientName": "Demo patient", "victims": 1, "specialRequirements": [],
        }
        cursor.execute("""
            INSERT INTO emergencies (id, report, status, created_at)
            VALUES (%s, %s, 'completed', %s) ON CONFLICT (id) DO NOTHING
        """, (emergency_id, Json(report), reported))
        if not cursor.rowcount:
            continue

        assignment = {"hospital_name": "Demo hospital", "hospital_address": "New Delhi",
                      "destination_address": location["address"], "eta": "Completed"}
        cursor.execute("""
            INSERT INTO dispatches (id, request_id, emergency_id, ambulance_id, assignment, started_at, ended_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (dispatch_id, f"historical:{emergency_id}", emergency_id, unit_ids[index % len(unit_ids)],
              Json(assignment), reported.timestamp(), reported.timestamp()))
        cursor.execute("""
            INSERT INTO dispatch_events (dispatch_id, kind, occurred_at)
            VALUES (%s, 'historical_assignment', %s)
        """, (dispatch_id, reported))
