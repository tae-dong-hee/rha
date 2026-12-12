-- Retain the original member ID for historical lessons, passes and settlements.
ALTER TABLE members
    ADD COLUMN deleted_at timestamptz,
    ALTER COLUMN email DROP NOT NULL,
    ADD CONSTRAINT ck_deleted_instructor_account CHECK (
        (deleted_at IS NULL AND email IS NOT NULL) OR
        (deleted_at IS NOT NULL AND role = 'INSTRUCTOR' AND status = 'RESIGNED'
            AND email IS NULL AND password_hash IS NULL)
    );
