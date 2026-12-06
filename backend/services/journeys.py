from bisect import bisect_right
from math import asin, cos, radians, sin, sqrt
from time import time
from typing import Annotated

from pydantic import BaseModel, Field, FiniteFloat


Longitude = Annotated[FiniteFloat, Field(ge=-180, le=180)]
Latitude = Annotated[FiniteFloat, Field(ge=-90, le=90)]


class JourneyRoute(BaseModel):
    coordinates: list[tuple[Longitude, Latitude]] = Field(min_length=2, max_length=30000)
    duration_seconds: int = Field(gt=0, le=86400)
    distance_meters: FiniteFloat = Field(ge=0)


def distance_between(start, end):
    lng1, lat1 = map(radians, start)
    lng2, lat2 = map(radians, end)
    chord = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lng2 - lng1) / 2) ** 2
    return 12_742_000 * asin(sqrt(min(1, chord)))


def start_journey(route, dispatch_id, emergency_id, address, timestamp=None):
    distances = [0.0]
    for start, end in zip(route.coordinates, route.coordinates[1:]):
        distances.append(distances[-1] + distance_between(start, end))
    return {
        "route": route,
        "distances": distances,
        "dispatch_id": dispatch_id,
        "emergency_id": emergency_id,
        "address": address,
        "started_at": time() if timestamp is None else timestamp,
        "ended_at": None,
    }


def journey_snapshot(journey, now):
    route = journey["route"]
    duration = route.duration_seconds
    ended_at = journey["ended_at"]
    elapsed = min(duration, max(0.0, (now if ended_at is None else ended_at) - journey["started_at"]))
    progress = elapsed / duration
    distances = journey["distances"]
    traveled = distances[-1] * progress
    if progress == 0:
        next_route_point_index = 1
        longitude, latitude = route.coordinates[0]
    elif progress == 1:
        next_route_point_index = len(distances)
        longitude, latitude = route.coordinates[-1]
    else:
        next_route_point_index = bisect_right(distances, traveled)
        lower = next_route_point_index - 1
        if next_route_point_index == len(distances):
            longitude, latitude = route.coordinates[-1]
        else:
            segment_length = distances[next_route_point_index] - distances[lower]
            fraction = (traveled - distances[lower]) / segment_length
            start, end = route.coordinates[lower], route.coordinates[next_route_point_index]
            longitude, latitude = (a + (b - a) * fraction for a, b in zip(start, end))

    arrived = progress == 1
    status = "at_scene" if arrived else "en_route" if ended_at is None else "cancelled"
    return {
        "dispatch_id": journey["dispatch_id"],
        "emergency_id": journey["emergency_id"],
        "status": status,
        "progress": progress,
        "next_route_point_index": next_route_point_index,
        "seconds_remaining": duration - elapsed,
        "distance_remaining_meters": route.distance_meters * (1 - progress),
        "started_at": journey["started_at"],
        "arrival_at": journey["started_at"] + duration,
        "destination_address": journey["address"],
        "current_location": {
            "latitude": latitude,
            "longitude": longitude,
            "address": journey["address"] if arrived else "En route to " + journey["address"],
        },
    }
