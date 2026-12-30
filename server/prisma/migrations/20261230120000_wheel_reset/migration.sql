-- Hədiyyə çarxının yeni qaydaları (kafe açılmazdan əvvəl): test zamanı fırladılan bütün hədiyyələr silinir —
-- real statistikaya qarışmasın, hər kəs yenidən bir fırlatma hüququ alsın.
-- Bitmiş sifarişlərdə hədiyyənin o anki endirimi ("gift") tarixçə üçün qalır; davam edənlərdən hədiyyə çıxarılır.
UPDATE "VisitPerson" AS vp
SET "gift" = NULL
FROM "Visit" AS v
WHERE vp."visitId" = v."id" AND v."endedAt" IS NULL AND vp."spinId" IS NOT NULL;

UPDATE "VisitPerson" SET "spinId" = NULL WHERE "spinId" IS NOT NULL;

DELETE FROM "WheelSpin";
