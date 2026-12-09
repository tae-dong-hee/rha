ALTER TABLE members ADD COLUMN instructor_color varchar(7)
    CHECK (instructor_color ~ '^#[0-9A-F]{6}$');

-- Shuffle existing instructors across the studio palette before repeating a color.
WITH palette AS (
    SELECT array_agg(color ORDER BY random()) AS colors
    FROM unnest(ARRAY['#729582','#788FA9','#BB906E','#A38AA6','#709598','#989668']) AS color
), instructors AS (
    SELECT id, row_number() OVER (ORDER BY random()) AS position
    FROM members WHERE role = 'INSTRUCTOR'
)
UPDATE members m SET instructor_color = colors[1 + ((position - 1) % 6)::integer]
FROM palette, instructors WHERE m.id = instructors.id;

CREATE FUNCTION assign_instructor_color() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    palette text[] := ARRAY['#729582','#788FA9','#BB906E','#A38AA6','#709598','#989668'];
BEGIN
    IF NEW.role = 'INSTRUCTOR' AND NEW.instructor_color IS NULL THEN
        NEW.instructor_color := palette[1 + floor(random() * cardinality(palette))::integer];
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER assign_instructor_color BEFORE INSERT OR UPDATE OF role ON members
FOR EACH ROW EXECUTE FUNCTION assign_instructor_color();
