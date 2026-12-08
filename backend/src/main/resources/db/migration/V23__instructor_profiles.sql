CREATE TABLE instructor_profiles (
    profile_key varchar(36) PRIMARY KEY,
    name varchar(50) NOT NULL,
    role_label varchar(30) NOT NULL,
    position integer NOT NULL CHECK (position > 0),
    revision uuid UNIQUE,
    photo_type varchar(10),
    photo bytea,
    thumbnail bytea,
    UNIQUE (position) DEFERRABLE INITIALLY DEFERRED,
    CHECK ((revision IS NULL AND photo_type IS NULL AND photo IS NULL AND thumbnail IS NULL)
        OR (revision IS NOT NULL AND photo_type IS NOT NULL AND photo_type IN ('jpg','png')
            AND photo IS NOT NULL AND thumbnail IS NOT NULL))
);

-- These keys still resolve to the original mounted images until replaced.
INSERT INTO instructor_profiles(profile_key, name, role_label, position) VALUES
('01', '최명규', '대표', 1), ('02', '김해지', '강사', 2),
('03', '김유나', '강사', 3), ('04', '김남희', '강사', 4);
