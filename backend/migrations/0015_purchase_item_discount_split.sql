-- Preserve separate Basic %, Spec 1 %, and Spec 2 % on purchase_items for exact re-ordering and memo editing
ALTER TABLE purchase_items ADD COLUMN basic_pct REAL;
ALTER TABLE purchase_items ADD COLUMN spec1_pct REAL;
ALTER TABLE purchase_items ADD COLUMN spec2_pct REAL;
