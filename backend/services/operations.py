from time import time

from psycopg2.extras import Json

from services.journeys import JourneyRoute, journey_snapshot


DISPATCH_ROWS = """
    SELECT d.*, r.geometry, r.cumulative_distances
    FROM dispatches d LEFT JOIN dispatch_routes r ON r.dispatch_id = d.id
"""


def insert_ambulance(cursor, ambulance, *, ignore_existing=False):
    sql = "INSERT INTO ambulances (id, vehicle_number, status, profile, location) VALUES (%s, %s, %s, %s, %s)"
    if ignore_existing:
        sql += " ON CONFLICT DO NOTHING"
    profile = {key: value for key, value in ambulance.items() if key not in {"id", "vehicle_number", "status", "current_location"}}
    cursor.execute(sql, (ambulance["id"], ambulance["vehicle_number"], ambulance["status"], Json(profile), Json(ambulance["current_location"])))


def get_ambulance(cursor, ambulance_id, *, lock=False):
    suffix = " FOR UPDATE" if lock else ""
    cursor.execute("SELECT * FROM ambulances WHERE id = %s" + suffix, (ambulance_id,))
    return cursor.fetchone()


def get_dispatch(cursor, dispatch_id):
    cursor.execute(DISPATCH_ROWS + " WHERE d.id = %s", (dispatch_id,))
    return cursor.fetchone()


def get_latest_dispatch(cursor, ambulance_id):
    cursor.execute(DISPATCH_ROWS + " WHERE d.ambulance_id = %s ORDER BY (d.ended_at IS NULL) DESC, d.started_at DESC, d.id DESC LIMIT 1", (ambulance_id,))
    return cursor.fetchone()


def tracking_snapshot(dispatch, now):
    if not dispatch or not dispatch["geometry"]:
        return None
    return journey_snapshot({
        "route": JourneyRoute.model_construct(**dispatch["geometry"]),
        "distances": dispatch["cumulative_distances"],
        "dispatch_id": dispatch["id"],
        "emergency_id": dispatch["emergency_id"],
        "address": dispatch["assignment"]["destination_address"],
        "started_at": dispatch["started_at"],
        "ended_at": dispatch["ended_at"],
    }, now)


def fleet_snapshot(ambulance, dispatch, now):
    info = {**ambulance["profile"], "id": ambulance["id"], "vehicle_number": ambulance["vehicle_number"],
            "status": ambulance["status"], "current_location": ambulance["location"]}
    tracking = tracking_snapshot(dispatch, now)
    if tracking and dispatch["ended_at"] is None:
        info.update(status=tracking["status"], current_location=tracking["current_location"], journey=tracking)
    return info


def record_event(cursor, dispatch_id, kind, actor_id=None):
    cursor.execute("INSERT INTO dispatch_events (dispatch_id, kind, actor_id) VALUES (%s, %s, %s)", (dispatch_id, kind, actor_id))


def end_dispatch(cursor, dispatch, ambulance, actor_id):
    now = time()
    tracking = tracking_snapshot({**dispatch, "ended_at": now}, now)
    arrived = (tracking and tracking["status"] == "at_scene") or ambulance["status"] == "at_scene"
    cursor.execute("UPDATE dispatches SET ended_at = %s WHERE id = %s", (now, dispatch["id"]))
    # Only update this incident if the assignment is still the latest active one.
    cursor.execute("UPDATE emergencies SET status = %s WHERE id = %s", ("completed" if arrived else "awaiting_dispatch", dispatch["emergency_id"]))
    record_event(cursor, dispatch["id"], "released" if arrived else "cancelled", actor_id)
    if not tracking:
        return ambulance["location"]
    return tracking["current_location"] if arrived else {**tracking["current_location"], "address": "Last simulated position"}
