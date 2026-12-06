CREATE TABLE ambulances (
    id text PRIMARY KEY,
    vehicle_number text NOT NULL UNIQUE,
    status text NOT NULL CHECK (status IN ('available', 'en_route', 'at_scene', 'maintenance', 'out_of_service')),
    profile jsonb NOT NULL,
    location jsonb NOT NULL
);

CREATE TABLE emergencies (
    id text PRIMARY KEY,
    report jsonb NOT NULL,
    status text NOT NULL CHECK (status IN ('new', 'awaiting_dispatch', 'en_route', 'at_scene', 'completed', 'cancelled')),
    created_at timestamptz NOT NULL DEFAULT now(),
    archived_at timestamptz
);

CREATE TABLE dispatches (
    id text PRIMARY KEY,
    request_id text NOT NULL UNIQUE,
    ambulance_id text NOT NULL REFERENCES ambulances(id),
    emergency_id text NOT NULL REFERENCES emergencies(id),
    assignment jsonb NOT NULL,
    started_at double precision NOT NULL,
    ended_at double precision
);

CREATE UNIQUE INDEX dispatch_active_ambulance ON dispatches (ambulance_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX dispatch_active_emergency ON dispatches (emergency_id) WHERE ended_at IS NULL;
CREATE INDEX dispatch_emergency_history ON dispatches (emergency_id, started_at DESC, id DESC);
CREATE INDEX dispatch_ambulance_history ON dispatches (ambulance_id, started_at DESC, id DESC);

CREATE TABLE dispatch_routes (
    dispatch_id text PRIMARY KEY REFERENCES dispatches(id),
    geometry jsonb NOT NULL,
    cumulative_distances jsonb NOT NULL
);

CREATE TABLE dispatch_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dispatch_id text NOT NULL REFERENCES dispatches(id),
    kind text NOT NULL,
    actor_id bigint,
    occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX dispatch_events_history ON dispatch_events (dispatch_id, id);

CREATE TABLE whatsapp_attempts (
    id uuid PRIMARY KEY,
    sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
    dispatch_id text NOT NULL REFERENCES dispatches(id),
    kind text NOT NULL DEFAULT 'assignment' CHECK (kind IN ('assignment', 'update')),
    payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    message_sid text UNIQUE,
    status text NOT NULL CHECK (status IN ('pending', 'submitting', 'unknown', 'accepted', 'scheduled', 'queued', 'sending', 'sent', 'delivered', 'read', 'failed', 'undelivered', 'canceled')),
    error_code text,
    error_message text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX whatsapp_attempts_history ON whatsapp_attempts (dispatch_id, sequence DESC);
CREATE INDEX whatsapp_pending ON whatsapp_attempts (sequence) WHERE status = 'pending';
