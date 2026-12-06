from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from services.journeys import Latitude, Longitude


class Pickup(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    address: str = Field(min_length=1, max_length=500)
    latitude: Latitude | None = None
    longitude: Longitude | None = None

    @model_validator(mode="after")
    def check_coordinate_pair(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Supply both pickup coordinates or neither")
        return self


class EmergencyReport(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    type: str = Field(default="Medical Emergency", min_length=1, max_length=100)
    description: str = Field(min_length=1, max_length=4000)
    priority: Literal["low", "medium", "high", "critical"] = "high"
    location: Pickup
    patientName: str = Field(default="Unknown", max_length=200)
    patientAge: int | None = Field(default=None, ge=0, le=150)
    patientPhone: str | None = Field(default=None, max_length=60)
    victims: int = Field(default=1, ge=1, le=10000)
    specialRequirements: list[str] = Field(default_factory=list, max_length=50)
    additionalNotes: str | None = Field(default=None, max_length=4000)
    timeReported: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class ImportedReport(EmergencyReport):
    id: str = Field(min_length=1, max_length=80)
    status: str = Field(default="awaiting_dispatch", max_length=60)
