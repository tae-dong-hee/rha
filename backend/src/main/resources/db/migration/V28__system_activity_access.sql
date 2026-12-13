-- Preserve existing administrators' read access on upgrade. New grants are explicit.
ALTER TABLE members ADD COLUMN system_activity_access boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT ck_system_activity_admin CHECK (NOT system_activity_access OR role = 'ADMIN');

UPDATE members SET system_activity_access = true WHERE role = 'ADMIN';
