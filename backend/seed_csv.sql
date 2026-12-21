-- Clean product, stock, and transaction data (preserve users, settings, accounts)
DELETE FROM sale_items;
DELETE FROM sales;
DELETE FROM purchase_items;
DELETE FROM purchases;
DELETE FROM account_transactions;
DELETE FROM stock_moves;
DELETE FROM variants;
DELETE FROM products;
DELETE FROM discount_groups;
DELETE FROM brands;
DELETE FROM sub_categories;
DELETE FROM main_categories;

-- Seed Main Category, Sub Categories, Brand, Discount Groups
INSERT INTO main_categories (id, name_en, name_bn) VALUES (1, 'Electronics', 'ইলেকট্রনিক্স');

INSERT INTO sub_categories (id, main_category_id, name_en) VALUES
  (1, 1, 'GLS Bulb'),
  (2, 1, 'LED Emergency'),
  (3, 1, 'Bizoy Series LED Bulb');

INSERT INTO brands (id, name_en) VALUES (1, 'Bright / SSG');

INSERT INTO discount_groups (id, name, percent) VALUES
  (1, 'GLS Bulb (25-100W)', 10.0),
  (2, 'LED Emergency', 20.0),
  (3, 'Bizoy Series LED Bulb', 14.5);

-- Seed 14 Products & Variants from CSV
INSERT INTO products (id, sub_category_id, brand_id, name_en, base_unit, discount_group_id) VALUES
  (1, 1, 1, '100W CLEAR B-22', 'Pcs', 1),
  (2, 1, 1, '60W CLEAR B-22', 'Pcs', 1),
  (3, 2, 1, 'AC LED 05W DL BULB B-22 SMART LUX EL', 'Pcs', 2),
  (4, 2, 1, 'AC LED 08W DL BULB B-22 SMART LUX EL', 'Pcs', 2),
  (5, 2, 1, 'EMERGENCY AC LED 12W DL BULB B-22', 'Pcs', 2),
  (6, 2, 1, 'EMERGENCY AC LED 18W DL BULB B-22', 'Pcs', 2),
  (7, 2, 1, 'EMERGENCY AC LED 23W DL BULB B-22', 'Pcs', 2),
  (8, 3, 1, 'BIZOY AC LED 5W DAYLIGHT BULB B22', 'Pcs', 3),
  (9, 3, 1, 'BIZOY AC LED 7W DAYLIGHT BULB B22', 'Pcs', 3),
  (10, 3, 1, 'BIZOY AC LED 9W DAYLIGHT BULB B22', 'Pcs', 3),
  (11, 3, 1, 'BIZOY AC LED 12W DAYLIGHT BULB B22', 'Pcs', 3),
  (12, 3, 1, 'BIZOY AC LED 15W DAYLIGHT BULB B22', 'Pcs', 3),
  (13, 3, 1, 'BIZOY AC LED 18W DAYLIGHT BULB B22', 'Pcs', 3),
  (14, 3, 1, 'BIZOY AC LED 20W DAYLIGHT BULB B22', 'Pcs', 3);

INSERT INTO variants (id, product_id, name_en, sku, unit, cost_wac, last_purchase_cost, sale_price, reorder_qty, stock_qty) VALUES
  (1, 1, 'Standard', 'GLS-100W', 'Pcs', 30.31, 30.31, 35.00, 5, 24),
  (2, 2, 'Standard', 'GLS-60W', 'Pcs', 27.71, 27.71, 32.00, 5, 12),
  (3, 3, '5W', 'EL-05W', 'Pcs', 423.41, 423.41, 550.00, 2, 6),
  (4, 4, '8W', 'EL-08W', 'Pcs', 477.30, 477.30, 620.00, 2, 6),
  (5, 5, '12W', 'EL-12W', 'Pcs', 569.68, 569.68, 740.00, 2, 6),
  (6, 6, '18W', 'EL-18W', 'Pcs', 677.46, 677.46, 880.00, 2, 3),
  (7, 7, '23W', 'EL-23W', 'Pcs', 823.72, 823.72, 1070.00, 2, 2),
  (8, 8, '5W', 'BZ-05W', 'Pcs', 86.39, 86.39, 105.00, 5, 12),
  (9, 9, '7W', 'BZ-07W', 'Pcs', 106.96, 106.96, 130.00, 5, 12),
  (10, 10, '9W', 'BZ-09W', 'Pcs', 131.64, 131.64, 160.00, 5, 12),
  (11, 11, '12W', 'BZ-12W', 'Pcs', 152.21, 152.21, 185.00, 5, 12),
  (12, 12, '15W', 'BZ-15W', 'Pcs', 164.55, 164.55, 200.00, 5, 12),
  (13, 13, '18W', 'BZ-18W', 'Pcs', 209.80, 209.80, 255.00, 5, 12),
  (14, 14, '20W', 'BZ-20W', 'Pcs', 238.60, 238.60, 290.00, 5, 12);

INSERT INTO stock_moves (variant_id, type, qty_delta, unit_cost, ref_type, note)
SELECT id, 'opening', stock_qty, cost_wac, 'csv_seed', 'SSG Order Challan 716363-26112114116682' FROM variants;
