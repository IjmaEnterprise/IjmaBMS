-- Full Database Clean & Seed from CSV
PRAGMA foreign_keys = OFF;
DELETE FROM sale_items;
DELETE FROM sales;
DELETE FROM stock_batches;
DELETE FROM stock_moves;
DELETE FROM purchase_items;
DELETE FROM purchases;
DELETE FROM account_transactions;
DELETE FROM variants;
DELETE FROM products;
DELETE FROM discount_groups;
DELETE FROM brands;
DELETE FROM sub_categories;
DELETE FROM main_categories;
DELETE FROM suppliers;

INSERT OR IGNORE INTO accounts (id, name, type, opening_balance) VALUES (1, 'Cash in Hand', 'cash', 0);
INSERT OR IGNORE INTO accounts (id, name, type, opening_balance) VALUES (2, 'Bank Account', 'bank', 0);
INSERT OR IGNORE INTO accounts (id, name, type, opening_balance) VALUES (3, 'bKash', 'mfs', 0);
INSERT OR IGNORE INTO accounts (id, name, type, opening_balance) VALUES (4, 'Nagad', 'mfs', 0);
INSERT OR IGNORE INTO accounts (id, name, type, opening_balance) VALUES (5, 'Loan / From Friends', 'cash', 0);

INSERT INTO suppliers (id, name, shop, phone, address, opening_due, current_due) VALUES
  (1, 'SSG (Power)', 'M/S Bhai Bhai Electric-Power', '01716328859', 'Sherpur-A', 0, 0),
  (2, 'SSG (Bright)', 'Jamil Traders-Bright', '01818116060', 'Sherpur-L', 0, 35635.04),
  (3, 'SQ Electric', 'SQ Electric', '', '', 0, 21318.70),
  (4, 'SQ Cables', 'SQ Wire & Cables Co. Ltd', '', 'Tinani Bazar, Sherpur', 0, 0);

INSERT INTO main_categories (id, name_en, name_bn) VALUES (1, 'Electrical & Lighting', 'ইলেকট্রিক্যাল ও লাইটিং');
INSERT INTO brands (id, name_en) VALUES (1, 'SSG'), (2, 'SQ');

INSERT INTO discount_groups (id, name, percent, spec1_pct, spec2_pct) VALUES
  (1, 'No Discount', 0, 0, 0),
  (2, 'GLS Bulb (25-100W)', 10, 0, 0),
  (3, 'LED Emergency', 20, 0, 0),
  (4, 'Bizoy Series LED Bulb', 14.5, 0, 0),
  (5, 'PC Others / Holder / Plugs', 10, 0, 0),
  (6, 'PSS Velvet / Kaffe / PC', 13, 0, 0),
  (7, 'TAPE', 11, 0, 0),
  (8, 'GSS Series (Lotus / Marble / Kito)', 10, 0, 0),
  (9, 'Super Star MCB', 11, 0, 0),
  (10, 'Distribution / Switch Box', 10, 0, 0),
  (11, 'Supreme Extension Socket', 10, 0, 0),
  (12, 'LED Bracket (Tube)', 20, 0, 0),
  (13, 'LED Ledlux Eye Safe Bulb', 10, 0, 0),
  (14, 'Decorative Down Panel', 8, 0, 0),
  (15, 'Super Star Mega Lux Max', 8, 0, 0),
  (16, 'SQ Cables', 10, 8, 0);

INSERT INTO sub_categories (id, main_category_id, name_en) VALUES
  (1, 1, 'Lights'),
  (2, 1, 'Switch & Socket'),
  (3, 1, 'PC Others'),
  (4, 1, 'PC'),
  (5, 1, 'TAPE'),
  (6, 1, 'GSS Lotus'),
  (7, 1, 'Electrical Tester'),
  (8, 1, 'Super Star MCB'),
  (9, 1, 'Piano Switch Box'),
  (10, 1, 'Gang Surface Switch Box'),
  (11, 1, 'Distribution Box'),
  (12, 1, 'Holder Accessories'),
  (13, 1, 'Plugs & Sockets Accessories'),
  (14, 1, 'Ceiling Accessories'),
  (15, 1, 'Supreme Extension Socket'),
  (16, 1, 'GLS Bulb'),
  (17, 1, 'LED Emergency'),
  (18, 1, 'Bizoy Series LED Bulb'),
  (19, 1, 'GSS Marble'),
  (20, 1, 'GSS Kito'),
  (21, 1, 'LED Flood Light'),
  (22, 1, 'LED Bracket (Tube)'),
  (23, 1, 'LED Ledlux Eye Safe Bulb'),
  (24, 1, 'Torch Light'),
  (25, 1, 'Decorative Down Panel'),
  (26, 1, 'Super Star Mega Lux Max'),
  (27, 1, 'Cable'),
  (28, 1, 'Flexible Cable');

INSERT INTO products (id, sub_category_id, brand_id, name_en, base_unit, discount_group_id) VALUES
  (1, 1, 2, '8W AC/DC', 'Pcs', 1),
  (2, 1, 2, '10W AC/DC', 'Pcs', 1),
  (3, 1, 2, '12W AC/DC', 'Pcs', 1),
  (4, 1, 2, '15W AC/DC', 'Pcs', 1),
  (5, 1, 2, '18W AC/DC', 'Pcs', 1),
  (6, 1, 2, '5W LED Bulb', 'Pcs', 1),
  (7, 1, 2, '7W LED Bulb', 'Pcs', 1),
  (8, 1, 2, '9W LED Bulb', 'Pcs', 1),
  (9, 1, 2, '12W LED Bulb', 'Pcs', 1),
  (10, 1, 2, '15W LED Bulb', 'Pcs', 1),
  (11, 1, 2, '18W LED Bulb', 'Pcs', 1),
  (12, 1, 2, '20W LED Bulb', 'Pcs', 1),
  (13, 1, 2, '30W LED Bulb', 'Pcs', 1),
  (14, 1, 2, '40W LED Bulb', 'Pcs', 1),
  (15, 1, 2, '40W Tube Light', 'Pcs', 1),
  (16, 2, 2, '9W Colour LED', 'Pcs', 1),
  (17, 2, 2, 'Deem Light', 'Pcs', 1),
  (18, 2, 2, '6W Panel Light', 'Pcs', 1),
  (19, 2, 2, '12W Panel Light', 'Pcs', 1),
  (20, 2, 2, '15W Capsul Light', 'Pcs', 1),
  (21, 2, 2, '8 Pin Socket', 'Pcs', 1),
  (22, 2, 2, 'Botten Holder', 'Pcs', 1),
  (23, 2, 2, 'Pendent Holder', 'Pcs', 1),
  (24, 2, 2, '2 Pin Socket', 'Pcs', 1),
  (25, 2, 2, 'SP Breaker 6/10/16/20/25/32A', 'Pcs', 1),
  (26, 2, 2, 'DP Breaker 16/20/32A', 'Pcs', 1),
  (27, 2, 2, 'DP Breaker 40/63A', 'Pcs', 1),
  (28, 3, 1, 'BED SWITCH 1WAY', 'Pcs', 5),
  (29, 4, 1, 'PREMIUM FUSE', 'Pcs', 6),
  (30, 4, 1, 'PREMIUM INDICATOR', 'Pcs', 6),
  (31, 4, 1, 'PREMIUM 1WAY SWITCH', 'Pcs', 6),
  (32, 4, 1, 'PREMIUM 2PIN SOCKET (NEW)', 'Pcs', 6),
  (33, 5, 1, 'SUPER STAR PVC TAPE 8Y BLACK (0.15MM)', 'Pcs', 7),
  (34, 5, 1, 'SUPER STAR PVC TAPE 8Y RED (0.15MM)', 'Pcs', 7),
  (35, 5, 1, 'SUPER STAR PVC TAPE 10Y YELLOW (0.15MM)', 'Pcs', 7),
  (36, 5, 1, 'SUPER STAR PVC TAPE 10Y WHITE (0.15MM)', 'Pcs', 7),
  (37, 6, 1, 'ALL ROUNDER COMBINED SOCKET', 'Pcs', 8),
  (38, 7, 1, 'Super Star Electrical Tester (T-02) 145mm', 'Pcs', 1),
  (39, 8, 1, 'SUPER STAR - SP MCB 10A 03KA', 'Pcs', 9),
  (40, 8, 1, 'SUPER STAR - SP MCB 16A 03KA', 'Pcs', 9),
  (41, 8, 1, 'SUPER STAR - SP MCB 06A 03KA', 'Pcs', 9),
  (42, 8, 1, 'SUPER STAR - DP MCB 32A 03KA', 'Pcs', 9),
  (43, 8, 1, 'SUPER STAR - DP MCB 10A 03KA', 'Pcs', 9),
  (44, 8, 1, 'SUPER STAR - DP MCB 16A 03KA', 'Pcs', 9),
  (45, 8, 1, 'SUPER STAR - DP MCB 20A 03KA', 'Pcs', 9),
  (46, 9, 1, 'PIANO SWITCH BOX - 1 HOLE', 'Pcs', 10),
  (47, 9, 1, 'PIANO SWITCH BOX - 2 HOLE', 'Pcs', 10),
  (48, 9, 1, 'PIANO SWITCH BOX - 3 HOLE', 'Pcs', 10),
  (49, 9, 1, 'PIANO SWITCH BOX - 4 HOLE', 'Pcs', 10),
  (50, 9, 1, 'PIANO SWITCH BOARD - 6 X 8 (B&W)', 'Pcs', 10),
  (51, 10, 1, '1 GANG SURFACE SWITCH BOX', 'Pcs', 10),
  (52, 11, 1, 'ELECTRICAL DISTRIBUTION BOX - 1 WAY', 'Pcs', 10),
  (53, 11, 1, 'ELECTRICAL DISTRIBUTION BOX - 2 WAY', 'Pcs', 10),
  (54, 11, 1, 'ELECTRICAL DISTRIBUTION BOX - 2 & 3 WAY', 'Pcs', 10),
  (55, 12, 1, 'ULTRA HEXAGON HOLDER-B22', 'Pcs', 5),
  (56, 12, 1, 'SS PENDENT HOLDER B22', 'Pcs', 5),
  (57, 12, 1, 'ROUND BATTEN HOLDER B22 B&W-NEW', 'Pcs', 5),
  (58, 12, 1, 'ROUND DECORATIVE COMBINED HOLDER-GOLDEN', 'Pcs', 5),
  (59, 13, 1, '2 PIN PLUG', 'Pcs', 5),
  (60, 13, 1, 'ROUND 2PIN SOCKET', 'Pcs', 5),
  (61, 13, 1, '3 PIN FLAT PLUG', 'Pcs', 5),
  (62, 13, 1, 'MULTI SOCKT TA 2PIN', 'Pcs', 5),
  (63, 13, 1, '3 PIN PLUG (SMALL)', 'Pcs', 5),
  (64, 14, 1, 'HEXAGON CEILING ROSE (CR-03)', 'Pcs', 5),
  (65, 14, 1, 'ROUND DECORATIVE CEILING ROSE-GOLDEN', 'Pcs', 5),
  (66, 15, 1, '2PIN 3S SUPREME EXTENSION SOCKET (15)', 'Pcs', 11),
  (67, 15, 1, '2PIN 4S SUPREME EXTENSION SOCKET (15)', 'Pcs', 11),
  (68, 15, 1, '2PIN 5S SUPREME EXTENSION SOCKET (15)', 'Pcs', 11),
  (69, 16, 1, '100W CLEAR B-22', 'Pcs', 2),
  (70, 16, 1, '60W CLEAR B-22', 'Pcs', 2),
  (71, 17, 1, 'AC LED 05W DL BULB B-22 SMART LUX EL', 'Pcs', 3),
  (72, 17, 1, 'AC LED 08W DL BULB B-22 SMART LUX EL', 'Pcs', 3),
  (73, 17, 1, 'EMERGENCY AC LED 12W DL BULB B-22', 'Pcs', 3),
  (74, 17, 1, 'EMERGENCY AC LED 18W DL BULB B-22', 'Pcs', 3),
  (75, 17, 1, 'EMERGENCY AC LED 23W DL BULB B-22', 'Pcs', 3),
  (76, 18, 1, 'BIZOY AC LED 5W DAYLIGHT BULB B22', 'Pcs', 4),
  (77, 18, 1, 'BIZOY AC LED 7W DAYLIGHT BULB B22', 'Pcs', 4),
  (78, 18, 1, 'BIZOY AC LED 9W DAYLIGHT BULB B22', 'Pcs', 4),
  (79, 18, 1, 'BIZOY AC LED 12W DAYLIGHT BULB B22', 'Pcs', 4),
  (80, 18, 1, 'BIZOY AC LED 15W DAYLIGHT BULB B22', 'Pcs', 4),
  (81, 18, 1, 'BIZOY AC LED 18W DAYLIGHT BULB B22', 'Pcs', 4),
  (82, 18, 1, 'BIZOY AC LED 20W DAYLIGHT BULB B22', 'Pcs', 4),
  (83, 19, 1, 'MARBLE TWO GANG ONE WAY SWITCH', 'Pcs', 8),
  (84, 19, 1, 'MARBLE FOUR GANG ONE WAY SWITCH', 'Pcs', 8),
  (85, 19, 1, 'MARBLE DP SWITCH WITH NEON', 'Pcs', 8),
  (86, 19, 1, 'MARBLE FAN REGULATOR WITH SWITCH', 'Pcs', 8),
  (87, 19, 1, 'MARBLE 2 & 3 PIN MULISOCKET', 'Pcs', 8),
  (88, 20, 1, 'KITO TWO GANG ONE WAY SWITCH', 'Pcs', 8),
  (89, 20, 1, 'KITO FOUR GANG ONE WAY SWITCH', 'Pcs', 8),
  (90, 20, 1, 'KITO FAN REGULATOR WITH SWITCH', 'Pcs', 8),
  (91, 20, 1, 'KITO 2&3-PIN MULTI SOCKET WITH SWITCH', 'Pcs', 8),
  (92, 21, 1, 'LED FLOOD LIGHT DL 30W', 'Pcs', 1),
  (93, 21, 1, 'LED FLOOD LIGHT DL 50W', 'Pcs', 1),
  (94, 21, 1, 'LED FLOOD LIGHT DL 100W', 'Pcs', 1),
  (95, 22, 1, 'AC LED BRACKET TYPE TUBE 40W DL 4F', 'Pcs', 12),
  (96, 22, 1, 'AC LED BRACKET TYPE TUBE 65W DL 4F', 'Pcs', 12),
  (97, 23, 1, 'EYE SAFE LED BULB 05W DAYLIGHT B-22', 'Pcs', 13),
  (98, 23, 1, 'EYE SAFE LED BULB 07W DAYLIGHT B-22', 'Pcs', 13),
  (99, 23, 1, 'EYE SAFE LED BULB 09W DAYLIGHT B-22', 'Pcs', 13),
  (100, 23, 1, 'EYE SAFE LED BULB 12W DAYLIGHT B-22', 'Pcs', 13),
  (101, 23, 1, 'EYE SAFE LED BULB 15W DAYLIGHT B-22', 'Pcs', 13),
  (102, 23, 1, 'EYE SAFE LED BULB 18W DAYLIGHT B-22', 'Pcs', 13),
  (103, 24, 1, 'MINI TORCH LIGHT', 'Pcs', 1),
  (104, 25, 1, 'LED DOWN PANEL DL ROUND 7W - GOLDEN', 'Pcs', 14),
  (105, 25, 1, 'LED DOWN PANEL WARM ROUND 7W - GOLDEN', 'Pcs', 14),
  (106, 25, 1, 'LED DOWN PANEL RED ROUND 7W - GOLDEN', 'Pcs', 14),
  (107, 25, 1, 'LED DOWN PANEL GREEN ROUND 7W - GOLDEN', 'Pcs', 14),
  (108, 25, 1, 'LED DOWN PANEL BLUE ROUND 7W - GOLDEN', 'Pcs', 14),
  (109, 26, 1, 'Super Star Mega Lux Max 30W B22', 'Pcs', 15),
  (110, 26, 1, 'Super Star Mega Lux Max 40W B22', 'Pcs', 15),
  (111, 26, 1, 'Super Star Mega Lux Max 50W B22', 'Pcs', 15),
  (112, 27, 2, '1.0 RM (cable)', 'Coil', 16),
  (113, 27, 2, '1.3 RM (cable)', 'Coil', 16),
  (114, 27, 2, '2.0 RM (cable)', 'Coil', 16),
  (115, 27, 2, '14/76 FT', 'Coil', 16),
  (116, 27, 2, '8/76 FT', 'Coil', 16),
  (117, 28, 2, 'Flexible 12/76 FT', 'Yard', 16),
  (118, 28, 2, 'Flexible 14/76 FT', 'Yard', 16);

INSERT INTO variants (id, product_id, name_en, sku, unit, cost_wac, last_purchase_cost, sale_price, reorder_qty, stock_qty) VALUES
  (1, 1, 'Standard', 'SQ-8W-ACDC', 'Pcs', 480, 480, 480, 2, 0),
  (2, 2, 'Standard', 'SQ-10W-ACDC', 'Pcs', 493.5, 493.5, 493.5, 2, 0),
  (3, 3, 'Standard', 'SQ-12W-ACDC', 'Pcs', 546, 546, 546, 2, 0),
  (4, 4, 'Standard', 'SQ-15W-ACDC', 'Pcs', 650, 650, 650, 2, 0),
  (5, 5, 'Standard', 'SQ-18W-ACDC', 'Pcs', 720, 720, 720, 2, 0),
  (6, 6, 'Standard', 'SQ-5W-LED', 'Pcs', 94.5, 94.5, 94.5, 2, 0),
  (7, 7, 'Standard', 'SQ-7W-LED', 'Pcs', 96.6, 96.6, 96.6, 2, 0),
  (8, 8, 'Standard', 'SQ-9W-LED', 'Pcs', 135.5, 135.5, 135.5, 2, 0),
  (9, 9, 'Standard', 'SQ-12W-LED', 'Pcs', 139.6, 139.6, 139.6, 2, 0),
  (10, 10, 'Standard', 'SQ-15W-LED', 'Pcs', 186.9, 186.9, 186.9, 2, 0),
  (11, 11, 'Standard', 'SQ-18W-LED', 'Pcs', 198.5, 198.5, 198.5, 2, 0),
  (12, 12, 'Standard', 'SQ-20W-LED', 'Pcs', 248, 248, 248, 2, 0),
  (13, 13, 'Standard', 'SQ-30W-LED', 'Pcs', 310, 310, 310, 2, 0),
  (14, 14, 'Standard', 'SQ-40W-LED', 'Pcs', 420, 420, 420, 2, 0),
  (15, 15, 'Standard', 'SQ-40W-TUBE', 'Pcs', 567, 567, 567, 2, 0),
  (16, 16, 'Standard', 'SQ-9W-CLR', 'Pcs', 160, 160, 160, 2, 0),
  (17, 17, 'Standard', 'SQ-DEEM', 'Pcs', 46.2, 46.2, 46.2, 2, 0),
  (18, 18, 'Standard', 'SQ-6W-PNL', 'Pcs', 268.5, 268.5, 268.5, 2, 0),
  (19, 19, 'Standard', 'SQ-12W-PNL', 'Pcs', 469, 469, 469, 2, 0),
  (20, 20, 'Standard', 'SQ-15W-CAP', 'Pcs', 422.6, 422.6, 422.6, 2, 0),
  (21, 21, 'Standard', 'SQ-8PIN-SKT', 'Pcs', 190, 190, 190, 2, 0),
  (22, 22, 'Standard', 'SQ-BOTT-HLD', 'Pcs', 43, 43, 43, 2, 0),
  (23, 23, 'Standard', 'SQ-PEND-HLD', 'Pcs', 42, 42, 42, 2, 0),
  (24, 24, 'Standard', 'SQ-2PIN-SKT', 'Pcs', 45.7, 45.7, 45.7, 2, 0),
  (25, 25, 'Standard', 'SQ-SP-BRK', 'Pcs', 160.8, 160.8, 160.8, 2, 0),
  (26, 26, 'Standard', 'SQ-DP-BRK-32', 'Pcs', 321.6, 321.6, 321.6, 2, 0),
  (27, 27, 'Standard', 'SQ-DP-BRK-63', 'Pcs', 345.4, 345.4, 345.4, 2, 0),
  (28, 28, 'Standard', 'SSG-BEDSW-1W', 'Pcs', 31.43, 31.43, 36, 2, 0),
  (29, 29, 'Standard', 'SSG-PC-FUSE', 'Pcs', 31.23, 31.23, 37, 2, 0),
  (30, 30, 'Standard', 'SSG-PC-IND', 'Pcs', 27.85, 27.85, 33, 2, 0),
  (31, 31, 'Standard', 'SSG-PC-SW1W', 'Pcs', 26.16, 26.16, 31, 2, 0),
  (32, 32, 'Standard', 'SSG-PC-SKT2P', 'Pcs', 29.12, 29.12, 34.5, 2, 0),
  (33, 33, 'Standard', 'SSG-TAPE-8Y-BLK', 'Pcs', 16.4, 16.4, 19, 2, 0),
  (34, 34, 'Standard', 'SSG-TAPE-8Y-RED', 'Pcs', 16.4, 16.4, 19, 2, 0),
  (35, 35, 'Standard', 'SSG-TAPE-10Y-YEL', 'Pcs', 18.13, 18.13, 21, 2, 0),
  (36, 36, 'Standard', 'SSG-TAPE-10Y-WHT', 'Pcs', 18.13, 18.13, 21, 2, 0),
  (37, 37, 'Standard', 'SSG-LOTUS-ARCS', 'Pcs', 271.51, 271.51, 311, 2, 0),
  (38, 38, 'Standard', 'SSG-TESTER-T02', 'Pcs', 49.47, 49.47, 51, 2, 0),
  (39, 39, 'Standard', 'SSG-MCB-SP-10A', 'Pcs', 156.7, 156.7, 181.5, 2, 0),
  (40, 40, 'Standard', 'SSG-MCB-SP-16A', 'Pcs', 156.7, 156.7, 181.5, 2, 0),
  (41, 41, 'Standard', 'SSG-MCB-SP-6A', 'Pcs', 156.7, 156.7, 181.5, 2, 0),
  (42, 42, 'Standard', 'SSG-MCB-DP-32A', 'Pcs', 323.32, 323.32, 374.5, 2, 0),
  (43, 43, 'Standard', 'SSG-MCB-DP-10A', 'Pcs', 303.46, 303.46, 351.5, 2, 0),
  (44, 44, 'Standard', 'SSG-MCB-DP-16A', 'Pcs', 303.46, 303.46, 351.5, 2, 0),
  (45, 45, 'Standard', 'SSG-MCB-DP-20A', 'Pcs', 303.46, 303.46, 351.5, 2, 0),
  (46, 46, 'Standard', 'SSG-PSB-1H', 'Pcs', 20.95, 20.95, 24, 2, 0),
  (47, 47, 'Standard', 'SSG-PSB-2H', 'Pcs', 27.06, 27.06, 31, 2, 0),
  (48, 48, 'Standard', 'SSG-PSB-3H', 'Pcs', 29.68, 29.68, 34, 2, 0),
  (49, 49, 'Standard', 'SSG-PSB-4H', 'Pcs', 35.36, 35.36, 40.5, 2, 0),
  (50, 50, 'Standard', 'SSG-PSBD-6X8', 'Pcs', 59.37, 59.37, 68, 2, 0),
  (51, 51, 'Standard', 'SSG-GSB-1G', 'Pcs', 20.95, 20.95, 24, 2, 0),
  (52, 52, 'Standard', 'SSG-DB-1W', 'Pcs', 41.91, 41.91, 48, 2, 0),
  (53, 53, 'Standard', 'SSG-DB-2W', 'Pcs', 49.76, 49.76, 57, 2, 0),
  (54, 54, 'Standard', 'SSG-DB-23W', 'Pcs', 56.75, 56.75, 65, 2, 0),
  (55, 55, 'Standard', 'SSG-HLD-HEX-B22', 'Pcs', 70.72, 70.72, 81, 2, 0),
  (56, 56, 'Standard', 'SSG-HLD-PEND-B22', 'Pcs', 30.99, 30.99, 35.5, 2, 0),
  (57, 57, 'Standard', 'SSG-HLD-BATT-B22', 'Pcs', 38.41, 38.41, 44, 2, 0),
  (58, 58, 'Standard', 'SSG-HLD-DECO-GLD', 'Pcs', 92.98, 92.98, 106.5, 2, 0),
  (59, 59, 'Standard', 'SSG-PLUG-2P', 'Pcs', 34.05, 34.05, 39, 2, 0),
  (60, 60, 'Standard', 'SSG-SKT-R2P', 'Pcs', 48.45, 48.45, 55.5, 2, 0),
  (61, 61, 'Standard', 'SSG-PLUG-3P-FLAT', 'Pcs', 94.72, 94.72, 108.5, 2, 0),
  (62, 62, 'Standard', 'SSG-SKT-MULTI-2P', 'Pcs', 45.4, 45.4, 52, 2, 0),
  (63, 63, 'Standard', 'SSG-PLUG-3P-SM', 'Pcs', 59.8, 59.8, 68.5, 2, 0),
  (64, 64, 'Standard', 'SSG-CR-HEX-03', 'Pcs', 73.77, 73.77, 84.5, 2, 0),
  (65, 65, 'Standard', 'SSG-CR-DECO-GLD', 'Pcs', 83.37, 83.37, 95.5, 2, 0),
  (66, 66, 'Standard', 'SSG-EXT-2P-3S', 'Pcs', 662.63, 662.63, 759, 2, 0),
  (67, 67, 'Standard', 'SSG-EXT-2P-4S', 'Pcs', 729.42, 729.42, 835.5, 2, 0),
  (68, 68, 'Standard', 'SSG-EXT-2P-5S', 'Pcs', 811.92, 811.92, 930, 2, 0),
  (69, 69, 'Standard', 'SSG-GLS-100W-B22', 'Pcs', 30.31, 30.31, 35, 2, 0),
  (70, 70, 'Standard', 'SSG-GLS-60W-B22', 'Pcs', 27.71, 27.71, 32, 2, 0),
  (71, 71, 'Standard', 'SSG-LED-EL-5W-B22', 'Pcs', 423.41, 423.41, 550, 2, 0),
  (72, 72, 'Standard', 'SSG-LED-EL-8W-B22', 'Pcs', 477.3, 477.3, 620, 2, 0),
  (73, 73, 'Standard', 'SSG-LED-EL-12W-B22', 'Pcs', 569.68, 569.68, 740, 2, 0),
  (74, 74, 'Standard', 'SSG-LED-EL-18W-B22', 'Pcs', 677.46, 677.46, 880, 2, 0),
  (75, 75, 'Standard', 'SSG-LED-EL-23W-B22', 'Pcs', 823.72, 823.72, 1070, 2, 0),
  (76, 76, 'Standard', 'SSG-LED-BZY-5W-B22', 'Pcs', 86.39, 86.39, 105, 2, 0),
  (77, 77, 'Standard', 'SSG-LED-BZY-7W-B22', 'Pcs', 106.96, 106.96, 130, 2, 0),
  (78, 78, 'Standard', 'SSG-LED-BZY-9W-B22', 'Pcs', 131.64, 131.64, 160, 2, 0),
  (79, 79, 'Standard', 'SSG-LED-BZY-12W-B22', 'Pcs', 152.21, 152.21, 185, 2, 0),
  (80, 80, 'Standard', 'SSG-LED-BZY-15W-B22', 'Pcs', 164.55, 164.55, 200, 2, 0),
  (81, 81, 'Standard', 'SSG-LED-BZY-18W-B22', 'Pcs', 209.8, 209.8, 255, 2, 0),
  (82, 82, 'Standard', 'SSG-LED-BZY-20W-B22', 'Pcs', 238.6, 238.6, 290, 2, 0),
  (83, 83, 'Standard', 'SSG-MARBLE-2G', 'Pcs', 262.33, 262.33, 300.5, 2, 0),
  (84, 84, 'Standard', 'SSG-MARBLE-4G', 'Pcs', 362.73, 362.73, 415.5, 2, 0),
  (85, 85, 'Standard', 'SSG-MARBLE-DP-NEON', 'Pcs', 500.66, 500.66, 573.5, 2, 0),
  (86, 86, 'Standard', 'SSG-MARBLE-FANREG', 'Pcs', 594.94, 594.94, 681.5, 2, 0),
  (87, 87, 'Standard', 'SSG-MARBLE-MSKT-23P', 'Pcs', 413.36, 413.36, 473.5, 2, 0),
  (88, 88, 'Standard', 'SSG-KITO-2G', 'Pcs', 211.26, 211.26, 242, 2, 0),
  (89, 89, 'Standard', 'SSG-KITO-4G', 'Pcs', 323.01, 323.01, 370, 2, 0),
  (90, 90, 'Standard', 'SSG-KITO-FANREG', 'Pcs', 523.8, 523.8, 600, 2, 0),
  (91, 91, 'Standard', 'SSG-KITO-MSKT-23P', 'Pcs', 402.45, 402.45, 461, 2, 0),
  (92, 92, 'Standard', 'SSG-FLOOD-DL-30W', 'Pcs', 1400, 1400, 1400, 2, 0),
  (93, 93, 'Standard', 'SSG-FLOOD-DL-50W', 'Pcs', 2000, 2000, 2000, 2, 0),
  (94, 94, 'Standard', 'SSG-FLOOD-DL-100W', 'Pcs', 3300, 3300, 3300, 2, 0),
  (95, 95, 'Standard', 'SSG-BRKT-TUBE-40W-4F', 'Pcs', 596, 596, 745, 2, 0),
  (96, 96, 'Standard', 'SSG-BRKT-TUBE-65W-4F', 'Pcs', 912, 912, 1140, 2, 0),
  (97, 97, 'Standard', 'SSG-LED-EYE-5W-B22', 'Pcs', 130.5, 130.5, 145, 2, 0),
  (98, 98, 'Standard', 'SSG-LED-EYE-7W-B22', 'Pcs', 157.5, 157.5, 175, 2, 0),
  (99, 99, 'Standard', 'SSG-LED-EYE-9W-B22', 'Pcs', 180, 180, 200, 2, 0),
  (100, 100, 'Standard', 'SSG-LED-EYE-12W-B22', 'Pcs', 207, 207, 230, 2, 0),
  (101, 101, 'Standard', 'SSG-LED-EYE-15W-B22', 'Pcs', 216, 216, 240, 2, 0),
  (102, 102, 'Standard', 'SSG-LED-EYE-18W-B22', 'Pcs', 270, 270, 300, 2, 0),
  (103, 103, 'Standard', 'SSG-TORCH-MINI', 'Pcs', 175, 175, 175, 2, 0),
  (104, 104, 'Standard', 'SSG-PANEL-7W-GLD-DL', 'Pcs', 225.4, 225.4, 245, 2, 0),
  (105, 105, 'Standard', 'SSG-PANEL-7W-GLD-WARM', 'Pcs', 225.4, 225.4, 245, 2, 0),
  (106, 106, 'Standard', 'SSG-PANEL-7W-GLD-RED', 'Pcs', 225.4, 225.4, 245, 2, 0),
  (107, 107, 'Standard', 'SSG-PANEL-7W-GLD-GREEN', 'Pcs', 225.4, 225.4, 245, 2, 0),
  (108, 108, 'Standard', 'SSG-PANEL-7W-GLD-BLUE', 'Pcs', 225.4, 225.4, 245, 2, 0),
  (109, 109, 'Standard', 'SSG-MEGALUX-30W-B22', 'Pcs', 386.4, 386.4, 420, 2, 0),
  (110, 110, 'Standard', 'SSG-MEGALUX-40W-B22', 'Pcs', 514.28, 514.28, 559, 2, 0),
  (111, 111, 'Standard', 'SSG-MEGALUX-50W-B22', 'Pcs', 655.04, 655.04, 712, 2, 0),
  (112, 112, 'Standard', 'SQ-CBL-1.0RM', 'Coil', 3167.6, 3167.6, 3825, 2, 0),
  (113, 113, 'Standard', 'SQ-CBL-1.3RM', 'Coil', 3994.9, 3994.9, 4824, 2, 0),
  (114, 114, 'Standard', 'SQ-CBL-2.0RM', 'Coil', 6056.12, 6056.12, 7313, 2, 0),
  (115, 115, 'Standard', 'SQ-CBL-14-76', 'Coil', 2071.98, 2071.98, 2502, 2, 0),
  (116, 116, 'Standard', 'SQ-CBL-8-76', 'Coil', 1494.78, 1494.78, 1805, 2, 0),
  (117, 117, 'Standard', 'SQ-FLX-12-76', 'Yard', 35.81, 35.81, 43.25, 2, 0),
  (118, 118, 'Standard', 'SQ-FLX-14-76', 'Yard', 44.98, 44.98, 54.32, 2, 0);

INSERT INTO purchases (id, memo_no, supplier_id, supplier_name, date, subtotal, group_discount_total, net_amount, extra_deduction_1_label, extra_deduction_1_amount, extra_deduction_2_label, extra_deduction_2_amount, final_payable, allocation_factor, paid_amount, due_amount, account_id) VALUES (1, '304343', 3, 'SQ Electric', '2026-11-25', 66318.7, 0, 66318.7, '', 0, '', 0, 66318.7, 1, 45000, 21318.7, 1);
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 1, 6, 480, 0, 0, 2880, 480, 2880, 480);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 480, last_purchase_cost = 480 WHERE id = 1;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (1, 1, 480, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (1, '2026-11-25', 'purchase', 6, 480, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 2, 10, 493.5, 0, 0, 4935, 493.5, 4935, 493.5);
UPDATE variants SET stock_qty = stock_qty + 10, cost_wac = 493.5, last_purchase_cost = 493.5 WHERE id = 2;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (2, 1, 493.5, 10, 10, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (2, '2026-11-25', 'purchase', 10, 493.5, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 3, 10, 546, 0, 0, 5460, 546, 5460, 546);
UPDATE variants SET stock_qty = stock_qty + 10, cost_wac = 546, last_purchase_cost = 546 WHERE id = 3;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (3, 1, 546, 10, 10, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (3, '2026-11-25', 'purchase', 10, 546, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 4, 10, 650, 0, 0, 6500, 650, 6500, 650);
UPDATE variants SET stock_qty = stock_qty + 10, cost_wac = 650, last_purchase_cost = 650 WHERE id = 4;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (4, 1, 650, 10, 10, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (4, '2026-11-25', 'purchase', 10, 650, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 5, 6, 720, 0, 0, 4320, 720, 4320, 720);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 720, last_purchase_cost = 720 WHERE id = 5;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (5, 1, 720, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (5, '2026-11-25', 'purchase', 6, 720, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 6, 24, 94.5, 0, 0, 2268, 94.5, 2268, 94.5);
UPDATE variants SET stock_qty = stock_qty + 24, cost_wac = 94.5, last_purchase_cost = 94.5 WHERE id = 6;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (6, 1, 94.5, 24, 24, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (6, '2026-11-25', 'purchase', 24, 94.5, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 7, 24, 96.6, 0, 0, 2318.4, 96.6, 2318.4, 96.6);
UPDATE variants SET stock_qty = stock_qty + 24, cost_wac = 96.6, last_purchase_cost = 96.6 WHERE id = 7;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (7, 1, 96.6, 24, 24, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (7, '2026-11-25', 'purchase', 24, 96.6, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 8, 12, 135.5, 0, 0, 1626, 135.5, 1626, 135.5);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 135.5, last_purchase_cost = 135.5 WHERE id = 8;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (8, 1, 135.5, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (8, '2026-11-25', 'purchase', 12, 135.5, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 9, 24, 139.6, 0, 0, 3350.4, 139.6, 3350.4, 139.6);
UPDATE variants SET stock_qty = stock_qty + 24, cost_wac = 139.6, last_purchase_cost = 139.6 WHERE id = 9;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (9, 1, 139.6, 24, 24, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (9, '2026-11-25', 'purchase', 24, 139.6, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 10, 12, 186.9, 0, 0, 2242.8, 186.9, 2242.8, 186.9);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 186.9, last_purchase_cost = 186.9 WHERE id = 10;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (10, 1, 186.9, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (10, '2026-11-25', 'purchase', 12, 186.9, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 11, 6, 198.5, 0, 0, 1191, 198.5, 1191, 198.5);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 198.5, last_purchase_cost = 198.5 WHERE id = 11;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (11, 1, 198.5, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (11, '2026-11-25', 'purchase', 6, 198.5, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 12, 6, 248, 0, 0, 1488, 248, 1488, 248);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 248, last_purchase_cost = 248 WHERE id = 12;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (12, 1, 248, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (12, '2026-11-25', 'purchase', 6, 248, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 13, 4, 310, 0, 0, 1240, 310, 1240, 310);
UPDATE variants SET stock_qty = stock_qty + 4, cost_wac = 310, last_purchase_cost = 310 WHERE id = 13;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (13, 1, 310, 4, 4, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (13, '2026-11-25', 'purchase', 4, 310, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 14, 2, 420, 0, 0, 840, 420, 840, 420);
UPDATE variants SET stock_qty = stock_qty + 2, cost_wac = 420, last_purchase_cost = 420 WHERE id = 14;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (14, 1, 420, 2, 2, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (14, '2026-11-25', 'purchase', 2, 420, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 15, 6, 567, 0, 0, 3402, 567, 3402, 567);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 567, last_purchase_cost = 567 WHERE id = 15;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (15, 1, 567, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (15, '2026-11-25', 'purchase', 6, 567, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 16, 10, 160, 0, 0, 1600, 160, 1600, 160);
UPDATE variants SET stock_qty = stock_qty + 10, cost_wac = 160, last_purchase_cost = 160 WHERE id = 16;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (16, 1, 160, 10, 10, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (16, '2026-11-25', 'purchase', 10, 160, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 17, 24, 46.2, 0, 0, 1108.8, 46.2, 1108.8, 46.2);
UPDATE variants SET stock_qty = stock_qty + 24, cost_wac = 46.2, last_purchase_cost = 46.2 WHERE id = 17;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (17, 1, 46.2, 24, 24, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (17, '2026-11-25', 'purchase', 24, 46.2, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 18, 6, 268.5, 0, 0, 1611, 268.5, 1611, 268.5);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 268.5, last_purchase_cost = 268.5 WHERE id = 18;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (18, 1, 268.5, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (18, '2026-11-25', 'purchase', 6, 268.5, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 19, 6, 469, 0, 0, 2814, 469, 2814, 469);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 469, last_purchase_cost = 469 WHERE id = 19;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (19, 1, 469, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (19, '2026-11-25', 'purchase', 6, 469, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 20, 3, 422.6, 0, 0, 1267.8, 422.6, 1267.8, 422.6);
UPDATE variants SET stock_qty = stock_qty + 3, cost_wac = 422.6, last_purchase_cost = 422.6 WHERE id = 20;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (20, 1, 422.6, 3, 3, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (20, '2026-11-25', 'purchase', 3, 422.6, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 21, 12, 190, 0, 0, 2280, 190, 2280, 190);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 190, last_purchase_cost = 190 WHERE id = 21;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (21, 1, 190, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (21, '2026-11-25', 'purchase', 12, 190, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 22, 24, 43, 0, 0, 1032, 43, 1032, 43);
UPDATE variants SET stock_qty = stock_qty + 24, cost_wac = 43, last_purchase_cost = 43 WHERE id = 22;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (22, 1, 43, 24, 24, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (22, '2026-11-25', 'purchase', 24, 43, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 23, 24, 42, 0, 0, 1008, 42, 1008, 42);
UPDATE variants SET stock_qty = stock_qty + 24, cost_wac = 42, last_purchase_cost = 42 WHERE id = 23;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (23, 1, 42, 24, 24, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (23, '2026-11-25', 'purchase', 24, 42, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 24, 12, 45.7, 0, 0, 548.4, 45.7, 548.4, 45.7);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 45.7, last_purchase_cost = 45.7 WHERE id = 24;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (24, 1, 45.7, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (24, '2026-11-25', 'purchase', 12, 45.7, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 25, 25, 160.8, 0, 0, 4020, 160.8, 4020, 160.8);
UPDATE variants SET stock_qty = stock_qty + 25, cost_wac = 160.8, last_purchase_cost = 160.8 WHERE id = 25;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (25, 1, 160.8, 25, 25, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (25, '2026-11-25', 'purchase', 25, 160.8, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 26, 9, 321.6, 0, 0, 2894.4, 321.6, 2894.4, 321.6);
UPDATE variants SET stock_qty = stock_qty + 9, cost_wac = 321.6, last_purchase_cost = 321.6 WHERE id = 26;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (26, 1, 321.6, 9, 9, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (26, '2026-11-25', 'purchase', 9, 321.6, 'purchase', 1, 'Purchase 304343');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (1, 27, 6, 345.4, 0, 0, 2072.4, 345.4, 2072.4, 345.4);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 345.4, last_purchase_cost = 345.4 WHERE id = 27;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (27, 1, 345.4, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (27, '2026-11-25', 'purchase', 6, 345.4, 'purchase', 1, 'Purchase 304343');

INSERT INTO purchases (id, memo_no, supplier_id, supplier_name, date, subtotal, group_discount_total, net_amount, extra_deduction_1_label, extra_deduction_1_amount, extra_deduction_2_label, extra_deduction_2_amount, final_payable, allocation_factor, paid_amount, due_amount, account_id) VALUES (2, '134696-26112514154000', 1, 'SSG (Power)', '2026-11-25', 34792, 3525.19, 31266.81, 'Extra Deduction', 936.8, '', 0, 30330.01, 0.970039, 30330.01, 0, 1);
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 28, 12, 36, 10, 43.2, 388.8, 31.43, 377.16, 36);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 31.43, last_purchase_cost = 31.43 WHERE id = 28;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (28, 2, 31.43, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (28, '2026-11-25', 'purchase', 12, 31.43, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 29, 12, 37, 13, 57.72, 386.28, 31.23, 374.76, 37);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 31.23, last_purchase_cost = 31.23 WHERE id = 29;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (29, 2, 31.23, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (29, '2026-11-25', 'purchase', 12, 31.23, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 30, 12, 33, 13, 51.48, 344.52, 27.85, 334.2, 33);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 27.85, last_purchase_cost = 27.85 WHERE id = 30;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (30, 2, 27.85, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (30, '2026-11-25', 'purchase', 12, 27.85, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 31, 24, 31, 13, 96.72, 647.28, 26.16, 627.84, 31);
UPDATE variants SET stock_qty = stock_qty + 24, cost_wac = 26.16, last_purchase_cost = 26.16 WHERE id = 31;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (31, 2, 26.16, 24, 24, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (31, '2026-11-25', 'purchase', 24, 26.16, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 32, 24, 34.5, 13, 107.64, 720.36, 29.12, 698.88, 34.5);
UPDATE variants SET stock_qty = stock_qty + 24, cost_wac = 29.12, last_purchase_cost = 29.12 WHERE id = 32;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (32, 2, 29.12, 24, 24, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (32, '2026-11-25', 'purchase', 24, 29.12, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 33, 12, 19, 11, 25.08, 202.92, 16.4, 196.8, 19);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 16.4, last_purchase_cost = 16.4 WHERE id = 33;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (33, 2, 16.4, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (33, '2026-11-25', 'purchase', 12, 16.4, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 34, 12, 19, 11, 25.08, 202.92, 16.4, 196.8, 19);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 16.4, last_purchase_cost = 16.4 WHERE id = 34;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (34, 2, 16.4, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (34, '2026-11-25', 'purchase', 12, 16.4, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 35, 12, 21, 11, 27.72, 224.28, 18.13, 217.56, 21);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 18.13, last_purchase_cost = 18.13 WHERE id = 35;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (35, 2, 18.13, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (35, '2026-11-25', 'purchase', 12, 18.13, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 36, 12, 21, 11, 27.72, 224.28, 18.13, 217.56, 21);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 18.13, last_purchase_cost = 18.13 WHERE id = 36;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (36, 2, 18.13, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (36, '2026-11-25', 'purchase', 12, 18.13, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 37, 10, 311, 10, 311, 2799, 271.51, 2715.1, 311);
UPDATE variants SET stock_qty = stock_qty + 10, cost_wac = 271.51, last_purchase_cost = 271.51 WHERE id = 37;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (37, 2, 271.51, 10, 10, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (37, '2026-11-25', 'purchase', 10, 271.51, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 38, 24, 51, 0, 0, 1224, 49.47, 1187.28, 51);
UPDATE variants SET stock_qty = stock_qty + 24, cost_wac = 49.47, last_purchase_cost = 49.47 WHERE id = 38;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (38, 2, 49.47, 24, 24, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (38, '2026-11-25', 'purchase', 24, 49.47, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 39, 12, 181.5, 11, 239.58, 1938.42, 156.7, 1880.4, 181.5);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 156.7, last_purchase_cost = 156.7 WHERE id = 39;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (39, 2, 156.7, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (39, '2026-11-25', 'purchase', 12, 156.7, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 40, 6, 181.5, 11, 119.79, 969.21, 156.7, 940.2, 181.5);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 156.7, last_purchase_cost = 156.7 WHERE id = 40;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (40, 2, 156.7, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (40, '2026-11-25', 'purchase', 6, 156.7, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 41, 6, 181.5, 11, 119.79, 969.21, 156.7, 940.2, 181.5);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 156.7, last_purchase_cost = 156.7 WHERE id = 41;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (41, 2, 156.7, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (41, '2026-11-25', 'purchase', 6, 156.7, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 42, 3, 374.5, 11, 123.58, 999.92, 323.32, 969.96, 374.5);
UPDATE variants SET stock_qty = stock_qty + 3, cost_wac = 323.32, last_purchase_cost = 323.32 WHERE id = 42;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (42, 2, 323.32, 3, 3, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (42, '2026-11-25', 'purchase', 3, 323.32, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 43, 3, 351.5, 11, 116, 938.5, 303.46, 910.38, 351.5);
UPDATE variants SET stock_qty = stock_qty + 3, cost_wac = 303.46, last_purchase_cost = 303.46 WHERE id = 43;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (43, 2, 303.46, 3, 3, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (43, '2026-11-25', 'purchase', 3, 303.46, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 44, 3, 351.5, 11, 116, 938.5, 303.46, 910.38, 351.5);
UPDATE variants SET stock_qty = stock_qty + 3, cost_wac = 303.46, last_purchase_cost = 303.46 WHERE id = 44;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (44, 2, 303.46, 3, 3, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (44, '2026-11-25', 'purchase', 3, 303.46, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 45, 3, 351.5, 11, 116, 938.5, 303.46, 910.38, 351.5);
UPDATE variants SET stock_qty = stock_qty + 3, cost_wac = 303.46, last_purchase_cost = 303.46 WHERE id = 45;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (45, 2, 303.46, 3, 3, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (45, '2026-11-25', 'purchase', 3, 303.46, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 46, 6, 24, 10, 14.4, 129.6, 20.95, 125.7, 24);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 20.95, last_purchase_cost = 20.95 WHERE id = 46;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (46, 2, 20.95, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (46, '2026-11-25', 'purchase', 6, 20.95, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 47, 12, 31, 10, 37.2, 334.8, 27.06, 324.72, 31);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 27.06, last_purchase_cost = 27.06 WHERE id = 47;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (47, 2, 27.06, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (47, '2026-11-25', 'purchase', 12, 27.06, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 48, 6, 34, 10, 20.4, 183.6, 29.68, 178.08, 34);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 29.68, last_purchase_cost = 29.68 WHERE id = 48;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (48, 2, 29.68, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (48, '2026-11-25', 'purchase', 6, 29.68, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 49, 6, 40.5, 10, 24.3, 218.7, 35.36, 212.16, 40.5);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 35.36, last_purchase_cost = 35.36 WHERE id = 49;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (49, 2, 35.36, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (49, '2026-11-25', 'purchase', 6, 35.36, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 50, 12, 68, 10, 81.6, 734.4, 59.37, 712.44, 68);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 59.37, last_purchase_cost = 59.37 WHERE id = 50;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (50, 2, 59.37, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (50, '2026-11-25', 'purchase', 12, 59.37, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 51, 12, 24, 10, 28.8, 259.2, 20.95, 251.4, 24);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 20.95, last_purchase_cost = 20.95 WHERE id = 51;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (51, 2, 20.95, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (51, '2026-11-25', 'purchase', 12, 20.95, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 52, 12, 48, 10, 57.6, 518.4, 41.91, 502.92, 48);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 41.91, last_purchase_cost = 41.91 WHERE id = 52;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (52, 2, 41.91, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (52, '2026-11-25', 'purchase', 12, 41.91, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 53, 12, 57, 10, 68.4, 615.6, 49.76, 597.12, 57);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 49.76, last_purchase_cost = 49.76 WHERE id = 53;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (53, 2, 49.76, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (53, '2026-11-25', 'purchase', 12, 49.76, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 54, 6, 65, 10, 39, 351, 56.75, 340.5, 65);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 56.75, last_purchase_cost = 56.75 WHERE id = 54;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (54, 2, 56.75, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (54, '2026-11-25', 'purchase', 6, 56.75, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 55, 12, 81, 10, 97.2, 874.8, 70.72, 848.64, 81);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 70.72, last_purchase_cost = 70.72 WHERE id = 55;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (55, 2, 70.72, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (55, '2026-11-25', 'purchase', 12, 70.72, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 56, 12, 35.5, 10, 42.6, 383.4, 30.99, 371.88, 35.5);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 30.99, last_purchase_cost = 30.99 WHERE id = 56;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (56, 2, 30.99, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (56, '2026-11-25', 'purchase', 12, 30.99, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 57, 12, 44, 10, 52.8, 475.2, 38.41, 460.92, 44);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 38.41, last_purchase_cost = 38.41 WHERE id = 57;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (57, 2, 38.41, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (57, '2026-11-25', 'purchase', 12, 38.41, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 58, 12, 106.5, 10, 127.8, 1150.2, 92.98, 1115.76, 106.5);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 92.98, last_purchase_cost = 92.98 WHERE id = 58;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (58, 2, 92.98, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (58, '2026-11-25', 'purchase', 12, 92.98, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 59, 12, 39, 10, 46.8, 421.2, 34.05, 408.6, 39);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 34.05, last_purchase_cost = 34.05 WHERE id = 59;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (59, 2, 34.05, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (59, '2026-11-25', 'purchase', 12, 34.05, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 60, 12, 55.5, 10, 66.6, 599.4, 48.45, 581.4, 55.5);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 48.45, last_purchase_cost = 48.45 WHERE id = 60;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (60, 2, 48.45, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (60, '2026-11-25', 'purchase', 12, 48.45, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 61, 12, 108.5, 10, 130.2, 1171.8, 94.72, 1136.64, 108.5);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 94.72, last_purchase_cost = 94.72 WHERE id = 61;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (61, 2, 94.72, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (61, '2026-11-25', 'purchase', 12, 94.72, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 62, 12, 52, 10, 62.4, 561.6, 45.4, 544.8, 52);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 45.4, last_purchase_cost = 45.4 WHERE id = 62;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (62, 2, 45.4, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (62, '2026-11-25', 'purchase', 12, 45.4, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 63, 12, 68.5, 10, 82.2, 739.8, 59.8, 717.6, 68.5);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 59.8, last_purchase_cost = 59.8 WHERE id = 63;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (63, 2, 59.8, 12, 12, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (63, '2026-11-25', 'purchase', 12, 59.8, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 64, 10, 84.5, 10, 84.5, 760.5, 73.77, 737.7, 84.5);
UPDATE variants SET stock_qty = stock_qty + 10, cost_wac = 73.77, last_purchase_cost = 73.77 WHERE id = 64;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (64, 2, 73.77, 10, 10, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (64, '2026-11-25', 'purchase', 10, 73.77, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 65, 6, 95.5, 10, 57.3, 515.7, 83.37, 500.22, 95.5);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 83.37, last_purchase_cost = 83.37 WHERE id = 65;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (65, 2, 83.37, 6, 6, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (65, '2026-11-25', 'purchase', 6, 83.37, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 66, 2, 759, 10, 151.8, 1366.2, 662.63, 1325.26, 759);
UPDATE variants SET stock_qty = stock_qty + 2, cost_wac = 662.63, last_purchase_cost = 662.63 WHERE id = 66;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (66, 2, 662.63, 2, 2, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (66, '2026-11-25', 'purchase', 2, 662.63, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 67, 4, 835.5, 10, 334.2, 3007.8, 729.42, 2917.68, 835.5);
UPDATE variants SET stock_qty = stock_qty + 4, cost_wac = 729.42, last_purchase_cost = 729.42 WHERE id = 67;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (67, 2, 729.42, 4, 4, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (67, '2026-11-25', 'purchase', 4, 729.42, 'purchase', 2, 'Purchase 134696-26112514154000');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (2, 68, 1, 930, 10, 93, 837, 811.92, 811.92, 930);
UPDATE variants SET stock_qty = stock_qty + 1, cost_wac = 811.92, last_purchase_cost = 811.92 WHERE id = 68;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (68, 2, 811.92, 1, 1, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (68, '2026-11-25', 'purchase', 1, 811.92, 'purchase', 2, 'Purchase 134696-26112514154000');

INSERT INTO purchases (id, memo_no, supplier_id, supplier_name, date, subtotal, group_discount_total, net_amount, extra_deduction_1_label, extra_deduction_1_amount, extra_deduction_2_label, extra_deduction_2_amount, final_payable, allocation_factor, paid_amount, due_amount, account_id) VALUES (3, '716363-26112114116682', 2, 'SSG (Bright)', '2026-11-26', 33364, 5675.9, 27688.1, 'GLS commission', 220, '3%', 824, 26644.1, 0.962294, 26644.1, 0, 1);
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 69, 24, 35, 10, 84, 756, 30.31, 727.44, 35);
UPDATE variants SET stock_qty = stock_qty + 24, cost_wac = 30.31, last_purchase_cost = 30.31 WHERE id = 69;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (69, 3, 30.31, 24, 24, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (69, '2026-11-26', 'purchase', 24, 30.31, 'purchase', 3, 'Purchase 716363-26112114116682');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 70, 12, 32, 10, 38.4, 345.6, 27.71, 332.52, 32);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 27.71, last_purchase_cost = 27.71 WHERE id = 70;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (70, 3, 27.71, 12, 12, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (70, '2026-11-26', 'purchase', 12, 27.71, 'purchase', 3, 'Purchase 716363-26112114116682');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 71, 6, 550, 20, 660, 2640, 423.41, 2540.46, 550);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 423.41, last_purchase_cost = 423.41 WHERE id = 71;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (71, 3, 423.41, 6, 6, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (71, '2026-11-26', 'purchase', 6, 423.41, 'purchase', 3, 'Purchase 716363-26112114116682');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 72, 6, 620, 20, 744, 2976, 477.3, 2863.8, 620);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 477.3, last_purchase_cost = 477.3 WHERE id = 72;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (72, 3, 477.3, 6, 6, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (72, '2026-11-26', 'purchase', 6, 477.3, 'purchase', 3, 'Purchase 716363-26112114116682');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 73, 6, 740, 20, 888, 3552, 569.68, 3418.08, 740);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 569.68, last_purchase_cost = 569.68 WHERE id = 73;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (73, 3, 569.68, 6, 6, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (73, '2026-11-26', 'purchase', 6, 569.68, 'purchase', 3, 'Purchase 716363-26112114116682');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 74, 3, 880, 20, 528, 2112, 677.46, 2032.38, 880);
UPDATE variants SET stock_qty = stock_qty + 3, cost_wac = 677.46, last_purchase_cost = 677.46 WHERE id = 74;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (74, 3, 677.46, 3, 3, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (74, '2026-11-26', 'purchase', 3, 677.46, 'purchase', 3, 'Purchase 716363-26112114116682');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 75, 2, 1070, 20, 428, 1712, 823.72, 1647.44, 1070);
UPDATE variants SET stock_qty = stock_qty + 2, cost_wac = 823.72, last_purchase_cost = 823.72 WHERE id = 75;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (75, 3, 823.72, 2, 2, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (75, '2026-11-26', 'purchase', 2, 823.72, 'purchase', 3, 'Purchase 716363-26112114116682');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 76, 12, 105, 14.5, 182.7, 1077.3, 86.39, 1036.68, 105);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 86.39, last_purchase_cost = 86.39 WHERE id = 76;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (76, 3, 86.39, 12, 12, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (76, '2026-11-26', 'purchase', 12, 86.39, 'purchase', 3, 'Purchase 716363-26112114116682');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 77, 12, 130, 14.5, 226.2, 1333.8, 106.96, 1283.52, 130);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 106.96, last_purchase_cost = 106.96 WHERE id = 77;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (77, 3, 106.96, 12, 12, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (77, '2026-11-26', 'purchase', 12, 106.96, 'purchase', 3, 'Purchase 716363-26112114116682');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 78, 12, 160, 14.5, 278.4, 1641.6, 131.64, 1579.68, 160);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 131.64, last_purchase_cost = 131.64 WHERE id = 78;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (78, 3, 131.64, 12, 12, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (78, '2026-11-26', 'purchase', 12, 131.64, 'purchase', 3, 'Purchase 716363-26112114116682');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 79, 12, 185, 14.5, 321.9, 1898.1, 152.21, 1826.52, 185);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 152.21, last_purchase_cost = 152.21 WHERE id = 79;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (79, 3, 152.21, 12, 12, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (79, '2026-11-26', 'purchase', 12, 152.21, 'purchase', 3, 'Purchase 716363-26112114116682');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 80, 12, 200, 14.5, 348, 2052, 164.55, 1974.6, 200);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 164.55, last_purchase_cost = 164.55 WHERE id = 80;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (80, 3, 164.55, 12, 12, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (80, '2026-11-26', 'purchase', 12, 164.55, 'purchase', 3, 'Purchase 716363-26112114116682');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 81, 12, 255, 14.5, 443.7, 2616.3, 209.8, 2517.6, 255);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 209.8, last_purchase_cost = 209.8 WHERE id = 81;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (81, 3, 209.8, 12, 12, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (81, '2026-11-26', 'purchase', 12, 209.8, 'purchase', 3, 'Purchase 716363-26112114116682');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (3, 82, 12, 290, 14.5, 504.6, 2975.4, 238.6, 2863.2, 290);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 238.6, last_purchase_cost = 238.6 WHERE id = 82;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (82, 3, 238.6, 12, 12, '2026-11-26');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (82, '2026-11-26', 'purchase', 12, 238.6, 'purchase', 3, 'Purchase 716363-26112114116682');

INSERT INTO purchases (id, memo_no, supplier_id, supplier_name, date, subtotal, group_discount_total, net_amount, extra_deduction_1_label, extra_deduction_1_amount, extra_deduction_2_label, extra_deduction_2_amount, final_payable, allocation_factor, paid_amount, due_amount, account_id) VALUES (4, '134696-26120514223761', 1, 'SSG (Power)', '2026-12-05', 20587.5, 2058.75, 18528.75, '3%', 556, '', 0, 17972.75, 0.969993, 17972.75, 0, 1);
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (4, 83, 5, 300.5, 10, 150.25, 1352.25, 262.33, 1311.65, 300.5);
UPDATE variants SET stock_qty = stock_qty + 5, cost_wac = 262.33, last_purchase_cost = 262.33 WHERE id = 83;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (83, 4, 262.33, 5, 5, '2026-12-05');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (83, '2026-12-05', 'purchase', 5, 262.33, 'purchase', 4, 'Purchase 134696-26120514223761');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (4, 84, 5, 415.5, 10, 207.75, 1869.75, 362.73, 1813.65, 415.5);
UPDATE variants SET stock_qty = stock_qty + 5, cost_wac = 362.73, last_purchase_cost = 362.73 WHERE id = 84;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (84, 4, 362.73, 5, 5, '2026-12-05');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (84, '2026-12-05', 'purchase', 5, 362.73, 'purchase', 4, 'Purchase 134696-26120514223761');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (4, 85, 5, 573.5, 10, 286.75, 2580.75, 500.66, 2503.3, 573.5);
UPDATE variants SET stock_qty = stock_qty + 5, cost_wac = 500.66, last_purchase_cost = 500.66 WHERE id = 85;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (85, 4, 500.66, 5, 5, '2026-12-05');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (85, '2026-12-05', 'purchase', 5, 500.66, 'purchase', 4, 'Purchase 134696-26120514223761');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (4, 86, 5, 681.5, 10, 340.75, 3066.75, 594.94, 2974.7, 681.5);
UPDATE variants SET stock_qty = stock_qty + 5, cost_wac = 594.94, last_purchase_cost = 594.94 WHERE id = 86;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (86, 4, 594.94, 5, 5, '2026-12-05');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (86, '2026-12-05', 'purchase', 5, 594.94, 'purchase', 4, 'Purchase 134696-26120514223761');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (4, 87, 5, 473.5, 10, 236.75, 2130.75, 413.36, 2066.8, 473.5);
UPDATE variants SET stock_qty = stock_qty + 5, cost_wac = 413.36, last_purchase_cost = 413.36 WHERE id = 87;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (87, 4, 413.36, 5, 5, '2026-12-05');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (87, '2026-12-05', 'purchase', 5, 413.36, 'purchase', 4, 'Purchase 134696-26120514223761');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (4, 88, 5, 242, 10, 121, 1089, 211.26, 1056.3, 242);
UPDATE variants SET stock_qty = stock_qty + 5, cost_wac = 211.26, last_purchase_cost = 211.26 WHERE id = 88;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (88, 4, 211.26, 5, 5, '2026-12-05');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (88, '2026-12-05', 'purchase', 5, 211.26, 'purchase', 4, 'Purchase 134696-26120514223761');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (4, 89, 5, 370, 10, 185, 1665, 323.01, 1615.05, 370);
UPDATE variants SET stock_qty = stock_qty + 5, cost_wac = 323.01, last_purchase_cost = 323.01 WHERE id = 89;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (89, 4, 323.01, 5, 5, '2026-12-05');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (89, '2026-12-05', 'purchase', 5, 323.01, 'purchase', 4, 'Purchase 134696-26120514223761');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (4, 90, 5, 600, 10, 300, 2700, 523.8, 2619, 600);
UPDATE variants SET stock_qty = stock_qty + 5, cost_wac = 523.8, last_purchase_cost = 523.8 WHERE id = 90;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (90, 4, 523.8, 5, 5, '2026-12-05');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (90, '2026-12-05', 'purchase', 5, 523.8, 'purchase', 4, 'Purchase 134696-26120514223761');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (4, 91, 5, 461, 10, 230.5, 2074.5, 402.45, 2012.25, 461);
UPDATE variants SET stock_qty = stock_qty + 5, cost_wac = 402.45, last_purchase_cost = 402.45 WHERE id = 91;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (91, 4, 402.45, 5, 5, '2026-12-05');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (91, '2026-12-05', 'purchase', 5, 402.45, 'purchase', 4, 'Purchase 134696-26120514223761');

INSERT INTO purchases (id, memo_no, supplier_id, supplier_name, date, subtotal, group_discount_total, net_amount, extra_deduction_1_label, extra_deduction_1_amount, extra_deduction_2_label, extra_deduction_2_amount, final_payable, allocation_factor, paid_amount, due_amount, account_id) VALUES (5, '716356-26120714253148', 2, 'SSG (Bright)', '2026-12-07', 39346, 3710.96, 35635.04, '', 0, '', 0, 35635.04, 1, 0, 35635.04, 1);
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 69, 60, 35, 10, 210, 1890, 31.5, 1890, 35);
UPDATE variants SET stock_qty = stock_qty + 60, cost_wac = 31.5, last_purchase_cost = 31.5 WHERE id = 69;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (69, 5, 31.5, 60, 60, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (69, '2026-12-07', 'purchase', 60, 31.5, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 70, 12, 32, 10, 38.4, 345.6, 28.8, 345.6, 32);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 28.8, last_purchase_cost = 28.8 WHERE id = 70;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (70, 5, 28.8, 12, 12, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (70, '2026-12-07', 'purchase', 12, 28.8, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 92, 1, 1400, 0, 0, 1400, 1400, 1400, 1400);
UPDATE variants SET stock_qty = stock_qty + 1, cost_wac = 1400, last_purchase_cost = 1400 WHERE id = 92;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (92, 5, 1400, 1, 1, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (92, '2026-12-07', 'purchase', 1, 1400, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 93, 1, 2000, 0, 0, 2000, 2000, 2000, 2000);
UPDATE variants SET stock_qty = stock_qty + 1, cost_wac = 2000, last_purchase_cost = 2000 WHERE id = 93;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (93, 5, 2000, 1, 1, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (93, '2026-12-07', 'purchase', 1, 2000, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 94, 1, 3300, 0, 0, 3300, 3300, 3300, 3300);
UPDATE variants SET stock_qty = stock_qty + 1, cost_wac = 3300, last_purchase_cost = 3300 WHERE id = 94;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (94, 5, 3300, 1, 1, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (94, '2026-12-07', 'purchase', 1, 3300, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 95, 6, 745, 20, 894, 3576, 596, 3576, 745);
UPDATE variants SET stock_qty = stock_qty + 6, cost_wac = 596, last_purchase_cost = 596 WHERE id = 95;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (95, 5, 596, 6, 6, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (95, '2026-12-07', 'purchase', 6, 596, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 96, 2, 1140, 20, 456, 1824, 912, 1824, 1140);
UPDATE variants SET stock_qty = stock_qty + 2, cost_wac = 912, last_purchase_cost = 912 WHERE id = 96;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (96, 5, 912, 2, 2, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (96, '2026-12-07', 'purchase', 2, 912, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 97, 12, 145, 10, 174, 1566, 130.5, 1566, 145);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 130.5, last_purchase_cost = 130.5 WHERE id = 97;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (97, 5, 130.5, 12, 12, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (97, '2026-12-07', 'purchase', 12, 130.5, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 98, 12, 175, 10, 210, 1890, 157.5, 1890, 175);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 157.5, last_purchase_cost = 157.5 WHERE id = 98;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (98, 5, 157.5, 12, 12, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (98, '2026-12-07', 'purchase', 12, 157.5, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 99, 12, 200, 10, 240, 2160, 180, 2160, 200);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 180, last_purchase_cost = 180 WHERE id = 99;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (99, 5, 180, 12, 12, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (99, '2026-12-07', 'purchase', 12, 180, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 100, 12, 230, 10, 276, 2484, 207, 2484, 230);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 207, last_purchase_cost = 207 WHERE id = 100;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (100, 5, 207, 12, 12, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (100, '2026-12-07', 'purchase', 12, 207, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 101, 12, 240, 10, 288, 2592, 216, 2592, 240);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 216, last_purchase_cost = 216 WHERE id = 101;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (101, 5, 216, 12, 12, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (101, '2026-12-07', 'purchase', 12, 216, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 102, 12, 300, 10, 360, 3240, 270, 3240, 300);
UPDATE variants SET stock_qty = stock_qty + 12, cost_wac = 270, last_purchase_cost = 270 WHERE id = 102;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (102, 5, 270, 12, 12, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (102, '2026-12-07', 'purchase', 12, 270, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 103, 5, 175, 0, 0, 875, 175, 875, 175);
UPDATE variants SET stock_qty = stock_qty + 5, cost_wac = 175, last_purchase_cost = 175 WHERE id = 103;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (103, 5, 175, 5, 5, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (103, '2026-12-07', 'purchase', 5, 175, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 104, 3, 245, 8, 58.8, 676.2, 225.4, 676.2, 245);
UPDATE variants SET stock_qty = stock_qty + 3, cost_wac = 225.4, last_purchase_cost = 225.4 WHERE id = 104;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (104, 5, 225.4, 3, 3, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (104, '2026-12-07', 'purchase', 3, 225.4, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 105, 3, 245, 8, 58.8, 676.2, 225.4, 676.2, 245);
UPDATE variants SET stock_qty = stock_qty + 3, cost_wac = 225.4, last_purchase_cost = 225.4 WHERE id = 105;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (105, 5, 225.4, 3, 3, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (105, '2026-12-07', 'purchase', 3, 225.4, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 106, 3, 245, 8, 58.8, 676.2, 225.4, 676.2, 245);
UPDATE variants SET stock_qty = stock_qty + 3, cost_wac = 225.4, last_purchase_cost = 225.4 WHERE id = 106;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (106, 5, 225.4, 3, 3, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (106, '2026-12-07', 'purchase', 3, 225.4, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 107, 3, 245, 8, 58.8, 676.2, 225.4, 676.2, 245);
UPDATE variants SET stock_qty = stock_qty + 3, cost_wac = 225.4, last_purchase_cost = 225.4 WHERE id = 107;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (107, 5, 225.4, 3, 3, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (107, '2026-12-07', 'purchase', 3, 225.4, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 108, 3, 245, 8, 58.8, 676.2, 225.4, 676.2, 245);
UPDATE variants SET stock_qty = stock_qty + 3, cost_wac = 225.4, last_purchase_cost = 225.4 WHERE id = 108;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (108, 5, 225.4, 3, 3, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (108, '2026-12-07', 'purchase', 3, 225.4, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 109, 2, 420, 8, 67.2, 772.8, 386.4, 772.8, 420);
UPDATE variants SET stock_qty = stock_qty + 2, cost_wac = 386.4, last_purchase_cost = 386.4 WHERE id = 109;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (109, 5, 386.4, 2, 2, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (109, '2026-12-07', 'purchase', 2, 386.4, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 110, 2, 559, 8, 89.44, 1028.56, 514.28, 1028.56, 559);
UPDATE variants SET stock_qty = stock_qty + 2, cost_wac = 514.28, last_purchase_cost = 514.28 WHERE id = 110;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (110, 5, 514.28, 2, 2, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (110, '2026-12-07', 'purchase', 2, 514.28, 'purchase', 5, 'Purchase 716356-26120714253148');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (5, 111, 2, 712, 8, 113.92, 1310.08, 655.04, 1310.08, 712);
UPDATE variants SET stock_qty = stock_qty + 2, cost_wac = 655.04, last_purchase_cost = 655.04 WHERE id = 111;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (111, 5, 655.04, 2, 2, '2026-12-07');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (111, '2026-12-07', 'purchase', 2, 655.04, 'purchase', 5, 'Purchase 716356-26120714253148');

INSERT INTO purchases (id, memo_no, supplier_id, supplier_name, date, subtotal, group_discount_total, net_amount, extra_deduction_1_label, extra_deduction_1_amount, extra_deduction_2_label, extra_deduction_2_amount, final_payable, allocation_factor, paid_amount, due_amount, account_id) VALUES (6, 'SQ-CBL-251126', 4, 'SQ Cables', '2026-11-25', 36231, 3623.1, 32607.9, '8% less', 2608.63, '', 0, 30004, 0.828131, 30004, 0, 1);
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (6, 112, 2, 3825, 10, 765, 6885, 3167.6, 6335.2, 3825);
UPDATE variants SET stock_qty = stock_qty + 2, cost_wac = 3167.6, last_purchase_cost = 3167.6 WHERE id = 112;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (112, 6, 3167.6, 2, 2, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (112, '2026-11-25', 'purchase', 2, 3167.6, 'purchase', 6, 'Purchase SQ-CBL-251126');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (6, 113, 2, 4824, 10, 964.8, 8683.2, 3994.9, 7989.8, 4824);
UPDATE variants SET stock_qty = stock_qty + 2, cost_wac = 3994.9, last_purchase_cost = 3994.9 WHERE id = 113;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (113, 6, 3994.9, 2, 2, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (113, '2026-11-25', 'purchase', 2, 3994.9, 'purchase', 6, 'Purchase SQ-CBL-251126');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (6, 114, 2, 7313, 10, 1462.6, 13163.4, 6056.12, 12112.24, 7313);
UPDATE variants SET stock_qty = stock_qty + 2, cost_wac = 6056.12, last_purchase_cost = 6056.12 WHERE id = 114;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (114, 6, 6056.12, 2, 2, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (114, '2026-11-25', 'purchase', 2, 6056.12, 'purchase', 6, 'Purchase SQ-CBL-251126');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (6, 115, 1, 2502, 10, 250.2, 2251.8, 2071.98, 2071.98, 2502);
UPDATE variants SET stock_qty = stock_qty + 1, cost_wac = 2071.98, last_purchase_cost = 2071.98 WHERE id = 115;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (115, 6, 2071.98, 1, 1, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (115, '2026-11-25', 'purchase', 1, 2071.98, 'purchase', 6, 'Purchase SQ-CBL-251126');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (6, 116, 1, 1805, 10, 180.5, 1624.5, 1494.78, 1494.78, 1805);
UPDATE variants SET stock_qty = stock_qty + 1, cost_wac = 1494.78, last_purchase_cost = 1494.78 WHERE id = 116;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (116, 6, 1494.78, 1, 1, '2026-11-25');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (116, '2026-11-25', 'purchase', 1, 1494.78, 'purchase', 6, 'Purchase SQ-CBL-251126');

INSERT INTO purchases (id, memo_no, supplier_id, supplier_name, date, subtotal, group_discount_total, net_amount, extra_deduction_1_label, extra_deduction_1_amount, extra_deduction_2_label, extra_deduction_2_amount, final_payable, allocation_factor, paid_amount, due_amount, account_id) VALUES (7, 'SQ-CBL-021126', 4, 'SQ Cables', '2026-11-02', 9757, 975.7, 8781.3, '8% extra', 702.5, '', 0, 8079, 0.828021, 8079, 0, 1);
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (7, 117, 100, 43.25, 10, 432.5, 3892.5, 35.81, 3581, 43.25);
UPDATE variants SET stock_qty = stock_qty + 100, cost_wac = 35.81, last_purchase_cost = 35.81 WHERE id = 117;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (117, 7, 35.81, 100, 100, '2026-11-02');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (117, '2026-11-02', 'purchase', 100, 35.81, 'purchase', 7, 'Purchase SQ-CBL-021126');
INSERT INTO purchase_items (purchase_id, variant_id, qty, unit_price, discount_pct, discount_amount, net_value, exact_unit_cost, line_final_cost, selling_price) VALUES (7, 118, 100, 54.32, 10, 543.2, 4888.8, 44.98, 4498, 54.32);
UPDATE variants SET stock_qty = stock_qty + 100, cost_wac = 44.98, last_purchase_cost = 44.98 WHERE id = 118;
INSERT INTO stock_batches (variant_id, purchase_id, unit_cost, qty_initial, qty_remaining, batch_date) VALUES (118, 7, 44.98, 100, 100, '2026-11-02');
INSERT INTO stock_moves (variant_id, date, type, qty_delta, unit_cost, ref_type, ref_id, note) VALUES (118, '2026-11-02', 'purchase', 100, 44.98, 'purchase', 7, 'Purchase SQ-CBL-021126');

PRAGMA foreign_keys = ON;