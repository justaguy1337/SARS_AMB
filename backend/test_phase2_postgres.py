import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4

import psycopg2
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg2 import sql
from twilio.request_validator import RequestValidator

from migrate import migrate
from routers import ambulances, dispatch, emergencies
from services.accounts import current_account
from services.ambulance_seed import demo_ambulances
from services.notifications import callback_url, process_next_notification
from services.operations import insert_ambulance
from services.postgres import transaction


def new_app():
    app = FastAPI()
    app.dependency_overrides[current_account] = lambda: {"id": 1, "role": "dispatcher", "ambulance_id": None}
    app.include_router(ambulances.router, prefix="/api/ambulances")
    app.include_router(dispatch.router, prefix="/api/dispatch")
    app.include_router(emergencies.router, prefix="/api/emergencies")
    return app


@unittest.skipUnless(os.getenv("SARS_TEST_DATABASE_URL"), "Set SARS_TEST_DATABASE_URL to run PostgreSQL integration tests")
class PhaseTwoTest(unittest.TestCase):
    def setUp(self):
        dsn = os.environ["SARS_TEST_DATABASE_URL"]
        schema = "sars_test_" + uuid4().hex
        with psycopg2.connect(dsn) as conn, conn.cursor() as cursor:
            cursor.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
        conn.close()
        self.addCleanup(self.drop_schema, dsn, schema)
        self.enterContext(patch.dict(os.environ, {
            "SARS_DATABASE_URL": psycopg2.extensions.make_dsn(dsn, options=f"-c search_path={schema}"),
            "SARS_TWILIO_CALLBACK_BASE_URL": "https://example.test/api/dispatch/whatsapp/callback",
        }))
        migrate()
        migrate()
        with transaction() as cursor:
            for ambulance in demo_ambulances[:2]:
                insert_ambulance(cursor, ambulance)

    @staticmethod
    def drop_schema(dsn, schema):
        with psycopg2.connect(dsn) as conn, conn.cursor() as cursor:
            cursor.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))
        conn.close()

    @staticmethod
    def payload(emergency_id, ambulance=0):
        vehicle = demo_ambulances[ambulance]
        origin = vehicle["current_location"]
        pickup = {"address": "Example pickup", "longitude": 77.23, "latitude": 28.60}
        return {"request_id": str(uuid4()), "emergency_id": emergency_id, "ambulance_id": vehicle["id"],
                "hospital_name": "Example Hospital", "hospital_address": "Example address", "destination_address": pickup["address"],
                "emergency_report": {"description": "Training incident", "location": pickup},
                "journey_route": {"coordinates": [[origin["longitude"], origin["latitude"]], [77.23, 28.60]],
                                  "duration_seconds": 120, "distance_meters": 2000}}

    def race(self, payloads):
        barrier = Barrier(len(payloads), timeout=10)

        def create(payload):
            with TestClient(new_app()) as client:
                barrier.wait()
                return client.post("/api/dispatch/", json=payload)

        with ThreadPoolExecutor(max_workers=len(payloads)) as threads:
            return list(threads.map(create, payloads))

    def test_concurrent_assignment_and_idempotent_replay_survive_new_app(self):
        first = self.payload("test-first")
        responses = self.race([first, first, self.payload("test-second")])
        successful = [response for response in responses if response.is_success]
        self.assertIn(409, [response.status_code for response in responses])
        ids = {response.json()["dispatch_id"] for response in successful}
        self.assertEqual(len(ids), 1)
        dispatch_id = ids.pop()
        winner = first if successful[0].json()["emergency_id"] == "test-first" else None
        with TestClient(new_app()) as client:
            record = client.get(f"/api/dispatch/{dispatch_id}").json()
            self.assertEqual(record["route"]["duration_seconds"], 120)
            self.assertEqual(len(client.get("/api/emergencies/").json()), 1)
            self.assertEqual(client.get("/api/ambulances/").json()[0]["journey"]["dispatch_id"], dispatch_id)
            if winner:
                self.assertEqual(client.post("/api/dispatch/", json=winner).json()["dispatch_id"], dispatch_id)
        with transaction() as cursor:
            cursor.execute("SELECT count(*) AS total FROM whatsapp_attempts")
            self.assertEqual(cursor.fetchone()["total"], 1)

    def test_same_emergency_cannot_reserve_two_ambulances(self):
        results = self.race([self.payload("test-shared"), self.payload("test-shared", 1)])
        self.assertEqual(sorted(response.status_code for response in results), [200, 409])

    def test_release_preserves_history_and_allows_cancelled_emergency_to_be_reassigned(self):
        with TestClient(new_app()) as client:
            payload = self.payload("test-release")
            original = client.post("/api/dispatch/", json=payload).json()["dispatch_id"]
            self.assertEqual(client.delete("/api/emergencies/test-release").status_code, 409)
            self.assertEqual(client.put(f"/api/ambulances/{payload['ambulance_id']}/status", json={"status": "available"}).status_code, 200)
            self.assertEqual(client.get(f"/api/dispatch/{original}").json()["status"], "cancelled")
            self.assertEqual(client.post("/api/dispatch/", json=payload).json()["dispatch_id"], original)
            replacement = client.post("/api/dispatch/", json=self.payload("test-release", 1))
            self.assertEqual(replacement.status_code, 200)
            self.assertNotEqual(original, replacement.json()["dispatch_id"])

    def test_shared_emergency_create_update_archive_and_legacy_import(self):
        with TestClient(new_app()) as first, TestClient(new_app()) as second:
            draft = self.payload("browser-old")["emergency_report"]
            record = first.post("/api/emergencies/", json=draft).json()["emergency"]
            path = f"/api/emergencies/{record['id']}"
            self.assertEqual(second.get(path).json()["description"], draft["description"])
            self.assertEqual(second.put(path, json={"description": "Updated"}).status_code, 200)
            self.assertEqual(first.get(path).json()["description"], "Updated")
            self.assertEqual(first.delete(path).status_code, 200)
            self.assertEqual(second.get(path).status_code, 404)
            legacy = {**draft, "id": "browser-old", "status": "en_route", "assignedAmbulanceId": "stale", "dispatchId": "stale"}
            self.assertEqual(first.post("/api/emergencies/import", json=[legacy]).json(), {"imported": 1, "skipped": 0})
            self.assertEqual(second.post("/api/emergencies/import", json=[legacy]).json(), {"imported": 0, "skipped": 1})
            imported = second.get("/api/emergencies/browser-old").json()
            self.assertEqual(imported["status"], "awaiting_dispatch")
            self.assertNotIn("assignedAmbulanceId", imported)

    def test_signed_callbacks_retry_without_dispatch_and_unordered_updates(self):
        account_sid, token = "AC" + "a" * 32, "test-token"
        first_sid, second_sid = "SM" + "b" * 32, "SM" + "c" * 32
        validator = RequestValidator(token)
        with TestClient(new_app()) as client, patch.multiple(dispatch.sms_service, account_sid=account_sid, auth_token=token):
            payload = self.payload("test-message")
            result = client.post("/api/dispatch/", json=payload).json()
            reference = result["dispatch_id"]
            notification = f"/api/dispatch/{reference}/notification"
            first = result["whatsapp_status"]["attempt_id"]

            def callback(attempt, sid, status, code=None, sign=True):
                fields = {"AccountSid": account_sid, "MessageSid": sid, "MessageStatus": status}
                if code:
                    fields["ErrorCode"] = code
                signature = validator.compute_signature(callback_url(attempt), fields) if sign else "invalid"
                response = client.post(f"/api/dispatch/whatsapp/callback/{attempt}", data=fields, headers={"X-Twilio-Signature": signature})
                return response.status_code

            def submit(**kwargs):
                # Simulate a delivery callback arriving before the SDK returns its queued response.
                self.assertEqual(kwargs["status_callback"], callback_url(first))
                self.assertEqual(callback(first, first_sid, "undelivered", "63015"), 204)
                return {"success": True, "status": "queued", "message_sid": first_sid}

            self.assertEqual(callback(first, first_sid, "delivered", sign=False), 403)
            with patch.object(dispatch.sms_service, "send_hospital_assignment", side_effect=submit) as send:
                self.assertTrue(process_next_notification())
                self.assertFalse(process_next_notification())
                send.assert_called_once()
            self.assertEqual(callback(first, first_sid, "sent"), 204)
            self.assertEqual(client.get(notification).json()["error_code"], "63015")
            retry = client.post(f"{notification}/retry", json={"attempt_id": first})
            self.assertEqual(retry.status_code, 202)
            second = retry.json()["attempt_id"]
            self.assertEqual(client.post(f"{notification}/retry", json={"attempt_id": first}).json()["attempt_id"], second)
            self.assertEqual(client.get("/api/dispatch/").json()["total"], 1)
            with patch.object(dispatch.sms_service, "send_hospital_assignment", return_value={"success": True, "status": "queued", "message_sid": second_sid}):
                self.assertTrue(process_next_notification())
            self.assertEqual(callback(second, first_sid, "delivered"), 404)
            self.assertEqual(callback(second, second_sid, "delivered"), 204)
            self.assertEqual(callback(second, second_sid, "delivered"), 204)
            self.assertEqual(client.get(notification).json()["status"], "delivered")
            self.assertEqual(client.post(f"{notification}/retry", json={"attempt_id": second}).status_code, 409)
