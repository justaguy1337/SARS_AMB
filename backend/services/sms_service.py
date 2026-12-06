import os
import json
from pathlib import Path
from typing import Optional
from dotenv import dotenv_values, load_dotenv

ENV_FILE = Path(__file__).resolve().parents[1] / ".env"
load_dotenv(ENV_FILE)


class WhatsAppService:
    def __init__(self):
        """Initialize Twilio client for WhatsApp messaging"""
        self.account_sid = os.getenv("TWILIO_ACCOUNT_SID")
        self.auth_token = os.getenv("TWILIO_AUTH_TOKEN")

        # Check if Twilio is configured
        self.is_configured = all([
            self.account_sid and self.account_sid != "your_account_sid_here",
            self.auth_token and self.auth_token != "your_auth_token_here",
        ])

        if self.is_configured:
            try:
                from twilio.rest import Client
                from twilio.http.http_client import TwilioHttpClient
                self.client = Client(self.account_sid, self.auth_token, http_client=TwilioHttpClient(timeout=15))
                print("✅ Twilio WhatsApp service initialized successfully")
                print(f"   WhatsApp From: {self.whatsapp_number}")
            except Exception as e:
                print(f"⚠️ Twilio initialization failed: {e}")
                self.is_configured = False
                self.client = None
        else:
            print("⚠️ Twilio not configured. WhatsApp notifications will be disabled.")
            print("   Set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN in .env file")
            self.client = None

    @property
    def whatsapp_number(self):
        # Use the local sender setting even when a reload worker inherited an older value.
        configured = dotenv_values(ENV_FILE).get("TWILIO_WHATSAPP_NUMBER")
        return (configured or os.getenv("TWILIO_WHATSAPP_NUMBER") or "whatsapp:+14155238886").strip()

    def send_hospital_assignment(
        self,
        driver_phone: str,
        ambulance_id: str,
        hospital_name: str,
        hospital_address: str,
        patient_info: Optional[str] = None,
        eta: Optional[str] = None,
        driver_name: Optional[str] = None,
        status_callback: Optional[str] = None
    ) -> dict:
        """
        Send WhatsApp message to ambulance driver about hospital assignment

        Args:
            driver_phone: Driver's phone number (shown in UI but message goes to admin)
            ambulance_id: Ambulance identifier
            hospital_name: Name of the destination hospital
            hospital_address: Address of the hospital
            patient_info: Optional patient condition/info
            eta: Optional estimated time of arrival
            driver_name: Optional driver's name

        Returns:
            dict: Response with success status and message SID or error
        """
        # If Twilio is not configured, return mock success
        if not self.is_configured:
            return {
                "success": False,
                "error": "Twilio not configured. WhatsApp not sent (development mode).",
                "to": driver_phone,
                "mock": True
            }

        try:
            # Extract driver name from phone number or use a fallback
            import random
            random_names = [
                "Amit Sharma", "Priya Verma", "Rahul Singh",
                "Neha Gupta", "Vikram Patel", "Rajesh Kumar",
                "Suresh Yadav", "Deepak Sharma", "Manoj Tiwari"
            ]

            # If driver_name is not provided, try to extract from phone number or use random
            if not driver_name or driver_name.strip() == "":
                # Use phone number hash to consistently get same name for same number
                phone_hash = hash(driver_phone) % len(random_names)
                display_name = random_names[phone_hash]
            else:
                display_name = driver_name

            # Format the message - include driver info
            message_body = f"""🚨 *HOSPITAL ASSIGNMENT* - {ambulance_id}

👨‍✈️ *DRIVER:* {display_name}
📞 *PHONE:* {driver_phone}
🏥 *DESTINATION:* {hospital_name}
📍 *ADDRESS:* {hospital_address}"""

            if patient_info:
                message_body += f"\n👤 *PATIENT:* {patient_info}"

            if eta:
                # Add "minutes" if not already present
                eta_str = str(eta)
                eta_text = eta_str if 'minute' in eta_str.lower(
                ) else f"{eta_str} minutes"
                message_body += f"\n⏱️ *ETA:* {eta_text}"

            message_body += "\n\n⚠️ Message sent to admin for monitoring."

            # Send WhatsApp message to ADMIN NUMBER instead of driver
            # All messages go to +917483588380
            admin_number = "whatsapp:+917483588380"
            if self.whatsapp_number.strip().lower() == admin_number:
                return {"success": False, "error": "Set TWILIO_WHATSAPP_NUMBER to a Twilio WhatsApp sender different from the recipient."}

            content_sid = os.getenv("SARS_TWILIO_ASSIGNMENT_CONTENT_SID")
            variables = {"1": ambulance_id, "2": hospital_name, "3": hospital_address, "4": str(eta or "Unavailable")}
            message = self._submit(admin_number, message_body, status_callback, content_sid, variables)

            return {
                "success": True,
                "message_sid": message.sid,
                "status": message.status,
                "to": driver_phone,  # Return driver phone for UI display
                "actual_recipient": "+917483588380",  # Actual recipient
                "type": "whatsapp"
            }

        except Exception as e:
            return self._submission_error(e)

    def _submit(self, recipient, body, status_callback, content_sid=None, variables=None):
        options = {"status_callback": status_callback} if status_callback else {}
        if content_sid:
            options.update(content_sid=content_sid, content_variables=json.dumps(variables))
        else:
            options["body"] = body
        return self.client.messages.create(from_=self.whatsapp_number, to=recipient, **options)

    @staticmethod
    def _submission_error(error):
        http_status = getattr(error, "status", None)
        rejected = isinstance(http_status, int) and 400 <= http_status < 500 and http_status != 408
        return {
            "success": False,
            "status": "failed" if rejected else "unknown",
            "error_code": getattr(error, "code", None),
            "error": "Twilio rejected the message." if rejected else "Twilio submission outcome could not be confirmed.",
        }

    def send_custom_message(self, phone_number: str, message: str, status_callback: Optional[str] = None) -> dict:
        """
        Send a custom WhatsApp message

        Args:
            phone_number: Recipient's phone number (E.164 format)
            message: Message content

        Returns:
            dict: Response with success status and message SID or error
        """
        # If Twilio is not configured, return mock success
        if not self.is_configured:
            return {
                "success": False,
                "error": "Twilio not configured. WhatsApp not sent (development mode).",
                "to": phone_number,
                "mock": True
            }

        try:
            # Format: whatsapp:+1234567890
            to_number = f"whatsapp:{phone_number}" if not phone_number.startswith(
                "whatsapp:") else phone_number

            if self.whatsapp_number.strip().lower() == to_number.strip().lower():
                return {"success": False, "error": "The Twilio WhatsApp sender and recipient must be different."}

            msg = self._submit(to_number, message, status_callback)

            return {
                "success": True,
                "message_sid": msg.sid,
                "status": msg.status,
                "to": phone_number,
                "type": "whatsapp"
            }

        except Exception as e:
            return self._submission_error(e)

    def send_emergency_update(
        self,
        driver_phone: str,
        ambulance_id: str,
        update_type: str,
        details: str,
        status_callback: Optional[str] = None,
    ) -> dict:
        """
        Send emergency update to ambulance driver via WhatsApp

        Args:
            driver_phone: Driver's phone number
            ambulance_id: Ambulance identifier
            update_type: Type of update (e.g., "ROUTE_CHANGE", "PRIORITY_UPDATE")
            details: Update details

        Returns:
            dict: Response with success status
        """
        message = f"""🚨 *{update_type}* - {ambulance_id}

{details}

Please acknowledge and take necessary action."""

        return self.send_custom_message(driver_phone, message, status_callback)


# Singleton instance
whatsapp_service = WhatsAppService()
# Backward compatibility alias
sms_service = whatsapp_service
